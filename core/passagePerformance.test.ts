// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { type PassageOnset, passageTiming } from "./passagePerformance";

function beats(...times: number[]): PassageOnset[] {
    return times.map((playedMs, i) => ({ playedMs, targetMs: 500 * i, spreadMs: 0 }));
}

describe("self-paced passage timing", () => {
    it("needs at least two real gaps to infer pace, even with a long first wait", () => {
        for (const notes of [
            [],
            beats(9000),
            beats(9000, 25000),
            beats(9000, 9000, 9000, 20000),
            beats(9000, Number.NaN, 12000),
        ]) {
            expect(passageTiming(notes)).toEqual({ pauses: 0, longestPauseMs: 0, fluency: null });
        }
    });

    it("fits a slow player to the written gaps, including a long hold or rest", () => {
        const notes = [0, 250, 750, 2750, 3250].map((targetMs) => ({
            targetMs,
            playedMs: 5000 + targetMs * 4,
            spreadMs: 0,
        }));
        expect(passageTiming(notes)).toEqual({ pauses: 0, longestPauseMs: 0, fluency: 100 });
    });

    it("does not count a brief wobble as a stop, but distinguishes persistent unevenness", () => {
        expect(passageTiming(beats(0, 500, 1080, 1520, 2020)).fluency).toBe(100);
        expect(passageTiming(beats(0, 2000, 4200, 6100, 8300)).fluency).toBe(100);
        const uneven = passageTiming(beats(0, 500, 1500, 2000, 3000));
        expect(uneven.pauses).toBe(0);
        expect(uneven.fluency).toBeLessThan(80);
        expect(uneven.fluency).toBeGreaterThan(0);
    });

    it("catches a stall in either of the two gaps of a short passage", () => {
        const stalled = { pauses: 1, longestPauseMs: 2000, fluency: 50 };
        expect(passageTiming(beats(0, 2500, 3000))).toEqual(stalled);
        expect(passageTiming(beats(0, 500, 3000))).toEqual(stalled);
    });

    it("requires both a threefold gap and at least a second of extra waiting", () => {
        expect(passageTiming(beats(0, 400, 1799, 2199)).pauses).toBe(0);
        expect(passageTiming(beats(0, 400, 1800, 2200)).longestPauseMs).toBe(1000);
        expect(passageTiming(beats(0, 800, 3199, 3999)).pauses).toBe(0);
        expect(passageTiming(beats(0, 800, 3200, 4000)).longestPauseMs).toBe(1600);
    });

    it("counts separate pauses and reports only the longest excess, in milliseconds", () => {
        expect(passageTiming(beats(0, 500, 3500, 4000, 6000, 6500))).toEqual({
            pauses: 2,
            longestPauseMs: 2500,
            fluency: 60,
        });
    });

    it("does not double count a split chord that made the next attack late", () => {
        const notes = beats(0, 500, 3500, 4000);
        notes[1]!.spreadMs = 2500;
        expect(passageTiming(notes)).toEqual({ pauses: 1, longestPauseMs: 2500, fluency: 67 });
    });

    it("catches searching for a key even on a one-chord passage", () => {
        const notes = beats(5000);
        notes[0]!.spreadMs = 999;
        expect(passageTiming(notes).pauses).toBe(0);
        notes[0]!.spreadMs = 1000;
        expect(passageTiming(notes)).toEqual({ pauses: 1, longestPauseMs: 1000, fluency: null });
    });
});
