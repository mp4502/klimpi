// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { GOOD_MS, type Gap, type Onset, struckGaps } from "./rhythm";

export type PassagePerformance = {
    wrong: number;
    missed: number;
    total: number;
    pauses: number;
    longestPauseMs: number;
    fluency: number | null;
};

// A chord has a single onset at the first key down. Keep the spread too,
// since a long search for its last key can happen even at the very end.
export type PassageOnset = Pick<Onset, "targetMs" | "playedMs"> & { spreadMs: number };

const PAUSE_MS = 1000;
const PAUSE_FACTOR = 3;

function timed(gap: Gap | null | undefined): gap is Gap {
    return (
        !!gap &&
        gap.played > 0 &&
        gap.notated > 0 &&
        Number.isFinite(gap.played) &&
        Number.isFinite(gap.notated)
    );
}

// Called once on completion, with only the principal attacks of the chosen
// hand. The written times already include rests, ties and changes of tempo.
// Wrong presses and forgiving skips affect accuracy separately from rhythm.
export function passageTiming(
    onsets: readonly PassageOnset[],
): Pick<PassagePerformance, "pauses" | "longestPauseMs" | "fluency"> {
    const gaps = struckGaps(onsets);
    // Use the lower median. Even with just three notes, a long pause in
    // one of the two gaps must not set the pace the pause is judged by.
    const scales = gaps
        .filter(timed)
        .map((gap) => gap.played / gap.notated)
        .sort((a, b) => a - b);
    const pace = scales.length >= 2 ? scales[Math.floor((scales.length - 1) / 2)] : undefined;
    let pauses = 0;
    let longestPauseMs = 0;
    let loss = 0;
    for (const [i, onset] of onsets.entries()) {
        // Count a prolonged chord and the late next attack it caused once.
        let pause =
            Number.isFinite(onset.spreadMs) && onset.spreadMs >= PAUSE_MS ? onset.spreadMs : 0;
        let deviation = 0;
        const gap = gaps[i + 1];
        if (pace && timed(gap)) {
            const expected = gap.notated * pace;
            const delta = gap.played - expected;
            if (
                Math.round(delta) >= PAUSE_MS &&
                Math.round(gap.played) >= Math.round(PAUSE_FACTOR * expected)
            ) {
                pause = Math.max(pause, delta);
            }
            // Allow small input jitter and a quarter of the player's own
            // interval. Beyond that, lose credit gradually, at most one gap.
            const margin = Math.max(GOOD_MS, expected / 4);
            deviation = Math.max(0, Math.abs(delta) - margin) / expected;
        }
        if (pause > 0) {
            pauses++;
            longestPauseMs = Math.max(longestPauseMs, Math.round(pause));
        }
        loss += pause ? 1 : Math.min(1, deviation);
    }
    return {
        pauses,
        longestPauseMs,
        fluency: pace ? Math.round(100 * Math.max(0, 1 - loss / scales.length)) : null,
    };
}
