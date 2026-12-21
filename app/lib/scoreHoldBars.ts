// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Note, OpenSheetMusicDisplay } from "opensheetmusicdisplay";
import { HOLD_TRACK, type HoldFill, RELEASE_FROM, RELEASE_TO } from "../../core/holdBars";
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
type Bar = { group: SVGGElement; fill: SVGRectElement; width: number; last?: HoldFill | null };
type Column = { x: number; notes: Note[] };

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
            const width = Math.min(7 * space, gap - 0.52 * space);
            if (width < 0.5 * space) {
                continue;
            }
            const x = column.x - 0.42 * space;
            const row = Math.min(0.7, (MAX_SPACE - 0.45) / notes.length) * space;
            const height = row * 0.49;
            for (const [index, note] of notes.entries()) {
                const y = roof - 0.42 * space - row * (notes.length - index - 0.5);
                const group = glyph("g", {
                    "data-hold-pitch": note.halfTone + 12,
                    transform: `translate(${x} ${y})`,
                });
                const track = { y: -height / 2, height, rx: height / 2 };
                const fill = glyph("rect", { ...track, width: 0, fill: "currentColor" });
                const target = width / HOLD_TRACK;
                group.append(
                    glyph("rect", { ...track, width, opacity: 0.14 }),
                    glyph("rect", {
                        x: RELEASE_FROM * target,
                        y: -height * 0.78,
                        height: height * 1.56,
                        rx: height * 0.35,
                        width: (RELEASE_TO - RELEASE_FROM) * target,
                        fill: "var(--score-played)",
                        opacity: 0.25,
                    }),
                    fill,
                    glyph("line", {
                        x1: target,
                        x2: target,
                        y1: -height,
                        y2: height,
                        stroke: "var(--score-played)",
                        "stroke-width": 0.12 * space,
                    }),
                );
                bars.set(note, { group, fill, width });
                layer.append(group);
            }
        }
    }
    function paint(note: Note, mark: HoldFill | null) {
        const bar = bars.get(note);
        if (!bar || (bar.last?.state === mark?.state && bar.last?.fraction === mark?.fraction)) {
            return;
        }
        bar.fill.setAttribute("width", String(mark ? Math.max(1, mark.fraction * bar.width) : 0));
        if (mark) {
            bar.group.setAttribute("data-hold", mark.state);
        } else {
            bar.group.removeAttribute("data-hold");
        }
        bar.last = mark;
    }
    return { add, paint };
}
