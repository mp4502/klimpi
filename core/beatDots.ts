// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { lastStruckGap, type Onset, tempoScale } from "./rhythm";

export type Accuracy = "steady" | "near" | "far";

// A clocked attack belongs to its actual scoring window, which may already
// have closed or may open on the next tick. Free play supplies written time.
export type AttackTime = { elapsedMs: number } | { dueMs: number; intervalMs: number };

// A chord has one notated start and one pace. Capture both before the
// strike can change the estimate used for the next chord.
export type BeatTarget = { dueMs: number; intervalMs: number | null; pace: number };
export const STEADY_MARGIN = 0.2;

export function accuracy(errorMs: number, intervalMs: number): Accuracy | null {
    if (!(intervalMs > 0) || !Number.isFinite(errorMs)) {
        return null;
    }
    const deviation = Math.abs(errorMs) / intervalMs;
    return deviation <= STEADY_MARGIN ? "steady" : deviation <= 0.5 ? "near" : "far";
}

// The first key of a chord is one arrival. Compare the new interval with the
// pace *before* it arrived, so a pause cannot make itself look on time.
export function landBeat(previous: readonly Onset[], time: AttackTime, at: number, fixed = false) {
    if ("dueMs" in time) {
        return {
            recent: [],
            scale: 1,
            rating: accuracy(at - time.dueMs, time.intervalMs),
            target: { ...time, pace: 1 },
        };
    }
    const onset = { targetMs: time.elapsedMs, playedMs: at };
    const recent = [...previous.slice(-5), onset];
    const gap = lastStruckGap(recent);
    const anchor: BeatTarget = { dueMs: at, intervalMs: null, pace: 1 };
    if (!gap || gap.notated <= 0 || gap.played < 0) {
        return { recent: [onset], scale: 1, rating: null, target: anchor };
    }
    const pace = !fixed && previous.length >= 3 ? tempoScale(previous) : 1;
    const expected = gap.notated * pace;
    const rating = accuracy(gap.played - expected, expected);
    // Keep a long interruption out of the estimate for the next phrase.
    if (gap.played > Math.max(4000, 4 * expected)) {
        return { recent: [onset], scale: 1, rating, target: anchor };
    }
    return {
        recent,
        scale: !fixed && recent.length >= 3 ? tempoScale(recent) : 1,
        rating,
        target: { dueMs: at - gap.played + expected, intervalMs: expected, pace },
    };
}

export type BeatAnchor = { whole: number; x: number; attack: boolean };
export type BeatDot = { whole: number; x: number; kind: "down" | "beat" | "division" };

// Fractional XML timestamps and interpolated beats can differ by a few ulps.
export const beatKey = (whole: number) => Math.round(whole * 1e6);

// Follow the engraver's spacing (including rests, tuplets and changes of
// clef) between columns. A chord or a second staff contributes one column.
export function barDots(
    bar: { start: number; length: number; beats: number; beatType: number },
    columns: readonly BeatAnchor[],
    left: number,
    right: number,
    space: number,
): BeatDot[] {
    const { start, length, beats, beatType } = bar;
    const end = start + length;
    if (!(length > 0 && right > left && space > 0 && Number.isFinite(end))) {
        return [];
    }
    const unit = beatType > 0 ? 1 / beatType : 1 / 4;
    const beat = beats > 3 && beats % 3 === 0 && beatType >= 8 ? 3 * unit : unit;
    // A pickup ends at the first full downbeat.
    const missing = Math.max(0, beats * unit - length);
    const byTime = new Map<number, BeatAnchor>();
    for (const column of columns) {
        const key = beatKey(column.whole);
        if (
            key < beatKey(start) ||
            key >= beatKey(end) ||
            !(column.x >= left && column.x < right)
        ) {
            continue;
        }
        if (!byTime.has(key) || column.attack) {
            byTime.set(key, column);
        }
    }
    if (!byTime.has(beatKey(start))) {
        byTime.set(beatKey(start), { whole: start, x: left, attack: false });
    }
    const anchors = [...byTime.values()].sort((a, b) => a.whole - b.whole);
    anchors.push({ whole: end, x: right, attack: false });
    const strong = new Map<number, BeatDot>();
    for (const { whole, x, attack } of byTime.values()) {
        if (attack) {
            strong.set(beatKey(whole), { whole, x, kind: "beat" });
        }
    }
    const divisions: BeatDot[] = [];
    const step = Math.min(1 / 32, beat);
    // Bound work even for a malformed time signature in an imported score.
    let index = 0;
    for (let i = 0; i < 512; i++) {
        const whole = start + i * step;
        if (beatKey(whole) >= beatKey(end)) {
            break;
        }
        while (anchors[index + 1]!.whole < whole) {
            index++;
        }
        const a = anchors[index]!;
        const b = anchors[index + 1]!;
        const x = a.x + ((whole - a.whole) / (b.whole - a.whole)) * (b.x - a.x);
        const position = (whole - start + missing) / beat;
        if (Math.abs(position - Math.round(position)) < 1e-5) {
            strong.set(beatKey(whole), { whole, x, kind: position < 1e-5 ? "down" : "beat" });
        } else {
            divisions.push({ whole, x, kind: "division" });
        }
    }
    // Keep real attacks on a narrow page. Subdivisions yield to them first.
    const dots = [...strong.values()].sort((a, b) => a.x - b.x);
    const result: BeatDot[] = [];
    let major = 0;
    for (const dot of divisions) {
        while (major < dots.length && dots[major]!.x <= dot.x) {
            result.push(dots[major++]!);
        }
        if (
            dot.x - (result.at(-1)?.x ?? -Infinity) >= 0.47 * space &&
            (dots[major]?.x ?? right) - dot.x >= 0.55 * space
        ) {
            result.push(dot);
        }
    }
    return result.concat(dots.slice(major));
}
