// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { HOLD_TRACK, holdFill, holdMark, holdWindow } from "./holdBars";

describe("press and release timing", () => {
    const target = { dueMs: 1000, intervalMs: 500, pace: 1 };
    it("judges the two ends independently, including both exact window edges", () => {
        // A two-beat note with a 100 ms attack window and a 200 ms release window.
        for (const [down, start] of [
            [899, "early"],
            [900, "on-time"],
            [1100, "on-time"],
            [1101, "late"],
        ] as const) {
            const timing = holdWindow(target, down, 500, 2)!;
            for (const [up, end] of [
                [1799, "early"],
                [1800, "on-time"],
                [2200, "on-time"],
                [2201, "late"],
            ] as const) {
                expect(holdMark(timing, up, true)).toMatchObject({ start, end });
            }
        }
    });
    it("does not award a release for crossing the lift cue or the end of the track", () => {
        const timing = holdWindow(target, 1180, 500, 1)!;
        expect(holdMark(timing, 1500, false)).toEqual({
            start: "late",
            end: null,
            state: "ready",
            fraction: 1 / HOLD_TRACK,
        });
        expect(holdMark(timing, 1500, true)?.end).toBe("on-time");
        expect(holdMark(timing, 1800, false)).toEqual({
            start: "late",
            end: null,
            state: "long",
            fraction: 1,
        });
        expect(holdMark(timing, 1800, true)?.end).toBe("late");
    });
    it("can lift an early note before the beat but never before its actual press", () => {
        const timing = holdWindow(target, 820, 500, 1)!;
        expect(holdMark(timing, 819, true)).toBeNull();
        expect(holdMark(timing, 860, true)).toEqual({
            start: "early",
            end: "early",
            state: "short",
            fraction: 0,
        });
        expect(holdMark(timing, 1320, true)).toMatchObject({ start: "early", end: "early" });
        expect(holdMark(timing, 1500, true)).toMatchObject({ start: "early", end: "on-time" });
    });
    it("ignores invalid targets, clocks and missing durations", () => {
        for (const bad of [NaN, Infinity, 0, -1]) {
            expect(holdWindow(target, 1200, 500, bad)).toBeNull();
            expect(holdWindow({ ...target, pace: bad }, 1200, 500, 1)).toBeNull();
            expect(holdWindow({ ...target, intervalMs: bad }, 1200, 500, 1)).toBeNull();
        }
        expect(holdWindow(target, NaN, 500, 1)).toBeNull();
        expect(holdWindow({ ...target, dueMs: Infinity }, 1200, 500, 1)).toBeNull();
        expect(holdMark(holdWindow(target, 1200, 500, 1)!, NaN, true)).toBeNull();
    });
});

describe("feedback about the length of a key press", () => {
    it("counts up without calling a key that is still down short", () => {
        expect(holdFill(500, 1000, false)).toEqual({
            state: "holding",
            fraction: 0.5 / HOLD_TRACK,
        });
        expect(holdFill(500, 1000, true)?.state).toBe("short");
        expect(holdFill(800, 1000, false)?.state).toBe("ready");
        expect(holdFill(1200, 1000, true)?.state).toBe("ready");
        expect(holdFill(1201, 1000, true)?.state).toBe("long");
        expect(holdFill(3000, 1000, false)).toEqual({ state: "long", fraction: 1 });
    });
    it("skips missing lengths and inconsistent clocks", () => {
        for (const [held, target] of [
            [0, 0],
            [100, -1],
            [-1, 50],
            [NaN, 250],
            [250, Infinity],
        ] as const) {
            expect(holdFill(held, target, true)).toBeNull();
        }
    });
});
