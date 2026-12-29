// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { type BeatTarget, STEADY_MARGIN } from "./beatDots";

export type HoldState = "holding" | "short" | "ready" | "long";
export type KeyTiming = "early" | "on-time" | "late";
export type HoldMark = {
    state: HoldState;
    start: KeyTiming;
    end: KeyTiming | null;
    // Fractions of the full track. The right edge advances until release.
    from: number;
    to: number;
};
export type HoldWindow = {
    at: number;
    dueMs: number;
    lengthMs: number;
    start: KeyTiming;
    from: number;
};

// Reserve equal space before the written press and after the written lift.
// Both edges use this same scale. Clipping is only for display.
export const PRESS_TICK = 0.2;
export const RELEASE_TICK = 1 - PRESS_TICK;
function position(ratio: number) {
    return Math.min(1, Math.max(0, PRESS_TICK + ratio * (RELEASE_TICK - PRESS_TICK)));
}

// The head uses the beat dot's tolerance. At a free start the first key
// sets the beat, so the other pitches have a quarter note as reference.
export function holdWindow(
    target: BeatTarget,
    at: number,
    quarterMs: number,
    quarters: number,
): HoldWindow | null {
    const { dueMs, intervalMs, pace } = target;
    const interval = intervalMs ?? quarterMs;
    const lengthMs = quarters * quarterMs * pace;
    if (
        interval <= 0 ||
        quarterMs <= 0 ||
        pace <= 0 ||
        lengthMs <= 0 ||
        !Number.isFinite(at + dueMs + interval + lengthMs)
    ) {
        return null;
    }
    const offset = (at - dueMs) / interval;
    const start = offset < -STEADY_MARGIN ? "early" : offset > STEADY_MARGIN ? "late" : "on-time";
    return { at, dueMs, lengthMs, start, from: position((at - dueMs) / lengthMs) };
}

// A key can legitimately lift before its beat, but never before its press.
// A live frame can lag the input, so it must not draw a backwards interval.
export function holdMark(
    timing: HoldWindow,
    now: number,
    released: boolean,
    reduced = false,
): HoldMark | null {
    const { at, dueMs, lengthMs, start, from } = timing;
    if (!Number.isFinite(now) || (released && now < at)) return null;
    const ratio = (Math.max(now, at) - dueMs) / lengthMs;
    if (!Number.isFinite(ratio)) return null;
    const state =
        ratio < 1 - STEADY_MARGIN
            ? released
                ? "short"
                : "holding"
            : ratio <= 1 + STEADY_MARGIN
              ? "ready"
              : "long";
    const end = !released
        ? null
        : state === "short"
          ? "early"
          : state === "long"
            ? "late"
            : "on-time";

    // Step the live cue only. Key-up always restores the actual interval.
    let to = position(ratio);
    if (reduced && !released) {
        to = state === "holding" ? from : state === "ready" ? Math.max(from, RELEASE_TICK) : 1;
    }
    return { state, start, end, from, to };
}
