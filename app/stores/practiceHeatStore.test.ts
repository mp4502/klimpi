// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it, vi } from "vitest";
import { memoryStore } from "../adapters/memoryStore";
import { createPracticeHeatStore } from "./practiceHeatStore";

const missed = new Map([[7, false]]);
const clean = new Map([[7, true]]);
describe("practice heat store", () => {
    it("uses the latest stored pass under the piece lock and never bleeds into another piece", async () => {
        const kv = memoryStore();
        const edits: Array<() => void> = [];
        const store = createPracticeHeatStore(kv, (key, edit) => {
            expect(key).toBe("klimpi:heat:one");
            return new Promise((resolve) => edits.push(() => resolve(edit())));
        });
        const a = store.record("one", missed);
        const b = store.record("one", missed);
        const c = store.record("one", clean);
        expect(store.load("one")).toBeNull();
        for (const run of edits) run();
        expect(await Promise.all([a, b, c])).toEqual([true, true, true]);
        expect(store.load("one")).toEqual({ 7: 2 });
        expect(store.load("two")).toBeNull();
        expect(store.load("one")).toBe(store.load("one"));
    });

    it("skips empty changes and only reports and publishes saved updates", async () => {
        const kv = memoryStore();
        const store = createPracticeHeatStore(kv, async (_, edit) => edit());
        const listener = vi.fn();
        store.subscribe(listener);
        expect(await store.record("s", clean)).toBe(true);
        expect(await store.record("s", new Map())).toBe(true);
        expect(kv.keys()).toEqual([]);
        vi.spyOn(kv, "set").mockReturnValueOnce(false);
        expect(await store.record("s", missed)).toBe(false);
        expect(store.load("s")).toBeNull();
        expect(listener).not.toHaveBeenCalled();
        expect(await store.record("s", missed)).toBe(true);
        expect(store.load("s")).toEqual({ 7: 2 });
        expect(listener).toHaveBeenCalledTimes(1);
        const refused = createPracticeHeatStore(kv, async () => {
            throw new Error("denied");
        });
        expect(await refused.record("s", clean)).toBe(false);
        expect(store.load("s")).toEqual({ 7: 2 });
    });
});
