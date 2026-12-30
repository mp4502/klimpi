// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useEffect, useRef, useState } from "react";
import { todayKey } from "../../core/daily";
import type { Hand } from "../../core/matcher";
import type { PassagePerformance } from "../../core/passagePerformance";
import { dayPlan, type PlanPiece, taskForHands } from "../../core/practicePlan";
import { usePracticePlanStore } from "../contexts/services";

type Attempt = {
    piece: PlanPiece;
    today: string;
    stage: number;
    hand: Hand;
    hands: readonly Hand[];
};
type Completion = Attempt & { result: PassagePerformance };
type Status = "saving" | "saved" | "changed" | "failed";

// This lives with the matcher. The practice bar unmounts during playback,
// so an effect on that bar could credit one performance again after Listen.
export function usePlanPerformance(result: PassagePerformance | null, holdingNote: boolean) {
    const store = usePracticePlanStore();
    const attempt = useRef<Attempt | null>(null);
    const [record, setRecord] = useState<{ run: Completion; status: Status } | null>(null);

    // Capture the assignment before the first key. The store will recheck this
    // exact snapshot and local date under the same lock that writes the result.
    function begin(
        id: string,
        bars: number,
        range: { from: number; to: number },
        hand: Hand,
        hands: readonly Hand[],
    ) {
        attempt.current = null;
        setRecord(null);
        const today = todayKey(new Date());
        const piece = store.load().find((entry) => entry.id === id);
        if (!piece || piece.bars !== bars) return;
        const offered = dayPlan(piece, today).tasks.find(
            (task) => task.from === range.from && task.to === range.to && !task.done,
        );
        const task = offered && taskForHands(piece, offered, hands);
        if (task && hand === hands[task.step]) {
            attempt.current = { piece, today, stage: task.stage, hand, hands };
        }
    }

    const save = useCallback(
        async (run: Completion) => {
            setRecord({ run, status: "saving" });
            const { piece, today, stage, hand, hands, result } = run;
            const status = await store.change(piece, today, {
                stage,
                hand,
                hands,
                result,
                rating: "auto",
            });
            setRecord((current) => (current?.run === run ? { run, status } : current));
        },
        [store],
    );

    useEffect(() => {
        if (!result || holdingNote || !attempt.current) return;
        const run = { ...attempt.current, result };
        // Consume before awaiting the write. Undo, a rerender or another
        // key release can never reuse a finished run.
        attempt.current = null;
        void save(run);
    }, [result, holdingNote, save]);

    const feedback =
        record && record.run.result === result
            ? { result, status: record.status, retry: () => void save(record.run) }
            : null;
    return { begin, feedback };
}

export type PlanFeedback = ReturnType<typeof usePlanPerformance>["feedback"];
