// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useState, useSyncExternalStore } from "react";
import { todayKey } from "../../core/daily";
import type { PlanChange, PlanPiece } from "../../core/practicePlan";
import { usePracticePlanStore, useScheduler } from "../contexts/services";

const EMPTY: readonly PlanPiece[] = [];

export function usePracticePlan() {
    const store = usePracticePlanStore();
    const pieces = useSyncExternalStore(store.subscribe, store.load, () => EMPTY);
    const scheduler = useScheduler();
    const [today, setToday] = useState(() => todayKey(new Date()));
    useEffect(() => {
        let handle: number;
        function refresh() {
            const now = new Date();
            setToday(todayKey(now));
            const midnight = new Date(now);
            midnight.setHours(24, 0, 0, 0);
            handle = scheduler.after(midnight.getTime() - now.getTime(), refresh);
        }
        function resume() {
            scheduler.cancel(handle);
            refresh();
        }
        refresh();
        document.addEventListener("visibilitychange", resume);
        return () => {
            scheduler.cancel(handle);
            document.removeEventListener("visibilitychange", resume);
        };
    }, [scheduler]);
    return { pieces, store, today };
}

export function usePlanChange(piece: PlanPiece, today: string) {
    const store = usePracticePlanStore();
    const [status, setStatus] = useState<"saving" | "saved" | "failed" | "changed">("saved");
    async function change(action: PlanChange) {
        setStatus("saving");
        const result = await store.change(piece, today, action);
        setStatus(result);
        return result === "saved";
    }
    return { change, status };
}
