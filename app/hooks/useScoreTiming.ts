// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Note, OpenSheetMusicDisplay } from "opensheetmusicdisplay";
import { useEffect, useMemo } from "react";
import { type Accuracy, type BeatTarget, beatKey, landBeat } from "../../core/beatDots";
import type { Hand } from "../../core/matcher";
import type { Onset } from "../../core/rhythm";
import type { SlurSpan } from "../../core/slur";
import { useScheduler } from "../contexts/services";
import type { RepeatSpan } from "../lib/scoreColor";
import { drawScoreTiming, type ScoreAttack, type ScorePulse } from "../lib/scoreTiming";
import { playedHolds } from "../lib/playedHolds";
import type { SchedulerHandle } from "../ports/scheduler";
import { useLatest } from "./useLatest";
import { useMediaQuery } from "./useMediaQuery";

// The transports keep callbacks for a whole run. They read one live set
// of switches, and keep musical positions independent of the replaceable SVG.
export function useScoreTiming(
    getOsmd: () => OpenSheetMusicDisplay | null,
    renderVersion: number,
    hand: Hand,
    {
        beatDots,
        holdBars,
        fixedTempo,
        slurs,
    }: { beatDots: boolean; holdBars: boolean; fixedTempo: boolean; slurs: readonly SlurSpan[] },
) {
    const scheduler = useScheduler();
    const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
    const options = useLatest({ beatDots, holdBars, fixedTempo, reduced, slurs });

    const timing = useMemo(() => {
        let view: ReturnType<typeof drawScoreTiming> | undefined;
        const holds = playedHolds((note, fill) => view?.paintHold(note, fill));
        const ratings = new Map<number, Accuracy>();
        let recent: Onset[] = [];
        let chord: { notes: readonly Note[]; target: BeatTarget } | null = null;
        let wave: { whole: number; at: number; quarterMs: number } | null = null;
        let frame: SchedulerHandle | null = null;
        let rewind: RepeatSpan | undefined;

        function tick() {
            frame = null;
            const now = scheduler.now();
            const config = options.current;
            const filling = config.holdBars && holds.advance(now, config.reduced);
            if (wave) {
                const elapsed = (now - wave.at) / wave.quarterMs;
                if (elapsed >= 4 || !config.beatDots || config.reduced) {
                    view?.rest();
                    wave = null;
                } else {
                    view?.wave(wave.whole + elapsed / 4);
                }
            }
            if (filling || wave) {
                frame = scheduler.frame(tick);
            }
        }
        const pulse: ScorePulse = (whole, quarterMs) => {
            if (!options.current.beatDots || options.current.reduced || !(quarterMs > 0)) {
                return;
            }
            wave = { whole, quarterMs, at: scheduler.now() };
            if (frame === null) {
                tick();
            }
        };
        function stop(keepHeld = false) {
            if (!keepHeld) {
                holds.cancel();
            }
            if (!keepHeld && frame !== null) {
                scheduler.cancelFrame(frame);
                frame = null;
            }
            view?.rest();
            wave = null;
            recent = [];
            chord = null;
            rewind = undefined;
        }
        function clear(span?: RepeatSpan & { early?: Note[] }) {
            const preserved = span?.early;
            stop(!!preserved?.length);
            holds.clear(span, preserved);
            for (const key of ratings.keys()) {
                if (span && preserved?.length && key === beatKey(span.from)) {
                    continue;
                }
                if (!span || (key >= beatKey(span.from) && key <= beatKey(span.to))) {
                    view?.paint(key, null);
                    ratings.delete(key);
                }
            }
        }
        const attack = (hit: Parameters<ScoreAttack>[0]) => {
            const config = options.current;
            if (!config.beatDots && !config.holdBars) {
                return;
            }
            if (rewind) {
                clear(rewind);
            }
            // Keep up can interleave early, current and late chords. Its
            // clock identifies the actual beat for each finger. In free
            // practice keep the first finger's prediction for the group.
            if (hit.first || "dueMs" in hit.time || chord?.notes !== hit.notes) {
                const result = landBeat(recent, hit.time, hit.at, config.fixedTempo);
                chord = { notes: hit.notes, target: result.target };
                if (hit.first) recent = result.recent;
                if (hit.first && config.beatDots && result.rating) {
                    const key = beatKey(hit.whole);
                    ratings.set(key, result.rating);
                    view?.paint(key, result.rating);
                }
                if (hit.first && "elapsedMs" in hit.time) {
                    pulse(hit.whole, hit.quarterMs * result.scale);
                }
            }
            if (!config.holdBars) return;
            const timing = holds.start(hit, chord.target, config.slurs, config.reduced);
            if (timing && frame === null) tick();
            return timing;
        };
        return {
            attack,
            release: holds.release,
            pulse,
            stop,
            clear,
            // The matcher rewinds on key-down. Leave the last note visible
            // until the first key of the next pass.
            rewind(span: RepeatSpan = { from: -Infinity, to: Infinity }) {
                rewind = span;
            },
            draw(osmd: OpenSheetMusicDisplay | null, activeHand: Hand) {
                const config = options.current;
                if (!config.beatDots) {
                    wave = null;
                    ratings.clear();
                }
                if (!config.holdBars) {
                    holds.clear();
                }
                if (!config.beatDots && !config.holdBars) {
                    clear();
                } else if (osmd) {
                    view = drawScoreTiming(osmd, activeHand, config);
                    holds.redraw(scheduler.now(), config.reduced);
                    for (const [key, rating] of ratings) {
                        view.paint(key, rating);
                    }
                }
                return () => {
                    view?.remove();
                    view = undefined;
                };
            },
        };
    }, [scheduler]);

    // biome-ignore lint/correctness/useExhaustiveDependencies: renderVersion replaces the SVG, toggling the aid changes its contents.
    useEffect(
        () => timing.draw(getOsmd(), hand),
        [timing, getOsmd, hand, renderVersion, beatDots, holdBars],
    );
    useEffect(() => timing.stop, [timing]);
    return timing;
}
