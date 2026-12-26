// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { heatAfterPass, normalizeHeat, practiceBars, timedBars } from "./practiceHeat";

describe("personal bar heat", () => {
    it("counts a printed bar once across chords, slips, skips and repeats", () => {
        const pass = practiceBars([
            { writtenBar: 7, wrongBefore: 4 },
            { writtenBar: 8, wrongBefore: 0, skipped: true },
            { writtenBar: 7, wrongBefore: 0 },
            { writtenBar: 9, wrongBefore: 0 },
            { writtenBar: 0, wrongBefore: 1 },
            { wrongBefore: 1 },
        ]);
        expect([...pass]).toEqual([
            [7, false],
            [8, false],
            [9, true],
        ]);
        expect(heatAfterPass({}, pass)).toEqual({ 7: 2, 8: 2 });
    });

    it("saturates on repeated errors, cools only rehearsed bars and eventually clears them", () => {
        const miss = new Map([[7, false]]);
        const clean = new Map([[7, true]]);
        let heat = heatAfterPass({ 8: 2 }, miss);
        expect(heat[7]).toBe(2);
        heat = heatAfterPass(heat, miss);
        expect(heat[7]).toBe(4);
        for (let i = 0; i < 12; i++) heat = heatAfterPass(heat, miss);
        expect(heat).toEqual({ 7: 6, 8: 2 });
        const better = heatAfterPass(heat, clean);
        expect(better).toEqual({ 7: 3, 8: 2 });
        expect(heatAfterPass(heatAfterPass(better, clean), clean)).toEqual({ 8: 2 });
        expect(heatAfterPass(heat, new Map())).toEqual(heat);
        expect(heat[7]).toBe(6);
    });

    it("aligns the final timed verdicts with playable steps, ignoring rests and a silent run", () => {
        const beats = [
            { bar: 3, notes: [60] },
            { bar: 4, notes: [] },
            { bar: 5, notes: [62, 65] },
            { bar: 6, notes: [63] },
        ];
        const hits = [true, false, true];
        expect([...timedBars(beats, hits, new Set([3]))]).toEqual([
            [3, false],
            [5, false],
            [6, true],
        ]);
        expect(timedBars(beats, hits, null).size).toBe(0);
        expect(timedBars(beats, [true], new Set()).size).toBe(0);
    });

    it("does not use damaged data or unbounded values as bar numbers or colours", () => {
        for (const junk of [null, 3, "7", [2, 4]]) expect(normalizeHeat(junk)).toEqual({});
        expect(
            normalizeHeat({ 0: 2, "-4": 2, "02": 3, "1.5": 2, x: 2, 7: 99, 8: 1, 9: "3", 10: -1 }),
        ).toEqual({ 8: 1 });
    });
});
