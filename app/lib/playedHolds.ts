// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Note } from "opensheetmusicdisplay";
import { lengthScaleOf } from "../../core/expression";
import { HOLD_TRACK, type HoldFill, holdFill } from "../../core/holdBars";
import { MIC_DEVICE, type MidiNoteEvent } from "../../core/midi";
import { type SlurSpan, slurredOnwardAt } from "../../core/slur";
import type { RepeatSpan } from "./scoreColor";
import { readScoreExpression } from "./scoreExpression";
import type { ScoreAttack } from "./scoreTiming";

type Key = { pitch: number; whole: number; at: number; targetMs: number };

// A hold belongs to the written note that received the key, even after
// the cursor or the other hand has moved on. Only live keys need a frame.
export function playedHolds(paint: (note: Note, fill: HoldFill | null) => void) {
    const active = new Map<Note, Key>();
    const results = new Map<Note, { whole: number; fill: HoldFill }>();

    function start(hit: Parameters<ScoreAttack>[0], scale: number, slurs: readonly SlurSpan[]) {
        if (hit.device === MIC_DEVICE) {
            return;
        }
        for (const note of hit.notes) {
            if (note.halfTone + 12 !== hit.pitch) {
                continue;
            }
            const expression = readScoreExpression(note);
            const length = lengthScaleOf({
                articulation: expression.articulation,
                slurred: slurredOnwardAt(slurs, hit.whole, note.ParentStaff?.idInMusicSheet),
            });
            const targetMs = expression.soundQuarters * length * hit.quarterMs * scale;
            if (!expression.strike || !(targetMs > 0 && Number.isFinite(targetMs))) {
                continue;
            }
            results.delete(note);
            active.set(note, { pitch: hit.pitch, whole: hit.whole, at: hit.at, targetMs });
            paint(note, holdFill(0, targetMs, false));
        }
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
                    : holdFill(event.timestamp - key.at, key.targetMs, true);
            if (fill) {
                results.set(note, { whole: key.whole, fill });
            }
            paint(note, fill);
        }
    }

    function advance(now: number, reduced = false) {
        let moving = false;
        for (const [note, key] of active) {
            const fill = holdFill(Math.max(0, now - key.at), key.targetMs, false);
            // Reduced motion still needs the signal to lift. Step straight
            // to the target, then the end. Key-up always shows the actual time.
            if (reduced && fill) {
                fill.fraction =
                    fill.state === "holding" ? 0 : fill.state === "ready" ? 1 / HOLD_TRACK : 1;
            }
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
