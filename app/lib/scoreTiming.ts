// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { OpenSheetMusicDisplay, StaffLine, VexFlowMeasure } from "opensheetmusicdisplay";
import {
    type Accuracy,
    type AttackTime,
    barDots,
    type BeatAnchor,
    beatKey,
} from "../../core/beatDots";
import { type Hand, isPracticedHand } from "../../core/matcher";
import { isGraceNote, readParts, readScoreExpression } from "./scoreExpression";

export const BEAT_SPACE = 2.3;

// Only an accepted key has a timing target. A chord has one onset even
// when the hand takes several events to finish it.
export type ScoreAttack = (hit: {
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

function glyph<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attributes: Record<string, number | string>,
) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [name, value] of Object.entries(attributes)) {
        element.setAttribute(name, String(value));
    }
    return element;
}

type DrawnDot = {
    element: SVGCircleElement;
    whole: number;
    space: number;
};

// Read the already laid-out columns. Walking the cursor here would interrupt
// a run and collapse the two visits to a written repeat.
export function drawBeatDots(osmd: OpenSheetMusicDisplay, hand: Hand) {
    const parts = readParts(osmd);
    const roofs = new Map<StaffLine, number>();
    const layers = new Map<SVGSVGElement, SVGGElement>();
    const dots = new Map<number, DrawnDot>();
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
        const line = top.ParentStaffLine;
        if (!roofs.has(line)) {
            const sky = line.SkyLine.reduce((a, b) => Math.min(a, b), 0);
            roofs.set(line, stave.getYForLine(0) + space * sky);
        }
        const y = roofs.get(line)! - 0.82 * space;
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
        const columns: BeatAnchor[] = [];
        for (const measure of piano) {
            const practised = isPracticedHand(measure.ParentStaff?.idInMusicSheet, hand, parts);
            for (const entry of measure.staffEntries) {
                const attack =
                    practised &&
                    entry.graphicalVoiceEntries.some((voice) =>
                        voice.notes.some(
                            ({ sourceNote: note }) =>
                                !note.isRest() &&
                                note.halfTone > 0 &&
                                !isGraceNote(note) &&
                                readScoreExpression(note).strike,
                        ),
                    );
                columns.push({
                    whole: entry.getAbsoluteTimestamp().RealValue,
                    x: entry.PositionAndShape.AbsolutePosition.x * space,
                    attack,
                });
            }
        }
        let layer = layers.get(svg);
        if (!layer) {
            layer = glyph("g", {
                "data-beat-dots": "",
                "aria-hidden": "true",
                "pointer-events": "none",
                fill: "var(--score-ink)",
            });
            layers.set(svg, layer);
        }
        const left = stave.getNoteStartX();
        const right = stave.getNoteEndX();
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
