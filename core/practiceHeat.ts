// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { RunNote } from "./shareCard";

// One verdict per printed bar in a completed run or lap. A repeated passage
// cannot earn extra credit, or hide an earlier mistake, on its second visit.
export type PracticeBars = ReadonlyMap<number, boolean>;
export type PracticeHeat = Readonly<Record<number, number>>;
export const MAX_HEAT = 6;

export function practiceBars(
    notes: readonly Pick<RunNote, "writtenBar" | "wrongBefore" | "skipped">[],
): PracticeBars {
    const bars = new Map<number, boolean>();
    for (const { writtenBar: bar, wrongBefore, skipped } of notes) {
        if (bar === undefined || !Number.isSafeInteger(bar) || bar < 1) continue;
        bars.set(bar, bars.get(bar) !== false && !skipped && wrongBefore === 0);
    }
    return bars;
}

// Keep up grades only beats the practised hand owed. Read the final verdicts
// after late strikes have settled. A silent playback tells us nothing.
export function timedBars(
    beats: readonly { bar: number; notes: readonly unknown[] }[],
    hits: readonly boolean[],
    mistakes: ReadonlySet<number> | null,
): PracticeBars {
    const bars = new Map<number, boolean>();
    if (mistakes === null) return bars;
    let i = 0;
    for (const { bar, notes } of beats) {
        if (!notes.length) continue;
        const hit = hits[i++];
        bars.set(bar, hit === true && !mistakes.has(bar) && bars.get(bar) !== false);
    }
    return i === hits.length ? bars : new Map();
}

export function normalizeHeat(raw: unknown): PracticeHeat {
    const heat: Record<number, number> = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return heat;
    for (const [key, value] of Object.entries(raw)) {
        const bar = Number(key);
        if (!Number.isSafeInteger(bar) || bar < 1 || String(bar) !== key) continue;
        if (Number.isInteger(value) && value >= 1 && value <= MAX_HEAT) heat[bar] = value;
    }
    return heat;
}

// A single bad pass starts light. Each clean pass halves its weight, so
// even a persistent trouble spot clears after three successful passes.
export function heatAfterPass(previous: PracticeHeat, bars: PracticeBars): PracticeHeat {
    const heat = { ...previous };
    for (const [bar, clean] of bars) {
        const prior = previous[bar] ?? 0;
        const next = clean ? Math.floor(prior / 2) : Math.min(MAX_HEAT, prior + 2);
        if (next) heat[bar] = next;
        else delete heat[bar];
    }
    return heat;
}
