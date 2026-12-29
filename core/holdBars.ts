// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { type BeatTarget, STEADY_MARGIN } from "./beatDots";

export type HoldState = "holding" | "short" | "ready" | "long";
export type HoldFill = { state: HoldState; fraction: number };
export type KeyTiming = "early" | "on-time" | "late";
export type HoldMark = HoldFill & { start: KeyTiming; end: KeyTiming | null };
export type HoldWindow = { at: number; dueMs: number; lengthMs: number; start: KeyTiming };

// Leave some track beyond the target so that a late lift is visible.
// The same limits draw the release band and judge the player's key-up.
export const HOLD_TRACK = 1.35;
export const RELEASE_FROM = 1 - STEADY_MARGIN;
export const RELEASE_TO = 1 + STEADY_MARGIN;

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
    return { at, dueMs, lengthMs, start };
}

// Key-down cannot move the release window. A key up before the beat is
// early, while one preceding its own key down is a stale event.
export function holdMark(
    timing: HoldWindow,
    now: number,
    released: boolean,
    reduced = false,
): HoldMark | null {
    if (!Number.isFinite(now) || (released && now < timing.at)) return null;
    const fill = holdFill(Math.max(0, now - timing.dueMs), timing.lengthMs, released);
    if (!fill) return null;
    const { state } = fill;
    const end = !released
        ? null
        : state === "short"
          ? "early"
          : state === "long"
            ? "late"
            : "on-time";
    // Keep the lift signal under reduced motion. A real release always
    // shows the player's position on the track.
    const fraction =
        reduced && !released
            ? state === "holding"
                ? 0
                : state === "ready"
                  ? 1 / HOLD_TRACK
                  : 1
            : fill.fraction;
    return { state, fraction, start: timing.start, end };
}

export function holdFill(elapsedMs: number, targetMs: number, released: boolean): HoldFill | null {
    if (!(targetMs > 0 && elapsedMs >= 0 && Number.isFinite(targetMs + elapsedMs))) {
        return null;
    }
    const ratio = elapsedMs / targetMs;
    const state =
        ratio < RELEASE_FROM
            ? released
                ? "short"
                : "holding"
            : ratio <= RELEASE_TO
              ? "ready"
              : "long";
    return { state, fraction: Math.min(1, ratio / HOLD_TRACK) };
}
