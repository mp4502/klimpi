// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
    heatAfterPass,
    normalizeHeat,
    type PracticeBars,
    type PracticeHeat,
} from "../../core/practiceHeat";
import type { KeyValueStore } from "../ports/keyValueStore";
import { createKeyedJsonStore } from "./jsonStore";

const PREFIX = "klimpi:heat:";
type Lock = (key: string, edit: () => boolean) => Promise<boolean>;
export type PracticeHeatStore = ReturnType<typeof createPracticeHeatStore>;

export function createPracticeHeatStore(kv: KeyValueStore, lock: Lock) {
    const store = createKeyedJsonStore<PracticeHeat>(kv, PREFIX, normalizeHeat);
    return {
        load: store.load,
        subscribe: store.subscribe,
        async record(id: string, bars: PracticeBars): Promise<boolean> {
            if (!bars.size) return true;
            try {
                return await lock(PREFIX + id, () => {
                    const previous = store.load(id);
                    const next = heatAfterPass(previous ?? {}, bars);
                    if (previous === null && !Object.keys(next).length) return true;
                    return store.save(id, next);
                });
            } catch {
                return false;
            }
        },
    };
}
