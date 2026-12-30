// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { afterEach, describe, expect, it, vi } from "vitest";
import { todayKey } from "../../core/daily";
import { memoryStore } from "../adapters/memoryStore";
import { withStorageLock } from "../adapters/browserStore";
import { createPracticePlanStore } from "./practicePlanStore";

const a = { id: "a", title: "Tune A", bars: 14 };
const b = { id: "b", title: "Tune B", bars: 12 };

const run = {
    stage: 1,
    rating: "auto",
    hand: "both",
    hands: ["both"],
    result: { wrong: 0, missed: 0, total: 10, pauses: 0, longestPauseMs: 0, fluency: 100 },
} as const;
afterEach(() => vi.useRealTimers());

describe("saving today's plan", () => {
    it("accepts another piece's update but never overwrites newer work on this section", async () => {
        const kv = memoryStore();
        const left = createPracticePlanStore(kv, withStorageLock);
        const right = createPracticePlanStore(kv, withStorageLock);
        const day = todayKey(new Date());
        await left.add([a]);
        const original = left.load()[0]!;
        await right.add([a, b]);
        const other = right.load()[1]!;
        expect(await right.change(other, day, { length: 6 })).toBe("saved");
        expect(await left.change(original, day, run)).toBe("saved");
        expect(await right.change(original, day, run)).toBe("changed");
        expect(right.load()).toMatchObject([
            { sections: [], study: { step: 0, rated: { on: day, passed: false, streak: 1 } } },
            { length: 6 },
        ]);
        expect(right.load()).toBe(right.load());
    });

    it("returns the exact snapshot it saved even if another edit wins the next lock", async () => {
        const kv = memoryStore();
        const first = createPracticePlanStore(kv, withStorageLock);
        await first.add([a]);
        const day = todayKey(new Date());
        const delayed = createPracticePlanStore(kv, async (_key, edit) => {
            const saved = edit();
            await first.change(first.load()[0]!, day, run);
            return saved;
        });
        const saved = await delayed.commit(first.load()[0]!, day, run);
        expect(saved).toMatchObject({
            status: "saved",
            pieces: [{ sections: [], study: { rated: { streak: 1 } } }],
        });
        expect(delayed.load()[0]?.sections).toHaveLength(1);
    });

    it("takes the calendar day and plan snapshot after the lock is acquired", async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 11, 31, 23, 59));
        const kv = memoryStore();
        const immediate = createPracticePlanStore(kv, withStorageLock);
        await immediate.add([a]);
        const delayed = createPracticePlanStore(kv, async (_key, edit) => {
            await Promise.resolve();
            return edit();
        });
        const piece = delayed.load()[0]!;
        const pending = delayed.change(piece, "2026-12-31", run);
        vi.setSystemTime(new Date(2027, 0, 1));
        expect(await pending).toBe("changed");
        expect(immediate.load()).toEqual([piece]);
    });

    it("reports failed writes without publishing an unsaved plan or completion", async () => {
        const kv = memoryStore({ "klimpi:practice-plan": "bad" });
        const plan = createPracticePlanStore(kv, withStorageLock);
        expect(plan.load()).toEqual([]);
        await plan.add([a]);
        const before = plan.load();
        const listener = vi.fn();
        const off = plan.subscribe(listener);
        kv.set = () => false;
        expect(await plan.add([b])).toBe(false);
        expect(await plan.change(before[0]!, todayKey(new Date()), run)).toBe("failed");
        expect(plan.load()).toBe(before);
        expect(listener).not.toHaveBeenCalled();
        off();
        const blocked = createPracticePlanStore(kv, async () => {
            throw Error("no locks");
        });
        expect(await blocked.add([b])).toBe(false);
    });
});
