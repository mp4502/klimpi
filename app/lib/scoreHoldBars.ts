// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Note, OpenSheetMusicDisplay } from "opensheetmusicdisplay";
import type { HoldMark, KeyTiming } from "../../core/holdBars";
import { glyph } from "./scoreGlyph";

const MAX_SPACE = 3.6;

// The graphical entries are available after load, before the first render.
// A scale needs just one lane. Dense chords share a bounded amount of space.
export function holdSpace(osmd: OpenSheetMusicDisplay) {
    let depth = 1;
    for (const bar of osmd.GraphicSheet?.MeasureList ?? []) {
        for (const staff of bar) {
            for (const entry of staff?.staffEntries ?? []) {
                const count = entry.graphicalVoiceEntries.reduce(
                    (sum, voice) => sum + voice.notes.length,
                    0,
                );
                if (count >= 4) {
                    return MAX_SPACE;
                }
                depth = Math.max(depth, count);
            }
        }
    }
    return 0.8 + 0.7 * depth;
}
type Column = { x: number; notes: Note[] };
type Bar = {
    group: SVGGElement;
    track: SVGRectElement;
    shade?: ReturnType<typeof shadeBar>;
    last?: HoldMark | null;
};

const COLOUR: Record<KeyTiming, string> = {
    early: "var(--score-near)",
    "on-time": "var(--score-played)",
    late: "var(--score-long)",
};
let nextGradient = 0;

function stop(offset: number, colour: string, opacity = 1) {
    return glyph("stop", { offset, "stop-color": colour, "stop-opacity": opacity });
}

// Each key has just one rounded rectangle. Coincident stops give its two
// halves a clean join, even on a tightly spaced chord. Blank bars and
// matching results use a solid fill.
function shadeBar({ group, track }: Bar, mark: HoldMark | null) {
    track.setAttribute("opacity", mark ? "1" : "0.16");
    if (!mark || mark.start === mark.end) {
        track.setAttribute("fill", mark ? COLOUR[mark.start] : "var(--score-ink)");
        return;
    }
    const id = `klimpi-hold-${++nextGradient}`;
    const gradient = glyph("linearGradient", { id });
    gradient.append(stop(0.5, COLOUR[mark.start]));
    group.append(gradient);
    track.setAttribute("fill", `url(#${id})`);
    if (mark.end) {
        gradient.append(stop(0.5, COLOUR[mark.end]));
        return { gradient };
    }

    // While the key is down the right half is only a cue. Its colour
    // follows the live state, and only these two offsets move per frame.
    const edge = stop(0.5, "currentColor", 0.55);
    const rest = stop(0.5, "currentColor", 0.16);
    gradient.append(stop(0.5, "currentColor", 0.55), edge, rest);
    return { gradient, edge, rest };
}

// Each staff has its own track. A left-hand minim keeps its full column
// while several right-hand notes go by. Stack a chord in pitch order.
export function holdMarks() {
    const bars = new Map<Note, Bar>();
    function add(
        layer: SVGGElement,
        columns: Column[],
        roof: number,
        right: number,
        space: number,
    ) {
        for (const [i, column] of columns.entries()) {
            const notes = column.notes.sort((a, b) => b.halfTone - a.halfTone);
            const gap = (columns[i + 1]?.x ?? right) - column.x;
            if (gap < space) continue;
            const gutter = Math.min(0.9 * space, 0.3 * gap);
            const width = Math.min(7 * space, gap - gutter);
            const x = column.x - 0.42 * space;
            const row = Math.min(0.7, (MAX_SPACE - 0.45) / notes.length) * space;
            const height = row * 0.6;
            for (const [index, note] of notes.entries()) {
                const y = roof - 0.42 * space - row * (notes.length - index - 0.5);
                const group = glyph("g", {
                    "data-hold-pitch": note.halfTone + 12,
                    transform: `translate(${x} ${y})`,
                });
                const track = glyph("rect", {
                    y: -height / 2,
                    width,
                    height,
                    rx: height / 2,
                    fill: "var(--score-ink)",
                    opacity: 0.16,
                });
                group.append(track);
                bars.set(note, { group, track });
                layer.append(group);
            }
        }
    }
    function paint(note: Note, mark: HoldMark | null) {
        const bar = bars.get(note);
        if (!bar) return;
        const { group, last } = bar;
        const changed = last?.start !== mark?.start || last?.end !== mark?.end;
        if (changed) {
            if (mark) group.setAttribute("data-hold-start", mark.start);
            else group.removeAttribute("data-hold-start");
            if (mark?.end) group.setAttribute("data-hold-end", mark.end);
            else group.removeAttribute("data-hold-end");
            bar.shade?.gradient.remove();
            bar.shade = shadeBar(bar, mark);
        }
        if (last?.state !== mark?.state) {
            if (mark) group.setAttribute("data-hold", mark.state);
            else group.removeAttribute("data-hold");
        }
        if (mark && bar.shade?.edge && (changed || last?.fraction !== mark.fraction)) {
            const offset = String(0.5 + mark.fraction / 2);
            bar.shade.edge.setAttribute("offset", offset);
            bar.shade.rest.setAttribute("offset", offset);
        }
        bar.last = mark;
    }
    return { add, paint };
}
