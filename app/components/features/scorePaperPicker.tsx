// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useScorePaper } from "../../hooks/useScorePaper";
import { m } from "../../paraglide/messages.js";
import { SCORE_PAPERS, type ScorePaper } from "../../stores/scorePaperStore";
import { compactFieldClasses } from "../ui/classes";

export function ScorePaperPicker() {
    const [paper, setPaper] = useScorePaper();
    const labels = {
        light: m.theme_light(),
        soft: m.score_paper_soft(),
        dark: m.theme_dark(),
    };
    return (
        <label className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-sm text-body">
            {m.score_paper_label()}
            <select
                className={`min-h-11 max-w-full ${compactFieldClasses}`}
                value={paper}
                onChange={(event) => setPaper(event.currentTarget.value as ScorePaper)}
            >
                {SCORE_PAPERS.map((option) => (
                    <option key={option} value={option}>
                        {labels[option]}
                    </option>
                ))}
            </select>
        </label>
    );
}
