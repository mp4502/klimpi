// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { PRESS_TICK, RELEASE_TICK, holdMark, holdWindow } from "./holdBars";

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
            from: expect.closeTo(0.416),
            to: RELEASE_TICK,
        });
        expect(holdMark(timing, 1500, true)?.end).toBe("on-time");
        expect(holdMark(timing, 1800, false)).toEqual({
            start: "late",
            end: null,
            state: "long",
            from: expect.closeTo(0.416),
            to: 1,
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
            from: 0,
            to: expect.closeTo(0.032),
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

describe("one timeline for press and release", () => {
    const target = { dueMs: 1000, intervalMs: 500, pace: 1 };
    const play = (at: number, up: number) => holdMark(holdWindow(target, at, 500, 1)!, up, true)!;

    it("moves a whole late or early interval without changing its width", () => {
        const exact = play(1000, 1500);
        expect(exact).toMatchObject({ from: PRESS_TICK, to: RELEASE_TICK });
        for (const delta of [-125, -50, 0, 50, 125]) {
            const shifted = play(1000 + delta, 1500 + delta);
            expect(shifted.from).toBeCloseTo(0.2 + (0.6 * delta) / 500);
            expect(shifted.to - shifted.from).toBeCloseTo(exact.to - exact.from);
        }
    });

    it("leaves both ticks fixed for long, short and locally paced notes", () => {
        for (const pace of [0.5, 1, 1.5]) {
            for (const quarters of [0.5, 1, 2, 4]) {
                const timing = holdWindow({ ...target, pace }, 1000, 500, quarters)!;
                const length = 500 * pace * quarters;
                const halfway = holdMark(timing, 1000 + length / 2, false)!;
                expect(halfway).toMatchObject({ from: PRESS_TICK, state: "holding", end: null });
                expect(halfway.to).toBeCloseTo(0.5);
                expect(holdMark(timing, 1000 + length, true)?.to).toBeCloseTo(RELEASE_TICK);
            }
        }
    });

    it("clips only the drawing and keeps both timing verdicts for outliers", () => {
        expect(play(500, 2000)).toMatchObject({ from: 0, to: 1, start: "early", end: "late" });
        expect(play(500, 520)).toMatchObject({ from: 0, to: 0, end: "early" });
        expect(play(1800, 1800)).toMatchObject({ from: 1, to: 1, start: "late", end: "late" });
        expect(play(1050, 1050)).toMatchObject({
            from: expect.closeTo(0.26),
            to: expect.closeTo(0.26),
        });
    });

    it("never draws backwards when the frame clock trails a late press", () => {
        const timing = holdWindow(target, 1560, 500, 1)!;
        for (const reduced of [true, false]) {
            const frame = holdMark(timing, 1500, false, reduced)!;
            expect(frame.to).toBe(frame.from);
            expect(frame.end).toBeNull();
        }
        expect(holdMark(timing, 1500, true)).toBeNull();
    });

    it("uses the same release window for the live cue and a real lift", () => {
        const timing = holdWindow(target, 1000, 500, 1)!;
        expect(holdMark(timing, 1399, false)?.state).toBe("holding");
        expect(holdMark(timing, 1399, true)?.state).toBe("short");
        expect(holdMark(timing, 1400, false)?.state).toBe("ready");
        expect(holdMark(timing, 1600, true)?.state).toBe("ready");
        expect(holdMark(timing, 1601, true)?.state).toBe("long");
        expect(holdMark(timing, Infinity, false)).toBeNull();
    });
});
