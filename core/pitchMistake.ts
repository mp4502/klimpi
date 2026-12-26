// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

export type PitchMistake = {
    kind: "octave" | "neighbour" | "other";
    played: number;
    target: number;
};

// Use the same reference for the extra note on the staff and its explanation.
// In a rolled chord, prefer the nearest key still owed. A repeated correct
// key is still correct, even if the matcher has already credited it.
export function pitchMistake(
    played: number,
    expected: readonly number[],
    credited: readonly number[] = [],
): PitchMistake | null {
    if (expected.includes(played)) return null;
    let target: number | undefined;
    let distance = Number.POSITIVE_INFINITY;
    for (const pitch of expected) {
        if (credited.includes(pitch)) continue;
        const gap = Math.abs(played - pitch);
        if (gap < distance || (gap === distance && target !== undefined && pitch < target)) {
            target = pitch;
            distance = gap;
        }
    }
    if (target === undefined) return null;
    return {
        played,
        target,
        kind: distance === 1 ? "neighbour" : distance % 12 === 0 ? "octave" : "other",
    };
}
