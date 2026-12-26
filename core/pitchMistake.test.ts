// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { pitchMistake } from "./pitchMistake";

describe("pitchMistake", () => {
    it("recognises wrong octaves above and below, including several octaves", () => {
        for (const played of [36, 48, 72, 96]) {
            expect(pitchMistake(played, [60])).toEqual({ played, target: 60, kind: "octave" });
        }
    });

    it("counts black keys and the B/C and E/F boundaries as neighbours", () => {
        for (const [played, target] of [
            [59, 60],
            [61, 60],
            [65, 64],
            [64, 65],
        ] as const) {
            expect(pitchMistake(played, [target])?.kind).toBe("neighbour");
        }
        expect(pitchMistake(62, [60])?.kind).toBe("other");
        expect(pitchMistake(73, [60])?.kind).toBe("other");
    });

    it("uses the nearest unplayed chord tone, breaking a tie consistently across hands", () => {
        expect(pitchMistake(62, [64, 60])?.target).toBe(60);
        expect(pitchMistake(61, [60, 64, 67], [60])).toEqual({
            played: 61,
            target: 64,
            kind: "other",
        });
        expect(pitchMistake(72, [60, 64, 67], [67, 64])?.kind).toBe("octave");
    });

    it("leaves matches, re-strikes, unisons, rests and fully credited groups alone", () => {
        expect(pitchMistake(60, [60, 60, 64], [60])).toBeNull();
        expect(pitchMistake(64, [60, 64])).toBeNull();
        expect(pitchMistake(62, [])).toBeNull();
        expect(pitchMistake(62, [60], [60])).toBeNull();
    });
});
