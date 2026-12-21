// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { HOLD_TRACK, holdFill } from "./holdBars";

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
