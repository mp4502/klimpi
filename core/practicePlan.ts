// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { isDateKey, shiftDay } from "./dateKey";
import { isRecord } from "./guards";
import type { Hand } from "./matcher";
import type { PassagePerformance } from "./passagePerformance";
import { planHands } from "./planHands";
import { playOptionsQuery } from "./playOptions";

export type PlanScore = { id: string; title: string; bars: number; handMap?: string };
type Schedule = { on: string; interval: number };

// Only a mastered passage (or an explicit skip of silent bars) commits an
// endpoint. A hand in progress has no review interval or expiry.
type Section = Schedule & {
    to: number;
    hands?: readonly Hand[];
    previous?: Schedule;
    // An automatic skip is part of the preceding pass, not a separate undo.
    autoSkipped?: true;
};
type Study = {
    hands?: readonly Hand[];
    step: number;
    rated?: { on: string; passed: boolean; streak?: 1 };
};
export type PlanPiece = Readonly<
    PlanScore & {
        version?: 2;
        length: number;
        sections: readonly Section[];
        study?: Study;
        // Only one undo per passage. null restores the untouched first step.
        before?: Study | null;
    }
>;
export type Familiarity = "hard" | "ok" | "easy";
export type PlanChange =
    | "remove"
    | { length: number }
    | { stage: number; rating: "undo" }
    | { stage: number; rating: "skip"; hands: readonly Hand[] }
    | {
          stage: number;
          rating: "auto";
          hand: Hand;
          hands: readonly Hand[];
          handMap?: string;
          result: PassagePerformance;
      };
export type PlanTask = {
    stage: number;
    from: number;
    to: number;
    review: boolean;
    done: boolean;
    tried: boolean;
    continuing: boolean;
    streak: boolean;
    canUndo: boolean;
    hands: readonly Hand[];
    step: number;
    passedHand?: Hand;
    interval: number;
    due: string | null;
};

const MAX_INTERVAL = 180;
export const PLAN_FLUENCY_TARGET = 80;

export function reviewInterval(interval: number, rating: Familiarity): number {
    if (rating === "hard") return 1;
    if (rating === "ok") return 3;
    return Math.min(MAX_INTERVAL, Math.max(7, interval * 3));
}

// A review needs just one run to schedule it. A new hand needs two
// consecutive clean runs, so a single lucky pass cannot change the assignment.
export function assessPassage(result: PassagePerformance): Familiarity | null {
    const { wrong, missed, total, pauses, longestPauseMs, fluency } = result;
    if (
        !positive(total) ||
        !count(wrong) ||
        !count(missed) ||
        missed > total ||
        !count(pauses) ||
        !count(longestPauseMs) ||
        (pauses === 0) !== (longestPauseMs === 0) ||
        (fluency !== null && (!count(fluency) || fluency > 100))
    )
        return null;
    const errors = wrong + missed;
    if (
        errors / total >= 0.2 ||
        pauses >= 2 ||
        longestPauseMs >= 3000 ||
        (fluency !== null && fluency < 60)
    )
        return "hard";
    if (errors || pauses || (fluency !== null && fluency < PLAN_FLUENCY_TARGET)) return "ok";
    return "easy";
}

function positive(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function count(value: unknown): value is number {
    return value === 0 || positive(value);
}

function validHands(value: unknown): value is readonly Hand[] {
    return (
        Array.isArray(value) &&
        (value.length === 0 ||
            (value.length === 1 && ["right", "left", "both"].includes(value[0])) ||
            (value.length === 3 &&
                value[0] === "right" &&
                value[1] === "left" &&
                value[2] === "both"))
    );
}

function validScore(value: unknown): value is PlanScore & Record<string, unknown> {
    return (
        isRecord(value) &&
        typeof value.id === "string" &&
        value.id.length > 0 &&
        typeof value.title === "string" &&
        positive(value.bars) &&
        (value.handMap === undefined ||
            (typeof value.handMap === "string" &&
                value.handMap.length === value.bars &&
                /^[brls-]+$/.test(value.handMap)))
    );
}

function validSchedule(value: unknown): value is Schedule & Record<string, unknown> {
    return (
        isRecord(value) &&
        typeof value.on === "string" &&
        isDateKey(value.on) &&
        positive(value.interval) &&
        value.interval <= MAX_INTERVAL
    );
}

function validPiece(value: unknown): value is PlanPiece {
    if (
        !isRecord(value) ||
        !validScore(value) ||
        (value.version !== undefined && value.version !== 2) ||
        !positive(value.length) ||
        value.length > value.bars ||
        !Array.isArray(value.sections)
    )
        return false;
    let end = 0;
    for (const section of value.sections) {
        if (
            !isRecord(section) ||
            !positive(section.to) ||
            section.to <= end ||
            section.to > value.bars ||
            typeof section.on !== "string" ||
            (section.hands !== undefined && !validHands(section.hands)) ||
            (section.autoSkipped !== undefined &&
                (section.autoSkipped !== true || !end || section.hands?.length !== 0)) ||
            !(section.hands?.length === 0
                ? section.interval === 0 && isDateKey(section.on) && section.previous === undefined
                : validSchedule(section))
        )
            return false;
        const previous = section.previous;
        if (previous !== undefined && (!validSchedule(previous) || previous.on >= section.on))
            return false;
        end = section.to;
    }
    return (
        (value.study === undefined ||
            (end < value.bars && validStudy(value.study, value.handMap))) &&
        (value.before === undefined ||
            value.before === null ||
            validStudy(value.before, value.handMap))
    );
}

function validStudy(study: unknown, handMap?: string): study is Study {
    if (
        !isRecord(study) ||
        !count(study.step) ||
        (study.hands === undefined
            ? study.step !== 0 || !!handMap
            : !validHands(study.hands) || study.step >= study.hands.length)
    )
        return false;
    const rated = study.rated;
    return (
        rated === undefined ||
        (isRecord(rated) &&
            typeof rated.on === "string" &&
            isDateKey(rated.on) &&
            typeof rated.passed === "boolean" &&
            (!rated.passed || study.step > 0) &&
            (rated.streak === undefined || (rated.streak === 1 && !rated.passed)))
    );
}

export function readPlan(value: unknown): PlanPiece[] {
    const seen = new Set<string>();
    if (!Array.isArray(value)) return [];
    const pieces: PlanPiece[] = [];
    for (const piece of value) {
        if (!validPiece(piece) || seen.has(piece.id)) continue;
        seen.add(piece.id);
        // Early plans committed even an initial "hard" or "ok" as a
        // completed passage. Reopen only that last unmastered passage,
        // retaining earlier boundaries and all subsequent review history.
        const last = piece.sections.at(-1);
        if (
            !piece.version &&
            !piece.handMap &&
            !piece.study &&
            last &&
            !last.hands &&
            !last.previous &&
            (last.interval === 1 || last.interval === 3)
        ) {
            pieces.push({
                ...piece,
                version: 2,
                sections: piece.sections.slice(0, -1),
                length: last.to - (piece.sections.at(-2)?.to ?? 0),
                study: { step: 0, rated: { on: last.on, passed: false } },
            });
        } else pieces.push(piece.version ? piece : { ...piece, version: 2 });
    }
    return pieces;
}

export function addToPlan(
    pieces: readonly PlanPiece[],
    scores: readonly PlanScore[],
): PlanPiece[] | null {
    const seen = new Set(pieces.map((piece) => piece.id));
    const next = [...pieces];
    for (const score of scores) {
        if (!validScore(score)) return null;
        const { id, title, bars, handMap } = score;
        if (seen.has(id)) continue;
        seen.add(id);
        next.push({
            version: 2,
            id,
            title,
            bars,
            handMap,
            length: Math.min(4, bars),
            sections: [],
        });
    }
    return next;
}

// The player only needs the first unfinished passage, regardless of how
// many earlier passages are due for review or were completed today.
export function nextPassage(piece: PlanPiece, today: string): PlanTask | undefined {
    const end = piece.sections.at(-1)?.to ?? 0;
    if (end >= piece.bars) return;
    const { study } = piece;
    const from = end + 1;
    const to = end + Math.min(piece.length, piece.bars - end);
    const tried = study?.rated?.on === today;
    return {
        stage: piece.sections.length + 1,
        from,
        to,
        review: false,
        done: false,
        tried,
        continuing: !!study,
        streak: study?.rated?.streak === 1,
        canUndo: tried && piece.before !== undefined,
        hands: study?.hands ?? planHands(piece.handMap, from, to),
        step: study?.step ?? 0,
        passedHand: tried && study?.rated?.passed ? study.hands?.[study.step - 1] : undefined,
        interval: 0,
        due: null,
    };
}

// Always offer the first unfinished passage. Keep today's most recent
// completion available for its report and undo until the next pass is saved.
// Reviews still have one independent slot per day.
export function dayPlan(piece: PlanPiece, today: string) {
    let review: PlanTask | undefined;
    let completed: PlanTask | undefined;
    let nextReview: string | null = null;
    let end = 0;
    for (const [index, section] of piece.sections.entries()) {
        const { on, interval, to } = section;
        const due = interval ? shiftDay(on, interval) : null;
        const done = on === today;
        const isReview = !done || !!section.previous;
        if (done || (due && due <= today && !review?.done && (!review?.due || due < review.due))) {
            const hands = section.hands ?? planHands(piece.handMap, end + 1, to);
            const task = {
                stage: index + 1,
                from: end + 1,
                to,
                interval,
                due,
                done,
                tried: done,
                review: isReview,
                hands,
                step: Math.max(0, hands.length - 1),
                continuing: false,
                streak: false,
                canUndo: done && (isReview || (!piece.study && piece.before !== undefined)),
            };
            if (isReview) review = task;
            // Silent stretches immediately after a pass belong to that
            // completion. Its report and undo still refer to the played bars.
            else if (!section.autoSkipped) completed = task;
        }
        if (due && (!nextReview || due < nextReview)) nextReview = due;
        end = to;
    }
    const tasks = [review, nextPassage(piece, today), !piece.study && completed].filter(
        (task): task is PlanTask => !!task,
    );
    return { tasks, nextReview, end };
}

// The rendered passage is authoritative for old plans with no hand map.
// If a score changed, evidence for a different hand sequence cannot carry over.
export function taskForHands(
    piece: PlanPiece,
    task: PlanTask,
    hands: readonly Hand[],
): PlanTask | null {
    if (task.hands.length === hands.length && hands.every((hand, i) => task.hands[i] === hand))
        return task;
    if (
        piece.handMap ||
        (task.continuing && piece.study?.hands) ||
        piece.sections[task.stage - 1]?.hands
    )
        return null;
    if (task.review || task.done) return { ...task, hands, step: Math.max(0, hands.length - 1) };
    return { ...task, hands, step: 0 };
}

// Resolve the player and the visible progress from the same stored assignment.
export function passageTask(
    piece: PlanPiece,
    today: string,
    range: { from: number; to: number },
    hands: readonly Hand[],
) {
    const offered = dayPlan(piece, today).tasks.find(
        (task) => task.from === range.from && task.to === range.to,
    );
    return offered && taskForHands(piece, offered, hands);
}

export function samePlanPiece(current: PlanPiece, expected: PlanPiece) {
    return current === expected || JSON.stringify(current) === JSON.stringify(expected);
}

export function planHref(id: string, { from, to, hands, step, review, done }: PlanTask): string {
    const hand = hands[step];
    const query = playOptionsQuery({ loop: { from, to } });
    // Let the player choose the first playable hand when opening an old plan.
    const select = hand && (hand !== "both" || step || review || done) ? `&hands=${hand}` : "";
    return `/play/${encodeURIComponent(id)}${query}&plan=1${select}`;
}

function applyRating(
    piece: PlanPiece,
    offered: PlanTask,
    today: string,
    change: Exclude<PlanChange, "remove" | { length: number }>,
): PlanPiece | null {
    const { rating } = change;
    const sections = [...piece.sections];
    const slot = offered.stage - 1;
    const prior = sections[slot];
    if (rating === "undo") {
        if (!offered.canUndo) return null;
        if (prior?.previous) {
            const { previous, ...section } = prior;
            sections[slot] = { ...section, ...previous };
            return { ...piece, sections };
        }
        // Undo the last pass and its silent tail together. Never remove a
        // later playable passage, even if the system date moved backwards.
        if (prior) {
            if (sections.slice(slot + 1).some((s) => s.on !== today || !s.autoSkipped)) return null;
            sections.splice(slot);
        }
        return { ...piece, sections, study: piece.before ?? undefined, before: undefined };
    }
    if (offered.done || !validHands(change.hands)) return null;
    const hands = change.hands;
    const task = taskForHands(piece, offered, hands);
    if (!task) return null;
    const before = piece.study ?? null;
    if (rating === "skip") {
        if (task.review || hands.length) return null;
        sections.push({ to: task.to, hands: [], on: today, interval: 0 });
        return { ...piece, sections, study: undefined, before };
    }
    const assessment = assessPassage(change.result);
    if (!assessment || change.hand !== hands[task.step]) return null;
    if (!task.review) {
        const clean = assessment === "easy";
        const passed = clean && task.streak;
        const step = task.step + (passed ? 1 : 0);
        if (step < hands.length) {
            const rated = {
                on: today,
                passed,
                streak: clean && !passed ? (1 as const) : undefined,
            };
            return { ...piece, study: { hands, step, rated }, before };
        }
    }
    sections[slot] = {
        to: task.to,
        on: today,
        hands,
        interval: reviewInterval(task.interval, assessment),
        ...(prior ? { previous: { on: prior.on, interval: prior.interval } } : {}),
    };
    if (task.review) return { ...piece, sections };

    // Older plans have no hand map. Use the actual score when graduating
    // from the first passage, including to decide which bars are silent.
    const handMap = change.handMap ?? piece.handMap;
    if (handMap !== undefined) {
        if (
            handMap.length !== piece.bars ||
            !/^[brls-]+$/.test(handMap) ||
            (piece.handMap !== undefined && piece.handMap !== handMap)
        )
            return null;
        // Commit the whole transition under the same lock. Rests and tied
        // continuations need neither a keystroke nor a review date.
        for (let end = task.to; end < piece.bars; ) {
            const to = Math.min(end + piece.length, piece.bars);
            if (planHands(handMap, end + 1, to).length) break;
            sections.push({ to, hands: [], on: today, interval: 0, autoSkipped: true });
            end = to;
        }
    }
    return { ...piece, handMap, sections, study: undefined, before };
}

// Match the piece on screen, preserving other tabs' work on other pieces.
// Only the currently offered section can be rated, resized or undone.
export function changePlan(
    pieces: readonly PlanPiece[],
    expected: PlanPiece,
    today: string,
    change: PlanChange,
): PlanPiece[] | null {
    const index = pieces.findIndex((piece) => piece.id === expected.id);
    const current = pieces[index];
    if (!current || !samePlanPiece(current, expected)) return null;
    const next = [...pieces];
    if (change === "remove") {
        next.splice(index, 1);
        return next;
    }
    const { tasks, end } = dayPlan(current, today);
    if ("length" in change) {
        const fresh = tasks.find((task) => !task.review && !task.done);
        if (!fresh || !positive(change.length) || change.length > current.bars - end) return null;
        next[index] =
            fresh.to === end + change.length
                ? current
                : { ...current, length: change.length, study: undefined, before: undefined };
    } else {
        const task = tasks.find((task) => task.stage === change.stage);
        const updated = task && applyRating(current, task, today, change);
        if (!updated) return null;
        next[index] = updated;
    }
    return next;
}
