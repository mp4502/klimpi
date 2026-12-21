// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { RunNote } from "./shareCard";
import type { Hotspot } from "./tempo";

export type PracticeSuggestion = {
    from: number;
    to: number;
    reason: "notes" | "pace";
};

// Count trouble at the printed bar, never at the cursor's position after
// it advanced. Resumes and both visits to a repeat retain their bar numbers.
// A single slip is weak evidence. A second slip or a sustained slowdown
// in the same or an adjacent bar earns one short, directly playable loop.
export function suggestPractice(
    notes: readonly RunNote[],
    hotspots: readonly Hotspot[],
    measureCount: number,
): PracticeSuggestion | null {
    if (measureCount < 2) {
        return null;
    }
    const bars = new Map<number, { errors: number; slow: number }>();
    let stretch = 0;
    for (const [i, note] of notes.entries()) {
        const bar = note.writtenBar;
        if (bar === undefined || !Number.isInteger(bar) || bar < 1 || bar > measureCount) {
            continue;
        }
        // Hotspots use run indices in playing order. A skipped note never
        // supplied a timing sample, and its penalty is already in wrongBefore.
        while (stretch < hotspots.length && hotspots[stretch]!.endIndex < i) {
            stretch++;
        }
        const slow = !note.skipped && i >= (hotspots[stretch]?.startIndex ?? Infinity);
        const errors = Math.max(note.skipped ? 1 : 0, note.wrongBefore);
        if (!errors && !slow) {
            continue;
        }
        const counts = bars.get(bar) ?? { errors: 0, slow: 0 };
        counts.errors += errors;
        // Time spent correcting a wrong key is one problem, not two.
        if (!errors && slow) {
            counts.slow++;
        }
        bars.set(bar, counts);
    }
    let best: PracticeSuggestion | null = null;
    let highest = 1;
    for (const [from, first] of bars) {
        const second = bars.get(from + 1);
        const errors = first.errors + (second?.errors ?? 0);
        const count = errors + first.slow + (second?.slow ?? 0);
        if (count > highest || (count === highest && best && from < best.from)) {
            best = { from, to: second ? from + 1 : from, reason: errors ? "notes" : "pace" };
            highest = count;
        }
    }
    return best;
}
