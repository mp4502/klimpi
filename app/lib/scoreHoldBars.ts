// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Note, OpenSheetMusicDisplay } from "opensheetmusicdisplay";
import {
    HOLD_TRACK,
    type HoldMark,
    type KeyTiming,
    RELEASE_FROM,
    RELEASE_TO,
} from "../../core/holdBars";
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
type Bar = {
    group: SVGGElement;
    fill: SVGRectElement;
    start: SVGPathElement;
    end: SVGPathElement;
    width: number;
    last?: HoldMark | null;
};
type Column = { x: number; notes: Note[] };

// Direction also distinguishes the two misses without colour. An open
// ring waits for the actual input, even if the cue is already green.
const DOT = "M-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0";
const ENDS = {
    early: { shape: "M-1.15 0 .85 -1 .85 1Z", color: "var(--score-near)" },
    "on-time": { shape: DOT, color: "var(--score-played)" },
    late: { shape: "M1.15 0 -.85 -1 -.85 1Z", color: "var(--score-long)" },
};

function endpoint(x: number, radius: number) {
    return glyph("path", {
        transform: `translate(${x} 0) scale(${radius})`,
        d: DOT,
        fill: "none",
        stroke: "var(--score-ink)",
        "stroke-width": 0.38,
        opacity: 0.35,
    });
}

function stamp(bar: Bar, side: "start" | "end", timing: KeyTiming | null) {
    const shape = bar[side];
    const mark = timing && ENDS[timing];
    shape.setAttribute("d", mark?.shape ?? DOT);
    shape.setAttribute("fill", mark?.color ?? "none");
    shape.setAttribute("stroke", mark ? "none" : "var(--score-ink)");
    shape.setAttribute("opacity", mark ? "1" : "0.35");
    if (timing) bar.group.setAttribute(`data-hold-${side}`, timing);
    else bar.group.removeAttribute(`data-hold-${side}`);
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
            // Leave about one dot between neighbouring pairs. Scale the
            // gap down with the marks on tightly packed notes.
            const gutter = Math.min(0.9 * space, 0.3 * gap);
            const span = Math.min(7 * space, gap - gutter);
            if (gap < space) {
                continue;
            }
            const x = column.x - 0.42 * space;
            const row = Math.min(0.7, (MAX_SPACE - 0.45) / notes.length) * space;
            const height = row * 0.49;
            const radius = Math.min(0.4 * row, 0.14 * span);
            const inset = radius * 2;
            const width = span - 2 * inset;
            for (const [index, note] of notes.entries()) {
                const y = roof - 0.42 * space - row * (notes.length - index - 0.5);
                const group = glyph("g", {
                    "data-hold-pitch": note.halfTone + 12,
                    transform: `translate(${x} ${y})`,
                });
                const start = endpoint(radius / 2, radius);
                const end = endpoint(span - radius / 2, radius);
                const track = { x: inset, y: -height / 2, height, rx: height / 2 };
                const fill = glyph("rect", { ...track, width: 0, fill: "currentColor" });
                const target = width / HOLD_TRACK;
                group.append(
                    glyph("rect", { ...track, width, opacity: 0.14 }),
                    glyph("rect", {
                        x: inset + RELEASE_FROM * target,
                        y: -height * 0.78,
                        height: height * 1.56,
                        rx: height * 0.35,
                        width: (RELEASE_TO - RELEASE_FROM) * target,
                        fill: "var(--score-played)",
                        opacity: 0.25,
                    }),
                    fill,
                    glyph("line", {
                        x1: inset + target,
                        x2: inset + target,
                        y1: -height,
                        y2: height,
                        stroke: "var(--score-played)",
                        "stroke-width": 0.12 * space,
                    }),
                    start,
                    end,
                );
                bars.set(note, { group, fill, width, start, end });
                layer.append(group);
            }
        }
    }
    function paint(note: Note, mark: HoldMark | null) {
        const bar = bars.get(note);
        if (!bar) return;
        if (bar.last?.start !== mark?.start) stamp(bar, "start", mark?.start ?? null);
        if (bar.last?.end !== mark?.end) stamp(bar, "end", mark?.end ?? null);
        if (bar.last?.fraction !== mark?.fraction) {
            bar.fill.setAttribute(
                "width",
                String(mark ? Math.max(1, mark.fraction * bar.width) : 0),
            );
        }
        if (bar.last?.state !== mark?.state) {
            if (mark) bar.group.setAttribute("data-hold", mark.state);
            else bar.group.removeAttribute("data-hold");
        }
        bar.last = mark;
    }
    return { add, paint };
}
