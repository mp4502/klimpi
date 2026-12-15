// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { memoryStore } from "../adapters/memoryStore";
import { createHistoryStore } from "../stores/historyStore";
import { createPracticeLogStore } from "../stores/practiceLogStore";
import { useLoopPractice } from "./useLoopPractice";

afterEach(cleanup);

function mount() {
    const store = memoryStore();
    const history = createHistoryStore(store);
    const practiceLog = createPracticeLogStore(store);
    const report = vi.fn();
    const view = renderHook(() => useLoopPractice({ history, practiceLog }, report));
    return { ...view, history, practiceLog, report };
}

describe("loop practice accounting", () => {
    it("counts laps and the unfinished tail once, including the gap across laps", () => {
        const { result, history, practiceLog, unmount } = mount();
        result.current.begin({ looped: true, pieceId: "piece" });
        for (const timestamp of [100, 600, 1100]) result.current.cleared({ timestamp });
        result.current.lap();
        expect(practiceLog.load()[0]).toMatchObject({
            notes: 3,
            activeMs: 1000,
            pieces: ["piece"],
        });
        result.current.cleared({ timestamp: 1600 });
        result.current.cleared({ timestamp: 2100, skipped: true });
        result.current.cleared({ timestamp: 2600 });
        result.current.stop();
        result.current.stop();
        unmount();
        expect(Object.values(history.load()).reduce((a, b) => a + b, 0)).toBe(5);
        expect(practiceLog.load()[0]).toMatchObject({ notes: 5, activeMs: 2500 });
    });

    it("logs a one-note tail on unmount, and leaves ordinary runs to grading", () => {
        const { result, history, practiceLog, unmount } = mount();
        result.current.begin({ looped: false, pieceId: "whole" });
        result.current.cleared({ timestamp: 100 });
        result.current.stop();
        expect(history.load()).toEqual({});
        result.current.begin({ looped: true });
        result.current.cleared({ timestamp: 500 });
        unmount();
        expect(practiceLog.load()[0]).toMatchObject({ notes: 1, activeMs: 0, pieces: [] });
    });

    it("flushes before restarting, keeps piece attribution and ignores an empty drill", () => {
        const { result, practiceLog } = mount();
        result.current.begin({ looped: true, pieceId: "first" });
        result.current.cleared({ timestamp: 100 });
        result.current.begin({ looped: true, pieceId: "second" });
        result.current.cleared({ timestamp: 1000 });
        result.current.cleared({ timestamp: 1500 });
        result.current.stop();
        result.current.begin({ looped: true, pieceId: "empty" });
        result.current.lap();
        result.current.stop();
        expect(practiceLog.load()[0]).toMatchObject({
            notes: 3,
            activeMs: 500,
            pieces: ["first", "second"],
        });
    });

    it.each(["history", "practiceLog"] as const)(
        "reports a failed %s write and still tries the other store",
        (failed) => {
            const { result, history, practiceLog, report } = mount();
            vi.spyOn(failed === "history" ? history : practiceLog, "record").mockReturnValue(false);
            result.current.begin({ looped: true, pieceId: "piece" });
            result.current.cleared({ timestamp: 100 });
            result.current.lap();
            expect(report).toHaveBeenLastCalledWith(false);
            expect(
                failed === "history"
                    ? practiceLog.load().length
                    : Object.keys(history.load()).length,
            ).toBe(1);
            result.current.cleared({ timestamp: 600 });
            result.current.lap();
            expect(report).toHaveBeenLastCalledWith(false);
        },
    );
});
