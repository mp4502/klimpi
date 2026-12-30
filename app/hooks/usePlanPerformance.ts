// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useEffect, useRef, useState } from "react";
import { todayKey } from "../../core/daily";
import type { Hand } from "../../core/matcher";
import type { MidiNoteEvent } from "../../core/midi";
import type { PassagePerformance } from "../../core/passagePerformance";
import { passageTask, type PlanPiece, type PlanTask, samePlanPiece } from "../../core/practicePlan";
import { usePracticePlanStore } from "../contexts/services";

type Attempt = { piece: PlanPiece; today: string; task: PlanTask };
type Completion = Attempt & { result: PassagePerformance };
type Status = "saving" | "saved" | "changed" | "failed";
type Pass = {
    attempt: Attempt;
    phase: "playing" | "releasing" | "saving" | "starting";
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
) {
    const store = usePracticePlanStore();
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

    const save = useCallback(
        async (run: Completion, owner?: Pass) => {
            setRecord({ run, status: "saving" });
            const { piece, today, task, result } = run;
            const { stage, hands, step } = task;
            const edit = await store.commit(piece, today, {
                stage,
                hand: hands[step]!,
                hands,
                result,
                rating: "auto",
            });
            setRecord((current) => (current?.run === run ? { run, status: edit.status } : current));
            // Retry from the report and a late write after Exit may update the
            // record, but neither may start a new matcher.
            if (!owner || active.current !== owner) return;
            const saved =
                edit.status === "saved" ? edit.pieces.find((p) => p.id === piece.id) : undefined;
            const next = saved && passageTask(saved, today, task, hands);
            const hand = next?.hands[next.step];
            if (!saved || !next || next.done || !hand) {
                stop();
                return;
            }
            const attempt = { piece: saved, today, task: next };
            active.current = { attempt, phase: "starting", keys: owner.keys };
            setHand(hand);
            setProgress(attempt);
        },
        [store, stop, setHand],
    );

    useEffect(() => {
        const pass = active.current;
        if (!result || holdingNote || pass?.phase !== "releasing") return;
        pass.phase = "saving";
        void save({ ...pass.attempt, result }, pass);
    }, [result, holdingNote, save]);

    // Claim a committed continuation once. A different tab can change the
    // assignment between the write and the render that applies its hand.
    function advance() {
        const pass = active.current;
        if (pass?.phase !== "starting" || pass.attempt !== progress) return;
        const current = store.load().find((entry) => entry.id === progress.piece.id);
        if (
            !current ||
            !samePlanPiece(current, progress.piece) ||
            progress.today !== todayKey(new Date())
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
        advance,
        stop,
        progress: progress?.task,
        feedback,
        clear: () => setRecord(null),
    };
}

export type PlanFeedback = ReturnType<typeof usePlanPerformance>["feedback"];
