// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { type ReactNode, useRef, useEffect } from "react";
import { useNavigate } from "react-router";
import type { Hand } from "../../../core/matcher";
import { planHands } from "../../../core/planHands";
import {
    dayPlan,
    PLAN_FLUENCY_TARGET,
    taskForHands,
    type PlanPiece,
    type PlanTask,
    planHref,
} from "../../../core/practicePlan";
import type { LoopSelection } from "../../hooks/useLoopSelection";
import type { PlanFeedback } from "../../hooks/usePlanPerformance";
import { getLocale } from "../../paraglide/runtime.js";
import { usePlanChange, usePracticePlan } from "../../hooks/usePracticePlan";
import { m } from "../../paraglide/messages.js";
import { Button, buttonClasses } from "../ui/button";
import { linkClasses } from "../ui/classes";
import { localizedHref } from "../ui/href";
import { LocalizedLink as Link } from "../ui/localizedLink";
import { PlanDone, PlanError, planHandLabel, PlanLength, PlanSection } from "./planSection";

function PerformanceReport({ feedback }: { feedback: NonNullable<PlanFeedback> }) {
    const { result, status, retry } = feedback;
    const { wrong, missed, pauses, longestPauseMs, fluency } = result;
    const advice =
        wrong + missed > 0
            ? m.plan_advice_notes()
            : pauses > 0
              ? m.plan_advice_pause()
              : fluency !== null && fluency < PLAN_FLUENCY_TARGET
                ? m.plan_advice_flow()
                : null;
    return (
        <div className="space-y-1 rounded-md bg-sunken p-3 text-sm" role="status">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                <span className="font-medium">{m.plan_auto_title()}</span>
                <span>{m.plan_accuracy({ wrong, missed })}</span>
                {(pauses > 0 || fluency !== null) && (
                    <span>
                        {pauses
                            ? m.plan_pauses({
                                  count: pauses,
                                  seconds: (longestPauseMs / 1000).toLocaleString(getLocale(), {
                                      maximumFractionDigits: 1,
                                  }),
                              })
                            : m.plan_no_pause()}
                    </span>
                )}
                <span>
                    {fluency === null
                        ? m.plan_short()
                        : m.plan_flow({ percent: fluency, target: PLAN_FLUENCY_TARGET })}
                </span>
            </div>
            {advice && <p className="font-medium text-accent-strong">{advice}</p>}
            <PlanError status={status} />
            {status === "failed" && <Button onClick={retry}>{m.play_retry()}</Button>}
        </div>
    );
}

function Passage({
    piece,
    task,
    today,
    next,
    activeHand,
    feedback,
    clearFeedback,
    openSection,
}: {
    piece: PlanPiece;
    task: PlanTask;
    today: string;
    next?: string;
    activeHand: Hand;
    feedback: PlanFeedback;
    clearFeedback: () => void;
    openSection: (task: PlanTask) => void;
}) {
    const { change, status } = usePlanChange(piece, today);
    const recording = feedback?.status === "saving";
    const showProgress = !recording && feedback?.status !== "failed";
    const saving = status === "saving" || recording;
    const { stage, hands, step } = task;
    const target = hands[step];
    const current = activeHand === target;
    const resize = async (length: number) => {
        if (await change({ length })) {
            const to = task.from + length - 1;
            openSection({ ...task, to, step: 0, hands: planHands(piece.handMap, task.from, to) });
        }
    };
    const undo = async () => {
        if (await change({ stage, rating: "undo" })) clearFeedback();
    };
    return (
        <>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <PlanSection task={task} bars={piece.bars} />
                {!task.done && !task.review && (
                    <PlanLength piece={piece} task={task} saving={saving} onSave={resize} />
                )}
            </div>
            {feedback && !recording && <PerformanceReport feedback={feedback} />}
            {showProgress && (task.tried || task.streak) && (
                <PlanDone task={task} bars={piece.bars} />
            )}
            {!task.done && !task.review && current && !task.streak && !feedback && (
                <p className="text-sm text-muted">{m.plan_clear_hint()}</p>
            )}
            {showProgress && (task.tried || !current) && (
                <div className="flex flex-wrap items-center gap-2">
                    {!task.done && !current && target && (
                        <Link to={planHref(piece.id, task)} className={buttonClasses("primary")}>
                            {m.plan_hand_next({ hand: planHandLabel(target, hands) })}
                        </Link>
                    )}
                    {!task.done && !task.review && hands.length === 0 && (
                        <Button
                            disabled={saving}
                            onClick={() => void change({ stage, rating: "skip", hands })}
                        >
                            {m.plan_skip_rest()}
                        </Button>
                    )}
                    {next && (
                        <Link
                            to={next}
                            className={buttonClasses(task.done ? "primary" : "secondary")}
                        >
                            {m.plan_next()}
                        </Link>
                    )}
                    {task.canUndo && (
                        <Button variant="ghost" disabled={saving} onClick={() => void undo()}>
                            {m.plan_undo()}
                        </Button>
                    )}
                </div>
            )}
            <PlanError status={status} />
        </>
    );
}

export function PlanPracticeBar({
    children,
    id,
    measureCount,
    loop,
    activeHand,
    hands,
    feedback,
    clearFeedback,
}: {
    children?: ReactNode;
    id: string;
    measureCount: number;
    loop: Pick<LoopSelection, "on" | "from" | "to">;
    activeHand: Hand;
    hands: readonly Hand[];
    feedback: PlanFeedback;
    clearFeedback: () => void;
}) {
    const { pieces, today } = usePracticePlan();
    const navigate = useNavigate();
    // A successful resize invalidates the old Passage before the write promise
    // resolves. The bar itself survives until the player leaves this session.
    const mounted = useRef(false);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);
    const openSection = (resized: PlanTask) => {
        if (mounted.current) {
            navigate(localizedHref(planHref(id, resized)), {
                replace: true,
                preventScrollReset: true,
            });
        }
    };
    const piece = pieces.find((item) => item.id === id);
    const offered =
        piece && piece.bars === measureCount && loop.on
            ? dayPlan(piece, today).tasks.find(
                  (item) => item.from === loop.from && item.to === loop.to,
              )
            : undefined;
    const task = piece && offered && taskForHands(piece, offered, hands);
    // Keep the old hand's controls out of reach until the next link has
    // mounted a fresh matcher. This also covers back navigation and undo.
    const target = task?.hands[task.step];
    let next: string | undefined;
    if (task?.tried) {
        for (const other of pieces) {
            if (other.id === id) continue;
            const { tasks } = dayPlan(other, today);
            if (tasks[0] && !tasks.some((item) => item.tried)) {
                next = planHref(other.id, tasks[0]);
                break;
            }
        }
    }
    return (
        <>
            {feedback?.status !== "saving" &&
                task !== null &&
                (!target || target === activeHand || task?.done) &&
                children}
            <section
                className="space-y-2 rounded-lg border border-line bg-surface p-3"
                aria-label={m.plan_title()}
            >
                <Link
                    to="/#practice-plan"
                    className={`inline-flex items-center text-sm ${linkClasses}`}
                >
                    ← {m.plan_title()}
                </Link>
                {piece && task ? (
                    <Passage
                        piece={piece}
                        task={task}
                        today={today}
                        next={next}
                        feedback={feedback}
                        clearFeedback={clearFeedback}
                        activeHand={activeHand}
                        openSection={openSection}
                    />
                ) : (
                    <p className="text-sm text-muted">{m.plan_changed()}</p>
                )}
            </section>
        </>
    );
}
