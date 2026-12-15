// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { KeyValueStore } from "../ports/keyValueStore";
import { createJsonStore, type JsonStore, parseJson } from "./jsonStore";

export const SCORE_PAPERS = ["light", "soft", "dark"] as const;
export type ScorePaper = (typeof SCORE_PAPERS)[number];
export const DEFAULT_SCORE_PAPER: ScorePaper = "soft";
export type ScorePaperStore = JsonStore<ScorePaper>;

export function createScorePaperStore(kv: KeyValueStore): ScorePaperStore {
    return createJsonStore(kv, "klimpi:score-paper", (raw) =>
        parseJson(
            raw,
            DEFAULT_SCORE_PAPER,
            (value) => SCORE_PAPERS.find((paper) => paper === value) ?? DEFAULT_SCORE_PAPER,
        ),
    );
}
