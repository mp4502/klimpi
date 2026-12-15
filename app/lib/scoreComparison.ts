// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Note, OpenSheetMusicDisplay, VexFlowGraphicalNote } from "opensheetmusicdisplay";
import { alterFor, LETTERS, spellInKey, spellMidi } from "../../core/notes";
import { PLAYED_COLOR } from "../../core/scoreCanvas";
import type { PartialChord } from "./scorePosition";

const SVG_NS = "http://www.w3.org/2000/svg";
const INK = `var(--score-played, ${PLAYED_COLOR})`;

export type HeldKey = { notes: readonly Note[]; fifths: number };
type Point = { x: number; y: number };

// Stay on the staff of the nearest written pitch, even when the hands cross
// middle C. Leave the score alone if any voice already has this pitch.
function wrongNoteAnchor(notes: readonly Note[], pitch: number): Note | undefined {
    let nearest: Note | undefined;
    for (const note of notes) {
        if (note.halfTone + 12 === pitch) {
            return undefined;
        }
        if (
            !nearest ||
            Math.abs(note.halfTone + 12 - pitch) < Math.abs(nearest.halfTone + 12 - pitch)
        ) {
            nearest = note;
        }
    }
    return nearest;
}

function degree({ step, octave }: ReturnType<typeof spellMidi>) {
    return octave * 7 + LETTERS.indexOf(step);
}

function glyph<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attributes: Record<string, number | string>,
) {
    const element = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) {
        element.setAttribute(name, String(value));
    }
    return element;
}

// OSMD exposes the whole chord, stem and modifiers as one SVG group. Only
// the indexed notehead has the centre of this pitch. The stave and getBBox()
// both use the page's SVG units, independent of zoom and scrolling.
function anchorOf(osmd: OpenSheetMusicDisplay, note: Note) {
    try {
        const graphic = osmd.EngravingRules.GNote(note) as VexFlowGraphicalNote;
        const heads = graphic?.getNoteheadSVGs();
        const head = heads?.[graphic.vfnoteIndex];
        const chord = graphic?.vfnote?.[0];
        const staff = chord?.getStave();
        if (!(head instanceof SVGGraphicsElement) || !head.ownerSVGElement || !staff) {
            return null;
        }
        const written = heads.map((element) => {
            const box = (element as unknown as SVGGraphicsElement).getBBox();
            return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width };
        });
        const source = written[graphic.vfnoteIndex]!;
        const space = staff.getSpacingBetweenLines();
        if (!(source.width > 0 && space > 0)) {
            return null;
        }
        const direction = chord.getStemDirection() === -1 ? -1 : 1;
        // A printed second already has a displaced head. Use the normal
        // column for this stem, regardless of which head is nearest.
        const normal = written.reduce((a, b) => (direction * (a.x - b.x) <= 0 ? a : b));
        const radius = 0.6 * space;
        return {
            head,
            svg: head.ownerSVGElement,
            chord,
            written,
            direction,
            x: normal.x,
            y: source.y,
            offset:
                direction *
                Math.max(normal.width / 2 + radius, Math.abs(chord.getStemX() - normal.x) + radius),
            top: staff.getYForLine(0),
            bottom: staff.getYForLine(4),
            space,
        };
    } catch {
        // The engraver can omit a glyph, e.g. outside the focused bars.
        return null;
    }
}

type Anchor = NonNullable<ReturnType<typeof anchorOf>>;
type Slip = Point & {
    pitch: number;
    name: string;
    accidental: string;
};

function slipAt(anchor: Anchor, note: Note, fifths: number, pitch: number): Slip {
    // Measure from the letter actually printed (D flat may have been written
    // instead of C sharp). This also follows clef and octave changes.
    const written = spellMidi(note.halfTone + 12 - note.Pitch.AccidentalHalfTones);
    const actual = spellInKey(pitch, fifths);
    const distance = degree(actual) - degree(written);
    const sign = actual.alter > 0 ? "♯" : actual.alter < 0 ? "♭" : "";
    return {
        pitch,
        x: anchor.x,
        y: anchor.y - (distance * anchor.space) / 2,
        name: `${actual.step}${sign}${actual.octave}`,
        accidental: sign || (distance === 0 || alterFor(actual.step, fifths) !== 0 ? "♮" : ""),
    };
}

// Like VexFlow, start at the bottom of an up-stem chord or the top of a
// down-stem chord. The printed heads cannot move. Reserve their places first,
// then alternate sides for seconds and unisons, independent of key-down order.
function placeChord(anchor: Anchor, slips: Slip[]) {
    const { direction, space, offset } = anchor;
    const occupied: Point[] = [...anchor.written];
    slips.sort((a, b) => direction * (a.pitch - b.pitch));
    for (const slip of slips) {
        while (
            occupied.some(
                (head) =>
                    Math.abs(slip.y - head.y) < 0.75 * space && Math.abs(slip.x - head.x) < space,
            )
        ) {
            slip.x += offset;
        }
        occupied.push(slip);
    }
    // Accidentals go to the left of the whole cluster, clear of any head
    // moved across the stem. Close signs need separate columns as well.
    const signs: Point[] = [];
    return slips.map((slip) => {
        let signX =
            Math.min(
                ...occupied
                    .filter((head) => Math.abs(head.y - slip.y) < 1.25 * space)
                    .map((head) => head.x),
            ) - space;
        if (slip.accidental) {
            while (
                signs.some(
                    (sign) =>
                        Math.abs(sign.y - slip.y) < 1.5 * space &&
                        Math.abs(sign.x - signX) < space * 0.75,
                )
            ) {
                signX -= space;
            }
            signs.push({ x: signX, y: slip.y });
        }
        return drawSlip(anchor, slip, signX);
    });
}

// Measure against one engraving before changing the SVG. Staves have separate
// stems for layout, but the hands playing one step share a single comparison.
export function comparisonMarks(
    osmd: OpenSheetMusicDisplay,
    held: ReadonlyMap<number, HeldKey>,
    pending: readonly PartialChord[],
) {
    const chords = new Map<Anchor["chord"], { anchor: Anchor; slips: Slip[] }>();
    // Normally show the chord's credited pitches. While a mistake is held,
    // compare the live voicing instead, scoped to that same written step.
    const highlights = new Map(pending.map(({ notes, pitches }) => [notes, pitches]));
    for (const [pitch, { notes, fifths }] of held) {
        const note = wrongNoteAnchor(notes, pitch);
        if (!note?.Pitch) {
            continue;
        }
        const anchor = anchorOf(osmd, note);
        if (!anchor) {
            continue;
        }
        if (notes.length > 1) {
            highlights.set(
                notes,
                notes.map((n) => n.halfTone + 12).filter((key) => held.get(key)?.notes === notes),
            );
        }
        const chord = chords.get(anchor.chord) ?? { anchor, slips: [] };
        chord.slips.push(slipAt(anchor, note, fifths, pitch));
        chords.set(anchor.chord, chord);
    }
    const matches = [];
    for (const [notes, pitches] of highlights) {
        // A held slip can keep the live keys green after the chord has
        // cleared. Only an unfinished chord still needs per-key backgrounds.
        const partial = pending.some((chord) => chord.notes === notes);
        for (const note of notes) {
            const pitch = note.halfTone + 12;
            if (!pitches.includes(pitch)) {
                continue;
            }
            const head = anchorOf(osmd, note)?.head.closest<SVGGElement>(".vf-notehead");
            if (head) {
                matches.push({ head, pitch, partial });
            }
        }
    }
    const mistakes = Array.from(chords.values()).flatMap(({ anchor, slips }) =>
        placeChord(anchor, slips),
    );
    return { mistakes, matches };
}

function drawSlip(anchor: Anchor, { x, y, pitch, name, accidental }: Slip, signX: number) {
    const { svg, space, top, bottom } = anchor;
    const group = glyph("g", {
        class: "klimpi-played-note",
        "data-pitch": pitch,
        "pointer-events": "none",
        "aria-hidden": "true",
        fill: INK,
    });
    const label = (text: string, atX: number, atY: number, size: number) => {
        const symbol = glyph("text", {
            x: atX,
            y: atY,
            "text-anchor": "middle",
            "dominant-baseline": "central",
            "font-size": size,
            "font-weight": 600,
        });
        symbol.textContent = text;
        group.append(symbol);
        return symbol;
    };
    // A distant slip can land outside the page or on another system. Keep its
    // exact pitch at this staff's edge instead of drawing through other music.
    const high = y < top;
    const edge = high ? top : bottom;
    const direction = high ? -1 : 1;
    const height = svg.viewBox.baseVal.height || svg.height.baseVal.value;
    if (y < space / 2 || y > height - space / 2 || y < top - 3 * space || y > bottom + 3 * space) {
        const head = label(
            `${high ? "↑" : "↓"}${name}`,
            x,
            Math.max(space * 0.6, Math.min(height - space * 0.6, edge + direction * space)),
            space,
        );
        return { svg, group, head };
    }
    for (
        let line = edge + direction * space;
        (y - line) * direction >= -0.1;
        line += direction * space
    ) {
        group.append(
            glyph("line", { x1: x - space, x2: x + space, y1: line, y2: line, stroke: INK }),
        );
    }
    const head = glyph("ellipse", {
        cx: x,
        cy: y,
        rx: space * 0.6,
        ry: space * 0.45,
        transform: `rotate(-20 ${x} ${y})`,
    });
    group.append(head);
    if (accidental) {
        label(accidental, signX, y, space * 1.5);
    }
    return { svg, group, head };
}
