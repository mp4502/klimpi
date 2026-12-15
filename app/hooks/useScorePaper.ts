// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useSyncExternalStore } from "react";
import { useServices } from "../contexts/services";
import { DEFAULT_SCORE_PAPER } from "../stores/scorePaperStore";

export function useScorePaper() {
    const store = useServices().scorePaper;
    const paper = useSyncExternalStore(store.subscribe, store.load, () => DEFAULT_SCORE_PAPER);
    return [paper, store.save] as const;
}
