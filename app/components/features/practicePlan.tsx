// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { dayPlan, type PlanPiece, planHref } from "../../../core/practicePlan";
import type { KnownPieces } from "../../hooks/useKnownPieces";
import { usePlanChange, usePracticePlan } from "../../hooks/usePracticePlan";
import { m } from "../../paraglide/messages.js";
import { Button, buttonClasses } from "../ui/button";
import { ConfirmButton } from "../ui/confirmButton";
import { CloseIcon, PlusIcon } from "../ui/icons";
import { BakedIncipit } from "../ui/incipit";
import { LocalizedLink as Link } from "../ui/localizedLink";
import { SettingsSection } from "../ui/settingsSection";
import { PlanDone, PlanError, PlanLength, PlanSection } from "./planSection";

function PieceRow({
    piece,
    today,
    plan,
    known,
}: {
    piece: PlanPiece;
    today: string;
    plan: ReturnType<typeof dayPlan>;
    known: KnownPieces;
}) {
    const { status, change } = usePlanChange(piece, today);
    const { end, tasks, nextReview } = plan;
    const saving = status === "saving";
    const missing = known.isMissing(piece.id);
    const title = piece.title || piece.id;
    const newEnd = tasks.find((task) => !task.review)?.to ?? end;
    return (
        <li className="space-y-2 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span aria-hidden="true" className="hidden sm:block">
                        <BakedIncipit
                            mark={known.incipitOf(piece.id)}
                            label={title}
                            className="text-faint"
                        />
                    </span>
                    <div className="min-w-0 flex-1 space-y-2">
                        <h3 className="break-words font-display text-lg font-medium leading-tight">
                            {title}
                        </h3>
                        <div
                            aria-hidden="true"
                            className="flex h-1.5 overflow-hidden rounded-full bg-sunken"
                        >
                            <span
                                className="bg-success-solid"
                                style={{ width: `${(100 * end) / piece.bars}%` }}
                            />
                            <span
                                className="bg-accent-solid"
                                style={{ width: `${(100 * (newEnd - end)) / piece.bars}%` }}
                            />
                        </div>
                    </div>
                </div>
                <ConfirmButton
                    variant="ghost"
                    disabled={saving}
                    label={m.plan_remove({ title })}
                    confirmLabel={m.action_remove_confirm()}
                    onConfirm={() => void change("remove")}
                >
                    <CloseIcon className="h-5 w-5" />
                </ConfirmButton>
            </div>
            {missing ? (
                <p className="text-sm text-muted">{m.play_not_found()}</p>
            ) : (
                <>
                    {end === piece.bars && (
                        <p className="text-sm font-medium text-success">
                            {m.plan_finished()}
                            {tasks.length === 0 &&
                                nextReview &&
                                ` · ${m.plan_next_review({ date: nextReview })}`}
                        </p>
                    )}
                    {tasks.map((task) => {
                        const label =
                            task.done || task.review
                                ? m.plan_review()
                                : task.continuing
                                  ? m.plan_revisit()
                                  : m.action_practice();
                        return (
                            <div
                                key={task.stage}
                                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2"
                            >
                                <div className="space-y-1">
                                    <PlanSection task={task} bars={piece.bars} />
                                    {(task.tried || task.streak) && (
                                        <PlanDone task={task} bars={piece.bars} />
                                    )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    {!task.done && !task.review && (
                                        <PlanLength
                                            key={task.to}
                                            task={task}
                                            piece={piece}
                                            saving={saving}
                                            onSave={(length) => void change({ length })}
                                        />
                                    )}
                                    {task.canUndo && (
                                        <Button
                                            variant="ghost"
                                            disabled={saving}
                                            onClick={() =>
                                                void change({ stage: task.stage, rating: "undo" })
                                            }
                                        >
                                            {m.plan_undo()}
                                        </Button>
                                    )}
                                    <Link
                                        to={planHref(piece.id, task)}
                                        aria-label={`${label} · ${title} · ${m.plan_stage({ stage: task.stage })}`}
                                        className={buttonClasses(
                                            task.done ? "secondary" : "primary",
                                        )}
                                    >
                                        {label}
                                    </Link>
                                </div>
                            </div>
                        );
                    })}
                </>
            )}
            <PlanError status={status} />
        </li>
    );
}

export function PracticePlan({ known }: { known: KnownPieces }) {
    const { pieces, today } = usePracticePlan();
    const rows = pieces.map((piece) => ({ piece, plan: dayPlan(piece, today) }));
    const active = rows.filter(
        ({ piece, plan }) => plan.tasks.length && !known.isMissing(piece.id),
    );
    const done = active.filter(({ plan }) => plan.tasks.some((task) => task.tried)).length;
    return (
        <SettingsSection title={m.plan_title()} anchor="practice-plan" hint={m.plan_intro()}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                {active.length > 0 && (
                    <p className="text-sm font-medium tabular-nums">
                        {m.plan_progress({ done, total: active.length })}
                    </p>
                )}
                <Link to="/music?plan=1" className={buttonClasses("secondary")}>
                    <PlusIcon className="h-4 w-4" />
                    {m.plan_choose()}
                </Link>
            </div>
            {rows.length > 0 && (
                <ul className="divide-y divide-line-faint">
                    {rows.map(({ piece, plan }) => (
                        <PieceRow
                            key={piece.id}
                            piece={piece}
                            today={today}
                            plan={plan}
                            known={known}
                        />
                    ))}
                </ul>
            )}
        </SettingsSection>
    );
}
