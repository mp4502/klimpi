// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import type { PassagePerformance } from "./passagePerformance";
import { shiftDay } from "./dateKey";
import {
    addToPlan,
    changePlan,
    dayPlan,
    assessPassage,
    type PlanChange,
    type PlanPiece,
    planHref,
    readPlan,
    reviewInterval,
} from "./practicePlan";

const day = "2026-12-31";
const tomorrow = "2027-01-01";
const a = { id: "one", title: "First", bars: 11 };
const b = { id: "two", title: "Second", bars: 1 };
const clean = { wrong: 0, missed: 0, total: 10, pauses: 0, longestPauseMs: 0, fluency: 100 };
const stumble = { ...clean, wrong: 2 };
const uneven = { ...clean, fluency: 74 };
const pause = { ...clean, pauses: 1, longestPauseMs: 1500 };
const both = ["right", "left", "both"] as const;
function run(
    stage: number,
    result: PassagePerformance = clean,
    hand: (typeof both)[number] = "both",
    hands: readonly (typeof both)[number][] = ["both"],
) {
    return { stage, rating: "auto" as const, hand, hands, result };
}
const [first, second] = addToPlan([], [a, b]) as [PlanPiece, PlanPiece];
function edit(piece: PlanPiece, date: string, change: PlanChange) {
    const changed = changePlan([piece], piece, date, change)![0]!;
    expect(readPlan([changed])).toEqual([changed]);
    return changed;
}

function master(piece: PlanPiece, date: string, action: ReturnType<typeof run>) {
    const once = edit(piece, date, action);
    expect(dayPlan(once, date).tasks.find((task) => task.stage === action.stage)).toMatchObject({
        streak: true,
        done: false,
    });
    return edit(once, date, action);
}

describe("the daily practice plan", () => {
    it("adds a batch once in selection order and preserves existing progress", () => {
        const started = master(first, day, run(1, clean));
        expect(addToPlan([started], [a, b, b])).toEqual([started, second]);
        expect(dayPlan(second, day).tasks[0]).toMatchObject({ from: 1, to: 1 });
        expect(addToPlan([], [a, { ...b, bars: 0 }])).toBeNull();
        expect(addToPlan([], [])).toEqual([]);
    });

    it("reopens only the last unmastered passage in a plan saved before hand practice", () => {
        const old = {
            ...a,
            length: 4,
            sections: [
                { on: day, to: 4, interval: 3 },
                { on: tomorrow, to: 8, interval: 1 },
            ],
        };
        const piece = readPlan([old])[0]!;
        expect(dayPlan(piece, tomorrow)).toMatchObject({
            end: 4,
            tasks: [{ from: 5, to: 8, done: false, tried: true }],
        });
        expect(edit(piece, tomorrow, { length: 2 }).sections).toHaveLength(1);
        const next = master(piece, tomorrow, run(2, clean, "right", both));
        expect(next.study?.step).toBe(1);
        expect(readPlan(JSON.parse(JSON.stringify([next])))).toEqual([next]);
    });

    it("leaves a missed piece on its pending bars, resizes only the new section and trims the tail", () => {
        const started = master(first, day, run(1, clean));
        expect(dayPlan(started, day).tasks).toMatchObject([
            { done: false, from: 5, to: 8 },
            { done: true, from: 1, to: 4 },
        ]);
        expect(dayPlan(started, "2027-01-03").tasks).toMatchObject([{ from: 5, to: 8 }]);
        const resized = edit(started, tomorrow, { length: 6 });
        expect(dayPlan(resized, tomorrow).tasks).toMatchObject([{ stage: 2, from: 5, to: 10 }]);
        const done = master(resized, tomorrow, run(2, clean));
        const last = dayPlan(done, "2027-01-02").tasks[0]!;
        expect(last).toMatchObject({ stage: 3, from: 11, to: 11 });
        expect(planHref("one", last)).toBe("/play/one?loop=11-11&plan=1");
        const all = master(done, "2027-01-02", run(3, clean));
        expect(dayPlan(all, "2027-01-03")).toEqual({
            tasks: [],
            end: 11,
            nextReview: "2027-01-07",
        });
        expect(dayPlan(all, "2027-01-07").tasks).toMatchObject([{ review: true, from: 1, to: 4 }]);
    });

    it("can finish a piece today without sharing a streak, undo or review between passages", () => {
        const right = run(1, clean, "right", ["right"]);
        const left = run(2, clean, "left", ["left"]);
        const piece = { ...first, handMap: "rrrrllllbbb" };
        const one = master(piece, day, right);
        const pending = edit(one, day, left);
        expect(dayPlan(pending, day).tasks).toMatchObject([
            { from: 5, to: 8, stage: 2, step: 0, streak: true },
        ]);
        expect(changePlan([pending], pending, day, { stage: 1, rating: "undo" })).toBeNull();
        const two = edit(pending, day, left);
        expect(dayPlan(two, day).tasks[0]).toMatchObject({
            from: 9,
            to: 11,
            stage: 3,
            step: 0,
            hands: both,
            streak: false,
        });
        expect(edit(two, day, { stage: 2, rating: "undo" }).study).toEqual(pending.study);
        const done = both.reduce((p, hand) => master(p, day, run(3, clean, hand, both)), two);
        expect(dayPlan(done, day).tasks).toMatchObject([{ stage: 3, done: true }]);
        expect(done.sections.map((s) => [s.to, s.on, s.interval])).toEqual([
            [4, day, 7],
            [8, day, 7],
            [11, day, 7],
        ]);
        const due = shiftDay(day, 7);
        expect(dayPlan(done, due).tasks).toMatchObject([{ stage: 1, review: true }]);
        const reviewed = edit(done, due, right);
        expect(dayPlan(reviewed, due).tasks).toMatchObject([
            { stage: 1, review: true, done: true },
        ]);
        expect(dayPlan(reviewed, shiftDay(due, 1)).tasks[0]?.stage).toBe(2);
    });

    it("uses the rendered map for old plans and skips silent stretches in the same edit", () => {
        const handMap = "ssss--------ll--";
        const piece = { ...first, bars: handMap.length };
        const once = edit(piece, day, run(1));
        const next = edit(once, day, { ...run(1), handMap });
        expect(readPlan(JSON.parse(JSON.stringify([next])))[0]?.handMap).toBe(handMap);
        expect(next.sections.map((s) => [s.to, s.interval])).toEqual([
            [4, 7],
            [8, 0],
            [12, 0],
        ]);
        expect(dayPlan(next, day).tasks).toMatchObject([
            { from: 13, to: 16, hands: ["left"], step: 0 },
            { from: 1, to: 4, canUndo: true },
        ]);
        expect(edit(next, day, { stage: 1, rating: "undo" })).toMatchObject({
            sections: [],
            study: once.study,
        });
        const tail = { ...first, handMap: "ssss-------" };
        const all = master(tail, day, run(1));
        expect(dayPlan(all, day)).toMatchObject({
            end: 11,
            tasks: [{ stage: 1, done: true, to: 4 }],
        });
        expect(dayPlan(all, shiftDay(day, 7)).tasks).toMatchObject([{ stage: 1, review: true }]);
        expect(edit(all, day, { stage: 1, rating: "undo" }).sections).toEqual([]);
        const stale = edit(tail, day, run(1));
        for (const invalid of ["ssss", "ssssrrrrrrr", "ssss------x"])
            expect(changePlan([stale], stale, day, { ...run(1), handMap: invalid })).toBeNull();
    });

    it.each([
        ["a wrong note", { ...clean, wrong: 1 }],
        ["a miss", { ...clean, missed: 1 }],
        ["a long pause", pause],
        ["unsteady rhythm", uneven],
    ] as const)("requires two consecutive passes after %s, even across days", (_case, result) => {
        const piece = { ...first, handMap: "bbbbrrllsss" };
        const right = run(1, clean, "right", both);
        const once = edit(piece, day, right);
        const resumed = readPlan(JSON.parse(JSON.stringify([once])))[0]!;
        expect(dayPlan(resumed, tomorrow).tasks).toMatchObject([
            { streak: true, step: 0, tried: false },
        ]);
        expect(edit(resumed, tomorrow, right).study?.step).toBe(1);
        const tried = edit(resumed, tomorrow, { ...right, result });
        expect(dayPlan(tried, tomorrow)).toMatchObject({
            end: 0,
            tasks: [{ tried: true, streak: false, step: 0, done: false }],
        });
        const later = dayPlan(tried, "2027-02-01");
        expect(later).toMatchObject({
            end: 0,
            nextReview: null,
            tasks: [{ stage: 1, from: 1, to: 4, step: 0, tried: false }],
        });
        expect(planHref("one", later.tasks[0]!)).toContain("&hands=right");
        expect(edit(tried, tomorrow, { stage: 1, rating: "undo" }).study).toEqual(once.study);
        expect(master(tried, tomorrow, right).study?.step).toBe(1);
    });

    it("automatically advances one hand at a time, with undo restoring the last clean run", () => {
        const piece = { ...first, handMap: "bbbbrrllsss" };
        const right = run(1, clean, "right", both);
        const left = run(1, clean, "left", both);
        const together = run(1, clean, "both", both);
        for (const action of [left, together, run(1), { ...right, stage: 2 }])
            expect(changePlan([piece], piece, day, action)).toBeNull();
        const once = edit(piece, day, right);
        expect(edit(once, day, { stage: 1, rating: "undo" })).toEqual(piece);
        expect(changePlan([once], piece, day, right)).toBeNull();
        const readyLeft = edit(once, day, right);
        expect(dayPlan(readyLeft, day)).toMatchObject({
            end: 0,
            tasks: [{ step: 1, passedHand: "right", tried: true, done: false, streak: false }],
        });
        expect(planHref("one", dayPlan(readyLeft, tomorrow).tasks[0]!)).toContain("&hands=left");
        for (const action of [right, together])
            expect(changePlan([readyLeft], readyLeft, day, action)).toBeNull();
        const redo = edit(readyLeft, day, { stage: 1, rating: "undo" });
        expect(redo.study).toEqual(once.study);
        expect(changePlan([redo], redo, day, { stage: 1, rating: "undo" })).toBeNull();
        const readyBoth = master(readyLeft, tomorrow, left);
        expect(planHref("one", dayPlan(readyBoth, tomorrow).tasks[0]!)).toContain("&hands=both");
        const unfinished = edit(readyBoth, tomorrow, { ...together, result: stumble });
        expect(dayPlan(unfinished, "2027-01-02")).toMatchObject({
            end: 0,
            tasks: [{ stage: 1, step: 2, from: 1, to: 4 }],
        });
        const mastered = master(unfinished, "2027-01-02", together);
        expect(dayPlan(mastered, "2027-01-02")).toMatchObject({
            end: 4,
            tasks: [
                { stage: 2, done: false, step: 0 },
                { stage: 1, done: true, step: 2 },
            ],
        });
        const undone = edit(mastered, "2027-01-02", { stage: 1, rating: "undo" });
        expect(dayPlan(undone, "2027-01-02")).toMatchObject({
            end: 0,
            tasks: [{ step: 2, done: false, streak: true }],
        });
        expect(dayPlan(mastered, "2027-01-03").tasks).toMatchObject([
            { from: 5, to: 8, step: 0, hands: both, streak: false },
        ]);
        expect(dayPlan(mastered, "2027-01-09").tasks[0]).toMatchObject({
            from: 1,
            to: 4,
            step: 2,
            review: true,
        });
    });

    it("restarts only the resized passage and skips unplayable hands", () => {
        const piece = { ...first, handMap: "llrr----sss" };
        const pending = master(piece, day, run(1, clean, "right", both));
        expect(edit(pending, day, { length: 4 })).toEqual(pending);
        const small = edit(pending, day, { length: 2 });
        expect(dayPlan(small, day).tasks).toMatchObject([
            { step: 0, hands: ["left"], tried: false },
        ]);
        const one = master(small, day, run(1, clean, "left", ["left"]));
        expect(dayPlan(one, tomorrow)).toMatchObject({
            end: 2,
            tasks: [{ step: 0, hands: ["right"] }],
        });
        const two = master(one, tomorrow, run(2, clean, "right", ["right"]));
        expect(dayPlan(two, tomorrow).tasks[0]).toMatchObject({ from: 9, to: 10, step: 0 });
        // Older plans can still open directly on a silent passage.
        const beforeRests = { ...two, sections: two.sections.slice(0, 2) };
        const manual = edit(beforeRests, tomorrow, { stage: 3, rating: "skip", hands: [] });
        expect(dayPlan(manual, tomorrow).tasks).toMatchObject([
            { stage: 4, from: 7, to: 8 },
            { stage: 3, done: true, canUndo: true },
        ]);
        expect(edit(manual, tomorrow, { stage: 3, rating: "undo" }).sections).toEqual(
            beforeRests.sections,
        );
        const enlarged = edit(beforeRests, "2027-01-02", { length: 4 });
        const skip = { stage: 3, rating: "skip", hands: [] } as const;
        expect(changePlan([one], one, tomorrow, { ...skip, stage: 2 })).toBeNull();
        const skipped = edit(enlarged, "2027-01-02", skip);
        expect(edit(skipped, "2027-01-02", { stage: 3, rating: "undo" })).toEqual(enlarged);
        expect(dayPlan(skipped, "2027-01-03")).toMatchObject({
            end: 8,
            nextReview: "2027-01-07",
            tasks: [{ from: 9, to: 11, hands: ["both"] }],
        });
    });

    it("keeps reviews independent of fresh work and undoes either in either order", () => {
        const started = master(first, day, run(1, clean));
        const due = shiftDay(day, 7);
        const resized = edit(started, due, { length: 2 });
        expect(dayPlan(resized, due).tasks).toMatchObject([
            { review: true, from: 1, to: 4 },
            { stage: 2, from: 5, to: 6 },
        ]);
        const fresh = master(resized, due, run(2, clean));
        const rated = edit(fresh, due, run(1, stumble));
        expect(dayPlan(rated, due).tasks).toMatchObject([
            { review: true, done: true, due: "2027-01-08" },
            { review: false, done: false, from: 7, to: 8 },
            { review: false, done: true, due: "2027-01-14" },
        ]);
        expect(edit(rated, due, { stage: 1, rating: "undo" })).toEqual(fresh);
        const reviewed = edit(resized, due, run(1, stumble));
        const undone = edit(rated, due, { stage: 2, rating: "undo" });
        expect(undone.sections).toEqual(reviewed.sections);
        expect(undone.study?.rated?.streak).toBe(1);
        const pending = edit(resized, due, run(2, clean, "right", both));
        expect(edit(pending, due, run(1, uneven)).study).toEqual(pending.study);
    });

    it("selects the most overdue review and never reveals a second one the same day", () => {
        const one = master(first, day, run(1, clean));
        const two = master(one, tomorrow, run(2, clean));
        const late = "2027-02-01";
        expect(dayPlan(two, late).tasks.map((task) => task.stage)).toEqual([1, 3]);
        const reviewed = edit(two, late, run(1, uneven));
        expect(dayPlan(reviewed, late).tasks.map((task) => task.stage)).toEqual([1, 3]);
        expect(dayPlan(reviewed, shiftDay(late, 1)).tasks[0]?.stage).toBe(2);
    });

    it("refuses stale callbacks, invalid edits and a second rating for a confirmed stage", () => {
        const started = master(first, day, run(1, clean));
        const rating = run(1, stumble);
        expect(changePlan([started], first, day, rating)).toBeNull();
        expect(changePlan([started], started, day, rating)).toBeNull();
        expect(edit(started, day, { length: 1 }).sections).toEqual(started.sections);
        expect(changePlan([started], started, tomorrow, rating)).toBeNull();
        expect(changePlan([started], started, tomorrow, { stage: 1, rating: "undo" })).toBeNull();
        expect(changePlan([started], started, tomorrow, "remove")).toEqual([]);
        expect(changePlan([], started, tomorrow, "remove")).toBeNull();
        for (const length of [0, -1, 1.5, 8, Number.NaN, Infinity]) {
            expect(changePlan([started], started, tomorrow, { length })).toBeNull();
        }
    });

    it("discards corrupt pieces without accepting holes or losing valid neighbours", () => {
        const section = { to: 4, on: day, interval: 3 };
        const invalid = [
            null,
            1,
            { ...first, length: 0 },
            { ...first, bars: -1 },
            { ...first, handMap: "short" },
            { ...first, handMap: "xxxxxxxxxxx" },
            { ...first, study: { hands: both, step: 3 } },
            { ...first, before: { hands: both, step: 3 } },
            {
                ...first,
                study: { hands: both, step: 0, rated: { on: day, passed: false, streak: 2 } },
            },
            { ...first, study: { hands: ["left", "right"], step: 1 } },
            { ...first, study: { hands: both, step: 0, rated: { on: day, passed: true } } },
            ...[
                [section, section],
                [{ ...section, to: 12 }],
                [{ ...section, interval: 0 }],
                [{ ...section, on: "2027-02-31" }],
                [{ ...section, previous: section }],
            ].map((sections) => ({ ...first, sections })),
        ];
        expect(readPlan([second, ...invalid, first, first])).toEqual([second, first]);
        expect(readPlan({})).toEqual([]);
    });

    it("uses the reported timing and accuracy for advancement and review intervals", () => {
        for (const invalid of [
            { ...clean, total: 0 },
            { ...clean, wrong: -1 },
            { ...clean, fluency: 101 },
            { ...clean, fluency: NaN },
            { ...clean, missed: 11 },
            { ...clean, pauses: 1 },
            { ...clean, longestPauseMs: 1600 },
        ])
            expect(changePlan([first], first, day, run(1, invalid))).toBeNull();
        expect(assessPassage({ ...clean, fluency: null, total: 1 })).toBe("easy");
        expect(assessPassage({ ...clean, fluency: 80 })).toBe("easy");
        expect(assessPassage({ ...clean, fluency: 79 })).toBe("ok");
        expect(assessPassage({ ...clean, wrong: 1 })).toBe("ok");
        expect(assessPassage({ ...clean, wrong: 1, missed: 1 })).toBe("hard");
        expect(assessPassage(pause)).toBe("ok");
        expect(assessPassage({ ...pause, longestPauseMs: 3000 })).toBe("hard");
        expect(assessPassage({ ...pause, pauses: 2 })).toBe("hard");
        const mastered = master(first, day, run(1));
        const review = (result: PassagePerformance) =>
            edit(mastered, shiftDay(day, 7), run(1, result)).sections[0]!.interval;
        expect(review(stumble)).toBe(1);
        expect(review(uneven)).toBe(3);
        expect(review(clean)).toBe(21);
        expect(reviewInterval(120, "easy")).toBe(180);
    });
});
