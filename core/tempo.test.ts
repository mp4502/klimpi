// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import {
    findHotspots,
    instantaneousBpm,
    median,
    rampedTempo,
    tempoSeries,
    type TempoPoint,
    type TempoTrainer,
    TRAINER_STEP,
    trainTempo,
} from "./tempo";

describe("instantaneousBpm", () => {
    it("returns the reference tempo when played exactly on time", () => {
        expect(instantaneousBpm(100, 600, 600)).toBe(100);
    });

    it("reads faster playing as a higher bpm", () => {
        // Half the time for the same notated gap doubles the tempo.
        expect(instantaneousBpm(100, 600, 300)).toBe(200);
    });

    it("reads slower playing as a lower bpm", () => {
        expect(instantaneousBpm(100, 600, 1200)).toBe(50);
    });

    it("guards against a zero or negative gap", () => {
        expect(instantaneousBpm(100, 600, 0)).toBe(0);
    });
});

describe("tempoSeries", () => {
    const onsets = (notated: number[], actual: number[]) =>
        notated.map((targetMs, index) => ({ targetMs, playedMs: actual[index]! }));

    it("emits one point per gap, starting at the second note", () => {
        // Notated quarter notes at 100 bpm are 600 ms apart.
        const notated = [0, 600, 1200, 1800];
        // Played steadily at 120 bpm: 500 ms apart.
        const actual = [0, 500, 1000, 1500];
        const series = tempoSeries(100, onsets(notated, actual));
        expect(series.map((p) => p.index)).toEqual([1, 2, 3]);
        expect(series.every((p) => p.bpm === 120)).toBe(true);
    });

    it("skips a chord or out-of-order gap instead of emitting a 0 bpm point", () => {
        // The third onset repeats the second (a chord), and notated index 3 also
        // repeats: both gaps are non-positive and would otherwise score 0 bpm.
        const notated = [0, 600, 600, 1200];
        const actual = [0, 500, 500, 1000];
        const series = tempoSeries(100, onsets(notated, actual));
        // Only the two real gaps survive; no 0-bpm point sneaks in.
        expect(series.map((p) => p.index)).toEqual([1, 3]);
        expect(series.some((p) => p.bpm === 0)).toBe(false);
    });
});

describe("median", () => {
    it("returns 0 for an empty list", () => {
        expect(median([])).toBe(0);
    });

    it("averages the two middle values for an even count", () => {
        expect(median([10, 20, 30, 40])).toBe(25);
    });

    it("takes the middle value for an odd count", () => {
        expect(median([30, 10, 20])).toBe(20);
    });
});

describe("findHotspots", () => {
    function points(bpms: number[]): TempoPoint[] {
        return bpms.map((bpm, i) => ({ index: i + 1, bpm }));
    }

    it("flags a sustained slow stretch", () => {
        const hotspots = findHotspots(points([100, 70, 70, 100]), 100);
        expect(hotspots).toEqual([{ startIndex: 2, endIndex: 3 }]);
    });

    it("ignores a single slow hiccup below the minimum run", () => {
        expect(findHotspots(points([100, 60, 100, 100]), 100)).toEqual([]);
    });

    it("finds a slow stretch that runs to the end", () => {
        const hotspots = findHotspots(points([100, 100, 60, 60]), 100);
        expect(hotspots).toEqual([{ startIndex: 3, endIndex: 4 }]);
    });

    it("returns nothing for a steady performance", () => {
        expect(findHotspots(points([100, 98, 102, 99]), 100)).toEqual([]);
    });
});

describe("two clean passes", () => {
    const dial: TempoTrainer = { tempo: 100, target: 108, on: true, clean: null, pass: null };
    const start = { type: "start", exercise: "both", loop: false } as const;
    const loop = { ...start, loop: true };
    const good = { type: "finish", clean: true } as const;
    const miss = { type: "finish", clean: false } as const;
    const stop = { type: "stop" } as const;
    const play = (...events: Parameters<typeof trainTempo>[1][]) => events.reduce(trainTempo, dial);

    it("consumes each run once, even when leaving the stage after the final key", () => {
        const first = play(start, good);
        expect(first).toMatchObject({ tempo: 100, clean: "both", pass: null });
        expect(trainTempo(first, stop)).toBe(first);
        expect(trainTempo(first, good)).toBe(first);
        expect(play(start, good, stop, start, good)).toMatchObject({ tempo: 105, clean: null });
    });

    it("requires two fresh laps per step, caps the last one and never slows down", () => {
        expect(play(loop, good, good, good)).toMatchObject({ tempo: 105, clean: "both" });
        expect(play(loop, good, good, good, good, good)).toMatchObject({ tempo: 108, clean: null });
        expect(play({ type: "adjust", target: 90 }, loop, good, good).tempo).toBe(100);
    });

    it("does not let a correction, a miss or a stopped pass bridge clean passes", () => {
        const slip = { type: "mistake" } as const;
        expect(play(loop, good, slip).clean).toBeNull();
        expect(play(loop, good, slip, good, good)).toMatchObject({ tempo: 100, clean: "both" });
        expect(play(loop, good, miss, good).tempo).toBe(100);
        expect(play(loop, good, miss, good, good).tempo).toBe(105);
        expect(play(start, good, start, stop, start, good).tempo).toBe(100);
    });

    it("cannot combine hands, ranges, restarts, partial runs or changed settings", () => {
        expect(play(start, good, { ...start, exercise: "left" }, good).tempo).toBe(100);
        expect(play(start, good, { ...loop, exercise: "7–8" }, good).tempo).toBe(100);
        expect(play(start, good, start, start, good).tempo).toBe(100);
        expect(play(start, good, { ...start, exercise: null }, good, start, good).tempo).toBe(100);
        const off = { type: "adjust", on: false } as const;
        expect(play(start, good, off, start, good, { ...off, on: true }, start, good).tempo).toBe(
            100,
        );
        expect(play(start, good, { type: "adjust", target: 120 }, start, good).tempo).toBe(100);
    });

    it("discards the mixed-speed lap even after undoing a slider move", () => {
        const changed = play(
            loop,
            good,
            { type: "adjust", tempo: 95 },
            { type: "adjust", tempo: 100 },
            good,
        );
        expect(changed).toMatchObject({ tempo: 100, clean: null });
        expect(trainTempo(trainTempo(changed, good), good).tempo).toBe(105);
    });
});

describe("rampedTempo", () => {
    it("steps toward the target after a cleared run", () => {
        expect(rampedTempo(100, 140)).toBe(100 + TRAINER_STEP);
    });

    it("lands exactly on the target rather than overshooting it", () => {
        expect(rampedTempo(138, 140)).toBe(140);
    });

    it.each([
        ["already at the target", 140, 140],
        ["past the target", 160, 140],
    ])("leaves a slider %s alone", (_case, current, target) => {
        // The ramp only ever raises the tempo — a lower target must not snap the
        // player back down mid-practice.
        expect(rampedTempo(current, target)).toBe(current);
    });
});
