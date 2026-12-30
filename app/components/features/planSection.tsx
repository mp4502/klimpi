// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from "react";
import type { Hand } from "../../../core/matcher";
import type { PlanPiece, PlanTask } from "../../../core/practicePlan";
import { m } from "../../paraglide/messages.js";
import { Button } from "../ui/button";
import { compactFieldClasses } from "../ui/classes";
import { CheckIcon } from "../ui/icons";

export function planHandLabel(hand: Hand, hands: readonly Hand[]) {
    if (hand === "right") return m.hand_right();
    if (hand === "left") return m.hand_left();
    return hands.length === 1 ? m.drill_hands_one() : m.hand_both();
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
            <span className="text-body">
                {task.from === task.to
                    ? m.plan_bar({ bar: task.from, total: bars })
                    : m.fingering_bars({ from: task.from, to: task.to, total: bars })}
            </span>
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
