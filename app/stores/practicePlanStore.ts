// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { todayKey } from "../../core/daily";
import {
    addToPlan,
    changePlan,
    type PlanChange,
    type PlanPiece,
    type PlanScore,
    readPlan,
} from "../../core/practicePlan";
import type { KeyValueStore } from "../ports/keyValueStore";
import { createJsonStore, parseJson } from "./jsonStore";

const KEY = "klimpi:practice-plan";
type EditResult =
    | { status: "saved"; pieces: readonly PlanPiece[] }
    | { status: "changed" | "failed" };
type Lock = <T>(key: string, edit: () => T) => Promise<T>;
export type PracticePlanStore = ReturnType<typeof createPracticePlanStore>;

export function createPracticePlanStore(kv: KeyValueStore, lock: Lock) {
    const plan = createJsonStore<readonly PlanPiece[]>(kv, KEY, (raw) =>
        parseJson(raw, [], readPlan),
    );
    const edit = async (
        apply: (current: readonly PlanPiece[]) => PlanPiece[] | null,
    ): Promise<EditResult> => {
        try {
            return await lock<EditResult>(KEY, () => {
                const next = apply(plan.load());
                if (!next) return { status: "changed" };
                return plan.save(next) ? { status: "saved", pieces: next } : { status: "failed" };
            });
        } catch {
            return { status: "failed" };
        }
    };
    // A continuing player needs the exact plan committed by this pass. A second
    // tab may already have edited the same piece by the time the lock resolves.
    const commit = (piece: PlanPiece, day: string, change: PlanChange) =>
        edit((pieces) =>
            day === todayKey(new Date()) ? changePlan(pieces, piece, day, change) : null,
        );
    return {
        load: plan.load,
        subscribe: plan.subscribe,
        async add(scores: readonly PlanScore[]) {
            return (await edit((pieces) => addToPlan(pieces, scores))).status === "saved";
        },
        commit,
        async change(piece: PlanPiece, day: string, change: PlanChange) {
            return (await commit(piece, day, change)).status;
        },
    };
}
