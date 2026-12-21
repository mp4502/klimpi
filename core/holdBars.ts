// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

export type HoldState = "holding" | "short" | "ready" | "long";
export type HoldFill = { state: HoldState; fraction: number };

// Leave some track beyond the target so that a late lift is visible.
// The same limits draw the release band and judge the player's key-up.
export const HOLD_TRACK = 1.35;
export const RELEASE_FROM = 0.8;
export const RELEASE_TO = 1.2;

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
