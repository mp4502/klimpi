// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { OpenSheetMusicDisplay } from "opensheetmusicdisplay";
import { useEffect, useMemo } from "react";
import { type Accuracy, beatKey, landBeat } from "../../core/beatDots";
import type { Hand } from "../../core/matcher";
import type { Onset } from "../../core/rhythm";
import { useScheduler } from "../contexts/services";
import type { RepeatSpan } from "../lib/scoreColor";
import { drawBeatDots, type ScoreAttack, type ScorePulse } from "../lib/scoreTiming";
import type { SchedulerHandle } from "../ports/scheduler";
import { useLatest } from "./useLatest";
import { useMediaQuery } from "./useMediaQuery";

// The transports keep callbacks for a whole run. They read one live set
// of switches, and keep musical positions independent of the replaceable SVG.
export function useScoreTiming(
    getOsmd: () => OpenSheetMusicDisplay | null,
    renderVersion: number,
    hand: Hand,
    beatDots: boolean,
    fixedTempo: boolean,
) {
    const scheduler = useScheduler();
    const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
    const options = useLatest({ beatDots, fixedTempo, reduced });

    const timing = useMemo(() => {
        let view: ReturnType<typeof drawBeatDots> | undefined;
        const ratings = new Map<number, Accuracy>();
        let recent: Onset[] = [];
        let wave: { whole: number; at: number; quarterMs: number } | null = null;
        let frame: SchedulerHandle | null = null;
        let rewind: RepeatSpan | undefined;

        function tick() {
            frame = null;
            if (!wave) {
                return;
            }
            const elapsed = (scheduler.now() - wave.at) / wave.quarterMs;
            if (elapsed >= 4 || options.current.reduced) {
                view?.rest();
                wave = null;
                return;
            }
            view?.wave(wave.whole + elapsed / 4);
            frame = scheduler.frame(tick);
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
        function stop() {
            if (frame !== null) {
                scheduler.cancelFrame(frame);
                frame = null;
            }
            view?.rest();
            wave = null;
            recent = [];
            rewind = undefined;
        }
        function clear(span?: RepeatSpan) {
            stop();
            for (const key of ratings.keys()) {
                if (!span || (key >= beatKey(span.from) && key <= beatKey(span.to))) {
                    view?.paint(key, null);
                    ratings.delete(key);
                }
            }
        }
        const attack: ScoreAttack = ({ whole, time, at, quarterMs }) => {
            const config = options.current;
            if (!config.beatDots) {
                return;
            }
            if (rewind) {
                clear(rewind);
            }
            const result = landBeat(recent, time, at, config.fixedTempo);
            recent = result.recent;
            if (result.rating) {
                const key = beatKey(whole);
                ratings.set(key, result.rating);
                view?.paint(key, result.rating);
            }
            if ("elapsedMs" in time) {
                pulse(whole, quarterMs * result.scale);
            }
        };
        return {
            attack,
            pulse,
            stop,
            clear,
            // The matcher rewinds on key-down. Leave the last note visible
            // until the first key of the next pass.
            rewind(span: RepeatSpan = { from: -Infinity, to: Infinity }) {
                rewind = span;
            },
            draw(osmd: OpenSheetMusicDisplay | null, activeHand: Hand) {
                if (!options.current.beatDots) {
                    clear();
                } else if (osmd) {
                    view = drawBeatDots(osmd, activeHand);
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
    useEffect(() => timing.draw(getOsmd(), hand), [timing, getOsmd, hand, renderVersion, beatDots]);
    useEffect(() => timing.stop, [timing]);
    return timing;
}
