// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Note } from "opensheetmusicdisplay";
import type { BeatTarget } from "../../core/beatDots";
import { lengthScaleOf } from "../../core/expression";
import { type HoldMark, holdMark, type HoldWindow, holdWindow } from "../../core/holdBars";
import { MIC_DEVICE, type MidiNoteEvent } from "../../core/midi";
import { type SlurSpan, slurredOnwardAt } from "../../core/slur";
import type { RepeatSpan } from "./scoreColor";
import { readScoreExpression } from "./scoreExpression";
import type { ScoreAttack } from "./scoreTiming";

type Key = { pitch: number; whole: number; timing: HoldWindow };

// A hold belongs to the written note that received the key, even after
// the cursor or the other hand has moved on. Only live keys need a frame.
export function playedHolds(paint: (note: Note, fill: HoldMark | null) => void) {
    const active = new Map<Note, Key>();
    const results = new Map<Note, { whole: number; fill: HoldMark }>();

    function start(
        hit: Parameters<ScoreAttack>[0],
        target: BeatTarget,
        slurs: readonly SlurSpan[],
        reduced = false,
    ) {
        if (hit.device === MIC_DEVICE) {
            return;
        }
        // A single piano key can serve two written voices. Keep its guide
        // lit to the longer end, while marking both voices independently.
        let longest: HoldWindow | undefined;
        for (const note of hit.notes) {
            if (note.halfTone + 12 !== hit.pitch) {
                continue;
            }
            const expression = readScoreExpression(note);
            const length = lengthScaleOf({
                articulation: expression.articulation,
                slurred: slurredOnwardAt(slurs, hit.whole, note.ParentStaff?.idInMusicSheet),
            });
            const timing = holdWindow(
                target,
                hit.at,
                hit.quarterMs,
                expression.soundQuarters * length,
            );
            if (!expression.strike || !timing) {
                continue;
            }
            results.delete(note);
            active.set(note, { pitch: hit.pitch, whole: hit.whole, timing });
            paint(note, holdMark(timing, hit.at, false, reduced));
            if (!longest || timing.lengthMs > longest.lengthMs) longest = timing;
        }
        return longest;
    }

    function release(event: MidiNoteEvent) {
        for (const [note, key] of active) {
            if (event.note !== key.pitch) {
                continue;
            }
            active.delete(note);
            const fill =
                event.cancelled || event.device === MIC_DEVICE
                    ? null
                    : holdMark(key.timing, event.timestamp, true);
            if (fill) {
                results.set(note, { whole: key.whole, fill });
            }
            paint(note, fill);
        }
    }

    function advance(now: number, reduced = false) {
        let moving = false;
        for (const [note, key] of active) {
            const fill = holdMark(key.timing, now, false, reduced);
            paint(note, fill);
            moving ||= !!fill && fill.fraction < 1;
        }
        return moving;
    }

    function cancel(preserve: readonly Note[] = []) {
        for (const note of active.keys()) {
            if (preserve.includes(note)) {
                continue;
            }
            paint(note, null);
            active.delete(note);
        }
    }

    function clear(span?: RepeatSpan, preserve: readonly Note[] = []) {
        cancel(preserve);
        for (const [note, result] of results) {
            if (
                !preserve.includes(note) &&
                (!span || (result.whole >= span.from && result.whole <= span.to))
            ) {
                results.delete(note);
                paint(note, null);
            }
        }
    }

    function redraw(now: number, reduced = false) {
        for (const [note, result] of results) {
            paint(note, result.fill);
        }
        advance(now, reduced);
    }

    return { start, release, advance, redraw, cancel, clear };
}
