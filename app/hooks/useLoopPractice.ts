// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useMemo, useRef } from "react";
import type { ClearedNote } from "../../core/runCapture";
import type { AppServices } from "../contexts/services";

// A section drill never completes, so it cannot use whole-piece grading to log
// practice. Commit each lap and the unfinished tail on stop, without awarding a
// grade, daily completion, mastery or a whole-piece ghost.
export function useLoopPractice(
    services: Pick<AppServices, "history" | "practiceLog">,
    reportSaved: (saved: boolean) => void,
) {
    const session = useRef<{
        pieceId?: string;
        first: number | null;
        last: number | null;
        notes: number;
        saved: boolean;
    } | null>(null);
    const latest = useRef({ services, reportSaved });
    latest.current = { services, reportSaved };

    const api = useMemo(() => {
        const flush = () => {
            const run = session.current;
            if (!run || run.last === null || run.first === null) {
                return;
            }
            const notes = run.notes;
            const activeMs = Math.max(0, run.last - run.first);
            // Consume before notifying store subscribers; a repeated stop/cleanup
            // cannot record the same lap twice. Failures are reported, never claimed
            // as saved. Both stores get their attempt even if one refuses.
            run.notes = 0;
            run.first = run.last;
            if (notes === 0 && activeMs === 0) {
                return;
            }
            const { services: stores, reportSaved: report } = latest.current;
            const at = Date.now();
            const historySaved = stores.history.record(notes, new Date(at));
            const logSaved = stores.practiceLog.record({
                at,
                activeMs,
                notes,
                pieceId: run.pieceId,
            });
            run.saved = run.saved && historySaved && logSaved;
            report(run.saved);
        };
        const stop = () => {
            flush();
            session.current = null;
        };
        return {
            begin: ({ looped, pieceId }: { looped: boolean; pieceId?: string }) => {
                stop();
                if (looped) {
                    session.current = { pieceId, first: null, last: null, notes: 0, saved: true };
                }
            },
            cleared: (info: Pick<ClearedNote, "timestamp" | "skipped">) => {
                const run = session.current;
                if (!run) {
                    return;
                }
                run.first ??= info.timestamp;
                run.last = info.timestamp;
                if (!info.skipped) {
                    run.notes += 1;
                }
            },
            lap: flush,
            stop,
        };
    }, []);

    useEffect(() => () => api.stop(), [api]);
    return api;
}
