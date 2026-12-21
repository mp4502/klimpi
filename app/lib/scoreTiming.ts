// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Note, OpenSheetMusicDisplay, StaffLine, VexFlowMeasure } from "opensheetmusicdisplay";
import {
    type Accuracy,
    type AttackTime,
    barDots,
    type BeatAnchor,
    beatKey,
} from "../../core/beatDots";
import { type Hand, isPracticedHand } from "../../core/matcher";
import { isGraceNote, readParts, readScoreExpression } from "./scoreExpression";
import { glyph } from "./scoreGlyph";
import { holdMarks, holdSpace } from "./scoreHoldBars";

type Guides = { beatDots: boolean; holdBars: boolean };

export function timingSpace(osmd: OpenSheetMusicDisplay, guides: Guides) {
    return (guides.beatDots ? 2.3 : 0) + (guides.holdBars ? holdSpace(osmd) : 0);
}

// Only an accepted key has a timing target. A chord has one onset even
// when the hand takes several events to finish it.
export type ScoreAttack = (hit: {
    notes: readonly Note[];
    pitch: number;
    device?: string;
    first: boolean;
    whole: number;
    at: number;
    quarterMs: number;
    time: AttackTime;
}) => void;

export type ScorePulse = (whole: number, quarterMs: number) => void;

// OSMD's compact layout can start at y=0. Make room above the skyline,
// including above the piano in a score with another part on top.
export function reserveTimingSpace(osmd: OpenSheetMusicDisplay, delta: number) {
    if (!delta) {
        return;
    }
    const rules = osmd.EngravingRules;
    rules.PageTopMarginNarrow += delta;
    rules.MinSkyBottomDistBetweenSystems += delta;
    rules.MinSkyBottomDistBetweenStaves += delta;
}

type DrawnDot = {
    element: SVGCircleElement;
    whole: number;
    space: number;
};

// Read the already laid-out columns. Walking the cursor here would interrupt
// a run and collapse the two visits to a written repeat.
export function drawScoreTiming(osmd: OpenSheetMusicDisplay, hand: Hand, options: Guides) {
    const parts = readParts(osmd);
    const roofs = new Map<StaffLine, number>();
    const layers = new Map<SVGSVGElement, SVGGElement>();
    const dots = new Map<number, DrawnDot>();
    const bars = holdMarks();
    const offset = options.holdBars ? holdSpace(osmd) : 0;
    function roof(measure: VexFlowMeasure) {
        const line = measure.ParentStaffLine;
        const stave = measure.getVFStave();
        if (!roofs.has(line)) {
            const sky = line.SkyLine.reduce((a, b) => Math.min(a, b), 0);
            roofs.set(line, stave.getYForLine(0) + stave.getSpacingBetweenLines() * sky);
        }
        return roofs.get(line)!;
    }
    for (const measures of osmd.GraphicSheet?.MeasureList ?? []) {
        const piano = measures.filter(
            (m) => m && isPracticedHand(m.ParentStaff?.idInMusicSheet, "both", parts),
        );
        const top = piano[0] as VexFlowMeasure | undefined;
        const stave = top?.getVFStave?.();
        const svg = (stave?.getContext() as { svg?: SVGSVGElement } | undefined)?.svg;
        // Focused and multi-page scores can have measures without a drawn stave.
        if (!top || !stave || !svg?.isConnected || !top.ParentStaffLine) {
            continue;
        }
        const space = stave.getSpacingBetweenLines();
        let layer = layers.get(svg);
        if (!layer) {
            layer = glyph("g", {
                "data-score-timing": "",
                "aria-hidden": "true",
                "pointer-events": "none",
                fill: "var(--score-ink)",
                color: "var(--score-ink)",
            });
            layers.set(svg, layer);
        }
        const columns: BeatAnchor[] = [];
        const right = stave.getNoteEndX();
        for (const measure of piano) {
            if (!measure.ParentStaffLine) {
                continue;
            }
            const practised = isPracticedHand(measure.ParentStaff?.idInMusicSheet, hand, parts);
            const holds = [];
            for (const entry of measure.staffEntries) {
                const notes = practised
                    ? entry.graphicalVoiceEntries.flatMap((voice) =>
                          voice.notes
                              .map((n) => n.sourceNote)
                              .filter(
                                  (note) =>
                                      !note.isRest() &&
                                      note.halfTone > 0 &&
                                      !isGraceNote(note) &&
                                      readScoreExpression(note).strike,
                              ),
                      )
                    : [];
                const x = entry.PositionAndShape.AbsolutePosition.x * space;
                if (options.beatDots) {
                    columns.push({
                        whole: entry.getAbsoluteTimestamp().RealValue,
                        x,
                        attack: notes.length > 0,
                    });
                }
                if (options.holdBars && notes.length) {
                    holds.push({ x, notes });
                }
            }
            if (holds.length) {
                bars.add(layer, holds, roof(measure as VexFlowMeasure), right, space);
            }
        }
        if (!options.beatDots) {
            continue;
        }
        const y = roof(top) - (0.82 + offset) * space;
        const source = top.parentSourceMeasure;
        const start = source.AbsoluteTimestamp.RealValue;
        const length = source.Duration.RealValue;
        const signature = source.ActiveTimeSignature;
        const bar = {
            start,
            length,
            beats: signature?.Numerator ?? 4,
            beatType: signature?.Denominator ?? 4,
        };
        const left = stave.getNoteStartX();
        for (const { x, whole, kind } of barDots(bar, columns, left, right, space)) {
            const element = glyph("circle", {
                "data-beat": kind,
                cx: x,
                cy: y,
                r: space * (kind === "down" ? 0.37 : kind === "beat" ? 0.26 : 0.115),
                opacity: kind === "down" ? 0.9 : kind === "beat" ? 0.62 : 0.3,
            });
            layer.append(element);
            dots.set(beatKey(whole), { element, whole, space });
        }
    }
    for (const [svg, layer] of layers) {
        svg.append(layer);
    }
    const timeline = [...dots.values()].sort((a, b) => a.whole - b.whole);
    const moving: SVGCircleElement[] = [];
    function rest() {
        for (const dot of moving) {
            dot.removeAttribute("transform");
        }
        moving.length = 0;
    }
    return {
        paintHold: bars.paint,
        paint(key: number, rating: Accuracy | null) {
            const dot = dots.get(key);
            if (rating) {
                dot?.element.setAttribute("data-timing", rating);
            } else {
                dot?.element.removeAttribute("data-timing");
            }
        },
        // Update only the dots in the moving crest, even on a long score.
        wave(whole: number) {
            rest();
            const radius = 0.095;
            let low = 0;
            let high = timeline.length;
            while (low < high) {
                const mid = (low + high) >>> 1;
                if (timeline[mid]!.whole < whole - radius) {
                    low = mid + 1;
                } else {
                    high = mid;
                }
            }
            for (let i = low; i < timeline.length; i++) {
                const dot = timeline[i]!;
                const offset = (dot.whole - whole) / radius;
                if (offset > 1) {
                    break;
                }
                const lift = (1 + Math.cos(offset * Math.PI)) * dot.space * 0.35;
                dot.element.setAttribute("transform", `translate(0 ${-lift})`);
                moving.push(dot.element);
            }
        },
        rest,
        remove() {
            for (const layer of layers.values()) {
                layer.remove();
            }
        },
    };
}
