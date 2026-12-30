// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef, useState } from "react";
import type { MusicItem } from "../../../core/music";
import { readPlanScore } from "../../../core/planHands";
import type { PlanScore } from "../../../core/practicePlan";
import { type AppServices, useServices } from "../../contexts/services";
import { usePracticePlan } from "../../hooks/usePracticePlan";
import { loadCatalog } from "../../lib/catalog";
import { resolveRemoteScore } from "../../lib/resolvePiece";
import { m } from "../../paraglide/messages.js";
import { Button } from "../ui/button";
import { CloseIcon } from "../ui/icons";
import { BakedIncipit } from "../ui/incipit";
import { GradeChip } from "./scoreGrade";

// Resolve only the chosen ids, in playing order, against one local catalogue
// snapshot. Some song manifests count extra measures, so the actual score is
// what decides where a plan ends, including for studies and imported music.
async function readSelection(ids: string[], { store, exercises, songs, xml }: AppServices) {
    const local = new Map(loadCatalog(store).map((score) => [score.id, score]));
    const scores = await Promise.allSettled(
        ids.map(async (id): Promise<PlanScore | null> => {
            const score = local.get(id) ?? (await resolveRemoteScore(id, exercises, songs));
            if (!score || score === "unavailable" || score.id !== id) return null;
            const { bars, handMap } = readPlanScore(xml, score.xml);
            return bars > 0 ? { id, title: score.title, bars, handMap } : null;
        }),
    );
    const found: PlanScore[] = [];
    const failed: string[] = [];
    ids.forEach((id, index) => {
        const result = scores[index];
        if (result?.status === "fulfilled" && result.value) found.push(result.value);
        else failed.push(id);
    });
    return { found, failed };
}

export function PlanPicker({
    rows,
    colored,
    onCancel,
    onAdded,
}: {
    rows: MusicItem[];
    colored: boolean;
    onCancel: () => void;
    onAdded: () => void | Promise<void>;
}) {
    const services = useServices();
    const { pieces, store } = usePracticePlan();
    // The current shelf may hide every selection after a search. Keep the ids
    // and titles separately so even a hidden failure can be removed directly.
    const [chosen, setChosen] = useState(new Map<string, string>());
    const [failed, setFailed] = useState<string[]>([]);
    const [writeFailed, setWriteFailed] = useState(false);
    const [busy, setBusy] = useState<"reading" | "saving" | null>(null);
    const planned = new Set(pieces.map(({ id }) => id));
    const ids = [...chosen.keys()].filter((id) => !planned.has(id));
    const active = useRef(false);
    useEffect(
        () => () => {
            active.current = false;
        },
        [],
    );

    const toggle = (id: string, title: string) => {
        setFailed((current) => current.filter((item) => item !== id));
        setChosen((current) => {
            const next = new Map(current);
            if (next.has(id)) next.delete(id);
            else next.set(id, title);
            return next;
        });
    };

    const add = async () => {
        if (active.current || ids.length === 0) return;
        active.current = true;
        setBusy("reading");
        setWriteFailed(false);
        setFailed([]);
        const result = await readSelection(ids, services).catch(() => ({
            found: [],
            failed: ids,
        }));
        if (!active.current) return;
        if (result.failed.length > 0) {
            setFailed(result.failed);
        } else {
            // One write for the entire batch. Cancel is available during the
            // network work, then locked while that write is being committed.
            setBusy("saving");
            const saved = await store.add(result.found).catch(() => false);
            if (!active.current) return;
            if (saved) {
                await onAdded();
                // A later navigation may have kept the picker on screen.
                if (!active.current) return;
            } else {
                setWriteFailed(true);
            }
        }
        active.current = false;
        setBusy(null);
    };

    return (
        <section aria-label={m.plan_choose()}>
            <div className="sticky top-0 z-10 space-y-2 border-b border-line bg-surface py-2 md:top-16">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                        variant="ghost"
                        disabled={busy === "saving"}
                        onClick={() => {
                            active.current = false;
                            onCancel();
                        }}
                    >
                        {m.action_cancel()}
                    </Button>
                    <Button variant="primary" onClick={add} disabled={!!busy || ids.length === 0}>
                        {busy ? m.score_loading_fetching() : m.plan_add({ count: ids.length })}
                    </Button>
                </div>
                {writeFailed && (
                    <p role="alert" className="text-sm text-danger">
                        {m.storage_write_failed()}
                    </p>
                )}
                {failed.length > 0 && (
                    <div role="alert" className="max-h-36 overflow-y-auto text-sm text-danger">
                        <p>{m.plan_load_failed()}</p>
                        {failed.map((id) => (
                            <Button
                                key={id}
                                variant="plain"
                                className="max-w-full"
                                aria-label={`${m.action_remove()} ${chosen.get(id)}`}
                                onClick={() => toggle(id, "")}
                            >
                                <span className="truncate">{chosen.get(id)}</span>
                                <CloseIcon className="h-4 w-4 shrink-0" />
                            </Button>
                        ))}
                    </div>
                )}
            </div>
            <ul className="divide-y divide-line-faint">
                {rows.map((item) => {
                    const added = planned.has(item.id);
                    const checked = added || chosen.has(item.id);
                    return (
                        <li key={item.id}>
                            <label
                                className={`flex min-h-14 items-center gap-3 rounded-md px-2 py-2 ${added ? "text-muted" : checked ? "cursor-pointer bg-accent-surface" : "cursor-pointer hover:bg-subtle"}`}
                            >
                                <input
                                    type="checkbox"
                                    className="h-5 w-5 shrink-0 scroll-mt-36 accent-accent-solid"
                                    checked={checked}
                                    disabled={added || !!busy}
                                    onChange={() => toggle(item.id, item.title)}
                                />
                                <span aria-hidden="true" className="hidden sm:block">
                                    <BakedIncipit
                                        mark={item.incipit}
                                        label={item.title}
                                        colored={colored}
                                        className="text-faint"
                                    />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block break-words font-medium">
                                        {item.title}
                                    </span>
                                    <span className="block truncate text-xs text-muted">
                                        {item.composer}
                                    </span>
                                </span>
                                {added ? (
                                    <span className="text-xs text-muted">{m.plan_added()}</span>
                                ) : (
                                    <GradeChip grade={item.grade} />
                                )}
                            </label>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
