// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { accuracy, barDots, landBeat } from "./beatDots";

describe("pulse and note timing", () => {
    it("keeps the exact thresholds inclusive in either direction", () => {
        for (const sign of [-1, 1]) {
            expect(accuracy(100 * sign, 500)).toBe("steady");
            expect(accuracy(101 * sign, 500)).toBe("near");
            expect(accuracy(250 * sign, 500)).toBe("near");
            expect(accuracy(251 * sign, 500)).toBe("far");
        }
        expect(accuracy(0, 0)).toBeNull();
    });

    it("learns the player's pace from recent written gaps, excluding the one being rated", () => {
        const a = landBeat([], { elapsedMs: 0 }, 10);
        expect(a.rating).toBeNull();
        const b = landBeat(a.recent, { elapsedMs: 500 }, 1010);
        const c = landBeat(b.recent, { elapsedMs: 750 }, 1510);
        expect(c.scale).toBe(2);
        expect(landBeat(c.recent, { elapsedMs: 1250 }, 2510).rating).toBe("steady");
        expect(landBeat(c.recent, { elapsedMs: 1250 }, 2510, true).rating).toBe("far");
        expect(landBeat(c.recent, { elapsedMs: 1250 }, 2200).rating).toBe("near");
        const pause = landBeat(c.recent, { elapsedMs: 1250 }, 12000);
        expect(pause.rating).toBe("far");
        expect(pause.recent).toHaveLength(1);
        expect(landBeat(c.recent, { elapsedMs: 0 }, 2510).rating).toBeNull();
        expect(landBeat(c.recent, { dueMs: 2000, intervalMs: 200 }, 1910).rating).toBe("near");
    });

    it("freezes both ends to the pace before this key and starts afresh after a pause", () => {
        const a = landBeat([], { elapsedMs: 0 }, 100);
        expect(a.target).toEqual({ dueMs: 100, intervalMs: null, pace: 1 });
        const b = landBeat(a.recent, { elapsedMs: 500 }, 850);
        const c = landBeat(b.recent, { elapsedMs: 1000 }, 1350);
        // Two intervals of 750 and 500 ms give the next beat a 625 ms interval.
        const d = landBeat(c.recent, { elapsedMs: 1500 }, 2210);
        expect(d.target).toEqual({ dueMs: 1975, intervalMs: 625, pace: 1.25 });
        expect(d.scale).not.toBe(d.target.pace);
        expect(landBeat(c.recent, { elapsedMs: 1500 }, 2210, true).target).toEqual({
            dueMs: 1850,
            intervalMs: 500,
            pace: 1,
        });
        expect(landBeat(c.recent, { elapsedMs: 1500 }, 9000).target).toEqual({
            dueMs: 9000,
            intervalMs: null,
            pace: 1,
        });
    });

    const four = { start: 1, length: 1, beats: 4, beatType: 4 };
    it("follows uneven spacing, deduplicates hands and retains offbeat attacks", () => {
        const dots = barDots(
            four,
            [
                { whole: 1, x: 20, attack: true },
                { whole: 1.125, x: 60, attack: true },
                { whole: 1.125, x: 61, attack: true },
                { whole: 1.5, x: 250, attack: false },
            ],
            10,
            400,
            10,
        );
        expect(dots.filter((d) => d.kind !== "division").map((d) => d.whole)).toEqual([
            1, 1.125, 1.25, 1.5, 1.75,
        ]);
        expect(dots[0]).toEqual({ whole: 1, x: 20, kind: "down" });
        expect(dots.find((d) => d.whole === 1.0625)?.x).toBeCloseTo(40.5);
        expect(dots.find((d) => d.whole === 1.75)?.x).toBe(325);
    });

    it("groups compound beats, avoids a false downbeat on a pickup and thins a narrow bar", () => {
        const compound = barDots({ start: 0, length: 0.75, beats: 6, beatType: 8 }, [], 0, 240, 10);
        expect(compound.filter((d) => d.kind !== "division").map((d) => d.whole)).toEqual([
            0, 0.375,
        ]);
        const pickup = barDots({ ...four, length: 0.25 }, [], 0, 10, 10);
        expect(pickup).toEqual([{ whole: 1, x: 0, kind: "beat" }]);
        expect(barDots({ ...four, length: 0 }, [], 0, 50, 10)).toEqual([]);
        expect(barDots(four, [], 0, 40, 10).filter((d) => d.kind === "beat")).toHaveLength(3);
    });
});
