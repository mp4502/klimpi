// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Note, OpenSheetMusicDisplay } from "opensheetmusicdisplay";
import { type HoldMark, type KeyTiming, PRESS_TICK, RELEASE_TICK } from "../../core/holdBars";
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
    press: SVGLineElement;
    release: SVGLineElement;
    width: number;
    ink?: ReturnType<typeof inkInterval>;
    last?: HoldMark | null;
};

const INK = "var(--score-ink)";
const COLOUR: Record<KeyTiming, string> = {
    early: "var(--score-near)",
    "on-time": "var(--score-played)",
    late: "var(--score-long)",
};
let nextGradient = 0;

function tick(x: number, row: number, width: number) {
    return glyph("line", {
        x1: x,
        x2: x,
        y1: -0.45 * row,
        y2: 0.45 * row,
        stroke: INK,
        "stroke-width": Math.min(0.25 * row, 0.12 * width),
    });
}

// The outer stops keep the track visible. The two inner stops share one
// colour and move with the played interval. The reference ticks never move.
function inkInterval(group: SVGGElement, track: SVGRectElement) {
    const id = `klimpi-hold-${++nextGradient}`;
    const gradient = glyph("linearGradient", { id });
    const background = () => glyph("stop", { "stop-color": INK, "stop-opacity": 0.16 });
    const before = background();
    const after = background();
    const first = glyph("stop", { "stop-opacity": 0.55 });
    const last = glyph("stop", { "stop-opacity": 0.55 });
    gradient.append(before, first, last, after);
    group.append(gradient);
    track.setAttribute("fill", `url(#${id})`);
    track.removeAttribute("opacity");
    return { gradient, before, first, last, after };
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
            const height = row * 0.52;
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
                    fill: INK,
                    opacity: 0.16,
                });
                const press = tick(width * PRESS_TICK, row, width);
                const release = tick(width * RELEASE_TICK, row, width);
                group.append(track, press, release);
                bars.set(note, { group, track, press, release, width });
                layer.append(group);
            }
        }
    }
    function paint(note: Note, mark: HoldMark | null) {
        const bar = bars.get(note);
        if (!bar) return;
        const { group, track, last } = bar;
        if (!mark) {
            if (!last) return;
            bar.ink?.gradient.remove();
            bar.ink = undefined;
            track.setAttribute("fill", INK);
            track.setAttribute("opacity", "0.16");
            group.removeAttribute("data-hold");
            group.removeAttribute("data-hold-start");
            group.removeAttribute("data-hold-end");
            bar.press.setAttribute("stroke", INK);
            bar.release.setAttribute("stroke", INK);
            bar.last = null;
            return;
        }

        bar.ink ??= inkInterval(group, track);
        const ink = bar.ink;
        if (last?.state !== mark.state) group.setAttribute("data-hold", mark.state);
        if (last?.start !== mark.start) {
            group.setAttribute("data-hold-start", mark.start);
            bar.press.setAttribute("stroke", COLOUR[mark.start]);
        }
        if (last?.end !== mark.end) {
            if (mark.end) group.setAttribute("data-hold-end", mark.end);
            else group.removeAttribute("data-hold-end");
            bar.release.setAttribute("stroke", mark.end ? COLOUR[mark.end] : INK);
        }
        if (last?.start !== mark.start || last?.end !== mark.end) {
            // Live colour cues the lift. Once released, different verdicts
            // stay on their own ticks with a neutral interval between them.
            const colour = !mark.end
                ? "currentColor"
                : mark.start === mark.end
                  ? COLOUR[mark.end]
                  : INK;
            ink.first.setAttribute("stop-color", colour);
            ink.last.setAttribute("stop-color", colour);
        }
        // A tap or a completely clipped hold still gets a sliver of ink.
        const min = Math.min(1.5 / bar.width, 0.15);
        const from = Math.min(mark.from, 1 - min);
        if (last?.from !== mark.from) {
            ink.before.setAttribute("offset", String(from));
            ink.first.setAttribute("offset", String(from));
        }
        if (last?.to !== mark.to || last?.from !== mark.from) {
            const to = String(Math.max(from + min, mark.to));
            ink.last.setAttribute("offset", to);
            ink.after.setAttribute("offset", to);
        }
        bar.last = mark;
    }
    return { add, paint };
}
