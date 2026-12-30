// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from "react";
import type { Hand } from "../../../core/matcher";
import type { PassagePerformance } from "../../../core/passagePerformance";
import { PLAN_FLUENCY_TARGET, type PlanPiece, type PlanTask } from "../../../core/practicePlan";
import { getLocale } from "../../paraglide/runtime.js";
import { m } from "../../paraglide/messages.js";
import { Button } from "../ui/button";
import { compactFieldClasses } from "../ui/classes";
import { CheckIcon } from "../ui/icons";

export function planHandLabel(hand: Hand, hands: readonly Hand[]) {
    if (hand === "right") return m.hand_right();
    if (hand === "left") return m.hand_left();
    return hands.length === 1 ? m.drill_hands_one() : m.hand_both();
}

export function passageBars(task: PlanTask, bars: number) {
    return task.from === task.to
        ? m.plan_bar({ bar: task.from, total: bars })
        : m.fingering_bars({ from: task.from, to: task.to, total: bars });
}

export function passageSummary({
    wrong,
    missed,
    pauses,
    longestPauseMs,
    fluency,
}: PassagePerformance) {
    const accuracy = m.plan_accuracy({ wrong, missed });
    const timing = pauses
        ? m.plan_pauses({
              count: pauses,
              seconds: (longestPauseMs / 1000).toLocaleString(getLocale(), {
                  maximumFractionDigits: 1,
              }),
          })
        : m.plan_no_pause();
    const flow =
        fluency === null
            ? m.plan_short()
            : m.plan_flow({ percent: fluency, target: PLAN_FLUENCY_TARGET });
    return { accuracy, timing, flow, headline: wrong + missed ? accuracy : pauses ? timing : flow };
}

// Show only the steps this passage actually asks for. The second mark of
// the active hand is filled only once the next hand has unlocked.
export function PlanRunProgress({
    task,
    bars,
    result,
}: {
    task: PlanTask;
    bars: number;
    result?: PassagePerformance;
}) {
    const lastHand = task.passedHand && planHandLabel(task.passedHand, task.hands);
    return (
        <div
            role="status"
            aria-label={m.plan_title()}
            aria-atomic="true"
            className="grid min-w-0 flex-1 items-center gap-x-2 gap-y-1 text-xs tabular-nums sm:grid-cols-[3fr_2fr] sm:text-sm"
        >
            <ol className="flex min-w-0 items-stretch gap-1 sm:gap-2" aria-label={m.hand_label()}>
                {task.hands.map((hand, index) => {
                    if (task.review && index !== task.step) return null;
                    const current = index === task.step;
                    const passed = index < task.step;
                    const count = passed ? 2 : current && task.streak ? 1 : 0;
                    return (
                        <li
                            key={hand}
                            aria-current={current ? "step" : undefined}
                            className={`flex min-w-0 flex-1 flex-wrap items-center justify-center gap-x-1 rounded-md px-1 py-1 sm:gap-x-2 ${
                                current
                                    ? "bg-accent-surface font-semibold text-accent-strong ring-1 ring-accent-line-strong ring-inset"
                                    : passed
                                      ? "bg-success-surface font-medium text-success"
                                      : "bg-sunken text-muted"
                            }`}
                        >
                            {passed && <CheckIcon className="hidden h-3.5 w-3.5 sm:block" />}
                            <span className="text-center [overflow-wrap:anywhere]">
                                {planHandLabel(hand, task.hands)}
                            </span>
                            <span className="whitespace-nowrap">
                                {task.review ? m.plan_review() : `${count}/2`}
                            </span>
                        </li>
                    );
                })}
            </ol>
            <span className="text-center font-medium text-muted">
                {result ? (
                    <>
                        {m.plan_last_pass()}
                        {lastHand && ` · ${lastHand}`} ·{" "}
                        <span>{passageSummary(result).headline}</span>
                    </>
                ) : (
                    passageBars(task, bars)
                )}
            </span>
        </div>
    );
}

export function PlanSection({ task, bars }: { task: PlanTask; bars: number }) {
    return (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm tabular-nums">
            <span
                className={
                    task.review ? "font-medium text-spark-strong" : "font-medium text-accent-strong"
                }
            >
                {task.review
                    ? task.done
                        ? m.plan_done_review()
                        : m.plan_review_due()
                    : task.continuing
                      ? m.plan_keep()
                      : m.plan_new()}
            </span>
            <span>{m.plan_stage({ stage: task.stage })}</span>
            <span className="text-body">{passageBars(task, bars)}</span>
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                {task.hands.map((hand, index) => {
                    if (task.review && index !== task.step) return null;
                    const passed = task.done || index < task.step;
                    const current = !passed && index === task.step;
                    return (
                        <span key={hand} className="inline-flex items-center gap-1">
                            {!task.review && index > 0 && (
                                <span aria-hidden="true" className="text-faint">
                                    →
                                </span>
                            )}
                            <span
                                aria-current={current ? "step" : undefined}
                                className={
                                    passed
                                        ? "font-medium text-success"
                                        : current
                                          ? "rounded-md bg-accent-surface px-2 py-1 font-medium text-accent-strong"
                                          : "text-muted"
                                }
                            >
                                {passed && "✓ "}
                                {planHandLabel(hand, task.hands)}
                            </span>
                        </span>
                    );
                })}
            </span>
        </div>
    );
}

export function PlanDone({ task, bars }: { task: PlanTask; bars: number }) {
    if (task.streak)
        return (
            <p role="status" className="text-sm font-medium text-success">
                {m.plan_streak()}
            </p>
        );
    if (!task.done) {
        return (
            <p className="text-sm text-muted" role="status">
                {task.passedHand ? (
                    <span className="font-medium text-success">
                        {planHandLabel(task.passedHand, task.hands)} · {m.plan_passed()}
                    </span>
                ) : (
                    `${m.plan_tried()} · ${m.plan_repeat()}`
                )}
            </p>
        );
    }
    return (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" role="status">
            <span className="inline-flex items-center gap-1 font-medium text-success">
                <CheckIcon filled />
                {m.plan_done()}
            </span>
            {task.due && (
                <span className="text-muted">{m.plan_next_review({ date: task.due })}</span>
            )}
            {!task.review && task.to < bars && <span>{m.plan_tomorrow({ bar: task.to + 1 })}</span>}
        </p>
    );
}

export function PlanError({ status }: { status: string }) {
    if (status !== "failed" && status !== "changed") return null;
    return (
        <p className="text-sm text-danger" role="alert">
            {status === "changed" ? m.plan_changed() : m.storage_write_failed()}
        </p>
    );
}

// Editing a multi-digit value must not temporarily resize the score to the first
// digit, or throw away the rest of an entry when the score is re-rendered.
export function PlanLength({
    piece,
    task,
    saving,
    onSave,
}: {
    piece: PlanPiece;
    task: PlanTask;
    saving: boolean;
    onSave: (length: number) => void;
}) {
    const initial = String(task.to - task.from + 1);
    const [draft, setDraft] = useState(initial);
    const max = piece.bars - task.from + 1;
    if (max === 1) return null;
    return (
        <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
                event.preventDefault();
                if (!saving && draft !== initial) onSave(Number(draft));
            }}
        >
            <label className="flex items-center gap-2 text-sm text-muted">
                {m.plan_length()}
                <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={max}
                    required
                    value={draft}
                    disabled={saving}
                    onChange={(event) => setDraft(event.target.value)}
                    className={`min-h-11 w-20 tabular-nums ${compactFieldClasses}`}
                />
            </label>
            {draft !== initial && (
                <>
                    <Button type="submit" disabled={saving}>
                        {m.action_save()}
                    </Button>
                    <Button variant="ghost" disabled={saving} onClick={() => setDraft(initial)}>
                        {m.action_cancel()}
                    </Button>
                    {(task.step > 0 || task.streak) && (
                        <span className="basis-full text-sm text-muted">
                            {m.plan_resize_hint()}
                        </span>
                    )}
                </>
            )}
        </form>
    );
}
