// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { suggestPractice } from "./practiceSuggestion";
import type { RunNote } from "./shareCard";

const hit = (writtenBar: number, wrongBefore = 0): RunNote => ({
    writtenBar,
    wrongBefore,
    playedMs: 0,
    targetMs: 0,
});

describe("choosing a practice loop from a completed run", () => {
    it("offers adjacent problem bars and keeps the printed numbering on a partial pass", () => {
        expect(
            suggestPractice(
                [hit(6), hit(7, 1), hit(7), { ...hit(8, 1), skipped: true }, hit(9)],
                [],
                9,
            ),
        ).toEqual({ from: 7, to: 8, reason: "notes" });
    });
    it("keeps isolated trouble to one bar across repeats, without filling in an easy neighbour", () => {
        expect(suggestPractice([hit(2, 1), hit(4, 1), hit(5), hit(4, 1), hit(5)], [], 5)).toEqual({
            from: 4,
            to: 4,
            reason: "notes",
        });
    });
    it("uses slow stretches on the existing tempo curve without counting a correction twice", () => {
        const slow = [{ startIndex: 1, endIndex: 2 }];
        expect(suggestPractice([hit(8), hit(9), hit(10)], slow, 10)).toEqual({
            from: 9,
            to: 10,
            reason: "pace",
        });
        expect(suggestPractice([hit(9), hit(10, 1)], slow, 10)).toBeNull();
    });
    it("prefers the largest cluster and breaks ties in printed order", () => {
        expect(suggestPractice([hit(10, 2), hit(3, 2), hit(7, 1), hit(8, 2)], [], 10)).toEqual({
            from: 7,
            to: 8,
            reason: "notes",
        });
        expect(suggestPractice([hit(10, 2), hit(3, 2)], [], 10)).toEqual({
            from: 3,
            to: 3,
            reason: "notes",
        });
    });
    it("stays quiet for a clean run, unlocated notes, isolated slips and one-bar pieces", () => {
        expect(suggestPractice([], [], 8)).toBeNull();
        expect(suggestPractice([hit(1), hit(2)], [], 8)).toBeNull();
        expect(
            suggestPractice(
                [{ wrongBefore: 2, targetMs: 0, playedMs: 0 }, hit(9, 4), hit(0, 3)],
                [],
                8,
            ),
        ).toBeNull();
        expect(suggestPractice([hit(3, 1), hit(5, 1)], [], 8)).toBeNull();
        expect(suggestPractice([hit(1, 2)], [], 1)).toBeNull();
    });
});
