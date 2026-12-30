// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useEffect, useRef, useState } from "react";
import { todayKey } from "../../core/daily";
import type { Hand } from "../../core/matcher";
import type { MidiNoteEvent } from "../../core/midi";
import type { PassagePerformance } from "../../core/passagePerformance";
import {
    nextPassage,
    passageTask,
    type PlanPiece,
    type PlanTask,
    samePlanPiece,
} from "../../core/practicePlan";
import { usePracticePlanStore } from "../contexts/services";
import { useLatest } from "./useLatest";

type Attempt = { piece: PlanPiece; today: string; task: PlanTask };
type Completion = Attempt & { result: PassagePerformance };
type Status = "saving" | "saved" | "changed" | "failed";
type Pass = {
    attempt: Attempt;
    phase: "playing" | "releasing" | "saving" | "turning" | "starting";
    keys: MidiNoteEvent[];
};

// Even a stalled storage lock or a stuck final key must not buffer a
// performance indefinitely. Allow a press and lift of every MIDI key.
const MAX_BUFFERED_EVENTS = 2 * 128;

// The last strike closes the matcher. The old hand still owns its key-ups
// until the last finger lifts. Save that pass exactly once, then hand any
// fresh strikes to the next matcher after the new hand has rendered.
export function usePlanPerformance(
    result: PassagePerformance | null,
    holdingNote: boolean,
    setHand: (hand: Hand) => void,
    handMap?: string,
    openPassage?: (task: PlanTask) => void,
) {
    const store = usePracticePlanStore();
    const open = useLatest(openPassage);
    const active = useRef<Pass | null>(null);
    const [progress, setProgress] = useState<Attempt | null>(null);
    const [record, setRecord] = useState<{ run: Completion; status: Status } | null>(null);

    const stop = useCallback(() => {
        active.current = null;
        setProgress(null);
    }, []);
    useEffect(
        () => () => {
            active.current = null;
        },
        [],
    );

    function assignment(
        id: string,
        bars: number,
        range: { from: number; to: number },
        rendered?: readonly Hand[],
    ): Attempt | undefined {
        const today = todayKey(new Date());
        const piece = store.load().find((entry) => entry.id === id);
        if (!piece || piece.bars !== bars) return;
        const hands = rendered ?? piece.study?.hands;
        if (!hands) return;
        const task = passageTask(piece, today, range, hands);
        if (task && !task.done) return { piece, today, task };
    }

    // Switching hands doesn't navigate: reloading the original link should
    // pick up the saved hand on this exact passage. Begin checks the score too.
    function savedHand(id: string, bars: number, range: { from: number; to: number }) {
        const task = assignment(id, bars, range)?.task;
        if (task?.continuing) return task.hands[task.step];
    }

    function begin(
        id: string,
        bars: number,
        range: { from: number; to: number },
        hand: Hand,
        hands: readonly Hand[],
    ) {
        stop();
        setRecord(null);
        const attempt = assignment(id, bars, range, hands);
        if (!attempt || hand !== hands[attempt.task.step]) return;
        active.current = { attempt, phase: "playing", keys: [] };
        setProgress(attempt);
    }

    function lastStrike() {
        const pass = active.current;
        if (pass?.phase === "playing") pass.phase = "releasing";
    }

    function defer(event: MidiNoteEvent, held: boolean) {
        const pass = active.current;
        if (!pass || pass.phase === "playing") return false;
        // A synthesized key-up after a disconnect or blur isn't a finish.
        // Release the old voice, but discard the hand-off and its queued keys.
        if (event.cancelled || (!held && pass.keys.length >= MAX_BUFFERED_EVENTS)) {
            stop();
            return !held;
        }
        if (held) return false;
        pass.keys.push(event);
        return true;
    }

    const isCurrent = useCallback(
        ({ piece }: Attempt) => {
            const found = store.load().find((entry) => entry.id === piece.id);
            return !!found && samePlanPiece(found, piece);
        },
        [store],
    );

    const save = useCallback(
        async (run: Completion, owner?: Pass) => {
            setRecord({ run, status: "saving" });
            const { piece, today, task, result } = run;
            const { stage, hands, step } = task;
            const edit = await store.commit(piece, today, {
                stage,
                hand: hands[step]!,
                hands,
                handMap,
                result,
                rating: "auto",
            });
            setRecord((current) => (current?.run === run ? { run, status: edit.status } : current));
            // Retry from the report and a late write after Exit may update the
            // record, but neither may start a new matcher.
            if (!owner || active.current !== owner) return;
            const saved =
                edit.status === "saved" ? edit.pieces.find((p) => p.id === piece.id) : undefined;
            // Only new work runs through the piece. A scheduled review is
            // one pass, even if there is also a new passage due today.
            const next = saved && !task.review ? nextPassage(saved, today) : undefined;
            const hand = next?.hands[next.step];
            const turning = next && next.stage !== stage;
            if (!saved || !next || !hand || (turning && !open.current)) {
                stop();
                return;
            }
            const attempt = { piece: saved, today, task: next };
            if (turning && !isCurrent(attempt)) {
                stop();
                setRecord({ run, status: "changed" });
                return;
            }
            active.current = { attempt, phase: turning ? "turning" : "starting", keys: owner.keys };
            setHand(hand);
            setProgress(attempt);
            if (turning) {
                setRecord(null);
                open.current?.(next);
            }
        },
        [store, stop, setHand, handMap, isCurrent],
    );

    useEffect(() => {
        const pass = active.current;
        if (!result || holdingNote || pass?.phase !== "releasing") return;
        pass.phase = "saving";
        // New work can span midnight. Date it on the final lift, keeping
        // the original piece snapshot for the locked write. A scheduled
        // review and a manual retry stay bound to the day they were offered.
        const { attempt } = pass;
        const today = attempt.task.review ? attempt.today : todayKey(new Date());
        void save({ ...attempt, today, result }, pass);
    }, [result, holdingNote, save]);

    // Claim a committed continuation once. A different tab can change the
    // assignment between the write and the render that applies its hand.
    function advance(range: { from: number; to: number }, hands: readonly Hand[], hand: Hand) {
        const pass = active.current;
        if ((pass?.phase !== "starting" && pass?.phase !== "turning") || pass.attempt !== progress)
            return;
        const { task } = progress;
        if (
            !isCurrent(progress) ||
            task.from !== range.from ||
            task.to !== range.to ||
            task.hands[task.step] !== hand ||
            task.hands.length !== hands.length ||
            task.hands.some((value, index) => value !== hands[index])
        ) {
            stop();
            setRecord((value) => value && { ...value, status: "changed" });
            return;
        }
        pass.phase = "playing";
        return pass.keys.splice(0);
    }

    const feedback = record
        ? { result: record.run.result, status: record.status, retry: () => void save(record.run) }
        : null;
    return {
        begin,
        savedHand,
        lastStrike,
        defer,
        turning: () => active.current?.phase === "turning",
        advance,
        stop,
        progress: progress?.task,
        feedback,
        clear: () => setRecord(null),
    };
}

export type PlanFeedback = ReturnType<typeof usePlanPerformance>["feedback"];
