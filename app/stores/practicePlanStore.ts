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
type EditResult = "saved" | "changed" | "failed";
type Lock = (key: string, edit: () => EditResult) => Promise<EditResult>;
export type PracticePlanStore = ReturnType<typeof createPracticePlanStore>;

export function createPracticePlanStore(kv: KeyValueStore, lock: Lock) {
    const plan = createJsonStore<readonly PlanPiece[]>(kv, KEY, (raw) =>
        parseJson(raw, [], readPlan),
    );
    const edit = async (
        apply: (current: readonly PlanPiece[]) => PlanPiece[] | null,
    ): Promise<EditResult> => {
        try {
            return await lock(KEY, () => {
                const next = apply(plan.load());
                if (!next) return "changed";
                return plan.save(next) ? "saved" : "failed";
            });
        } catch {
            return "failed";
        }
    };
    return {
        load: plan.load,
        subscribe: plan.subscribe,
        async add(scores: readonly PlanScore[]) {
            return (await edit((pieces) => addToPlan(pieces, scores))) === "saved";
        },
        change(piece: PlanPiece, day: string, change: PlanChange) {
            return edit((pieces) =>
                day === todayKey(new Date()) ? changePlan(pieces, piece, day, change) : null,
            );
        },
    };
}
