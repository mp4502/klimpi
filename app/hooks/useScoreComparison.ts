// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { OpenSheetMusicDisplay } from "opensheetmusicdisplay";
import { useCallback, useEffect, useRef } from "react";
import { fifthsAt, type ScoreMarks } from "../../core/musicxmlMarks";
import { type PitchMistake, pitchMistake } from "../../core/pitchMistake";
import { ASSISTED_COLOR, PLAYED_COLOR } from "../../core/scoreCanvas";
import type { Spelling } from "../../core/theory";
import { clearHalo, type HaloMark, litHalos } from "../lib/scoreColor";
import { comparisonMarks, type HeldKey } from "../lib/scoreComparison";
import type { PartialChord, ScoreStrike } from "../lib/scorePosition";

export type PitchHint = PitchMistake & {
    seq: number;
    playedSpelling: Spelling;
    targetSpelling: Spelling;
};

// Keep the actual keys, including matches that may become part of a mixed
// chord. A release always belongs to its original step, wherever the cursor is.
export function useScoreComparison(
    getOsmd: () => OpenSheetMusicDisplay | null,
    renderVersion: number,
    enabled: boolean,
    keys: ScoreMarks["keys"],
    onHint?: (hint: PitchHint | null) => void,
) {
    const held = useRef(new Map<number, HeldKey>());
    // Repeating the same wrong key still produces a new spoken correction.
    const sequence = useRef(0);
    const pending = useRef<readonly PartialChord[]>([]);
    const visible = useRef<ReturnType<typeof comparisonMarks> | null>(null);
    const erase = useCallback(() => {
        if (!visible.current) {
            return;
        }
        for (const { group, head } of visible.current.mistakes) {
            clearHalo(head);
            group.remove();
        }
        for (const { head, partial } of visible.current.matches) {
            if (partial) {
                clearHalo(head);
            }
            head.removeAttribute("data-compared-key");
        }
        visible.current = null;
    }, []);
    const clear = useCallback(() => {
        held.current.clear();
        pending.current = [];
        onHint?.(null);
        erase();
    }, [erase, onHint]);

    // Adding or lifting one key can change which side of a stem its neighbours
    // occupy. Replace the held notes together, without re-engraving the score.
    const redraw = useCallback(() => {
        const osmd = getOsmd();
        if (!osmd) {
            clear();
            return;
        }
        if (!enabled) {
            // Retain only the matcher's progress so switching comparison on
            // mid-chord shows the pitches that still count towards this step.
            held.current.clear();
            onHint?.(null);
            erase();
            return;
        }
        const drawn = comparisonMarks(osmd, held.current, pending.current);
        erase();
        const boxes: HaloMark[] = [];
        for (const { svg, group, head } of drawn.mistakes) {
            // Background rectangles sit at the start of the page, including
            // verdicts from a chord we just finished. Draw the played note
            // above those rectangles and below the engraved groups.
            svg.insertBefore(group, svg.querySelector(":scope > g"));
            boxes.push({ element: head, color: ASSISTED_COLOR });
        }
        for (const { head, pitch, partial } of drawn.matches) {
            head.setAttribute("data-compared-key", String(pitch));
            if (partial) {
                boxes.push({ element: head, color: PLAYED_COLOR });
            }
        }
        // Measure once all the extra pitches are attached. The persistent
        // verdict on the whole stave note belongs to the practice run.
        litHalos(boxes);
        visible.current = drawn;
    }, [enabled, getOsmd, clear, erase, onHint]);

    const partial = useCallback(
        (chords: readonly PartialChord[]) => {
            if (!pending.current.length && !chords.length) {
                return;
            }
            pending.current = chords;
            if (enabled) {
                redraw();
            }
        },
        [enabled, redraw],
    );

    const release = useCallback(
        (pitch: number) => {
            if (held.current.delete(pitch) && visible.current?.mistakes.length) {
                redraw();
            }
        },
        [redraw],
    );

    const strike = useCallback<ScoreStrike>(
        (notes, pitch, whole) => {
            if (!enabled || !notes.length || held.current.has(pitch)) {
                return;
            }
            // The matcher supplies the actual step (including early and late
            // strikes). The moving cursor may already be on another beat.
            const credited = pending.current.find((group) => group.notes === notes)?.pitches;
            const mistake = pitchMistake(
                pitch,
                notes.map((note) => note.halfTone + 12),
                credited,
            );
            const fifths = fifthsAt(keys, whole);
            const target = mistake
                ? notes.find((note) => note.halfTone + 12 === mistake.target)
                : undefined;
            onHint?.(
                mistake && target
                    ? {
                          ...mistake,
                          seq: ++sequence.current,
                          playedSpelling: fifths < 0 ? "flat" : "sharp",
                          targetSpelling: target.Pitch?.AccidentalHalfTones < 0 ? "flat" : "sharp",
                      }
                    : null,
            );
            if (notes.length === 1 && !mistake) return;
            held.current.set(pitch, { notes, fifths, target });
            // Without a wrong key the matcher publishes the definitive set
            // of credited pitches, including an empty set on the final key.
            if (mistake || visible.current?.mistakes.length) {
                redraw();
            }
        },
        [enabled, keys, redraw, onHint],
    );

    // biome-ignore lint/correctness/useExhaustiveDependencies: renderVersion signals a new SVG, including a resize mid-run.
    useEffect(redraw, [redraw, renderVersion]);

    return { strike, partial, release, clear };
}
