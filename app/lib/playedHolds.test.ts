// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Note } from "opensheetmusicdisplay";
import { describe, expect, it, vi } from "vitest";
import { HOLD_TRACK } from "../../core/holdBars";
import { MIC_DEVICE, type MidiNoteEvent } from "../../core/midi";
import { playedHolds } from "./playedHolds";

function note(staccato = false) {
    return {
        halfTone: 48,
        Length: { RealValue: 0.25 },
        ParentStaff: { idInMusicSheet: 1 },
        ParentVoiceEntry: { Articulations: staccato ? [{ articulationEnum: 6 }] : [] },
    } as unknown as Note;
}

const attack = (key: Note) => ({
    pitch: 60,
    notes: [key],
    at: 100,
    whole: 0,
    quarterMs: 500,
    time: { elapsedMs: 0 },
    first: true,
    device: "Piano",
});
const off = (timestamp: number): MidiNoteEvent => ({
    id: 1,
    kind: "noteoff",
    timestamp,
    note: 60,
    velocity: 0,
    channel: 1,
    device: "Piano",
});

describe("played holds", () => {
    it("keeps a stationary cue across a redraw and restores the measured length on release", () => {
        const paint = vi.fn();
        const holds = playedHolds(paint);
        const key = note();
        holds.start(attack(key), 1, []);
        expect(holds.advance(300, true)).toBe(true);
        expect(paint).toHaveBeenLastCalledWith(key, { state: "holding", fraction: 0 });
        holds.redraw(525, true);
        expect(paint).toHaveBeenLastCalledWith(key, { state: "ready", fraction: 1 / HOLD_TRACK });
        expect(holds.advance(720, true)).toBe(false);
        expect(paint).toHaveBeenLastCalledWith(key, { state: "long", fraction: 1 });
        holds.release(off(725));
        holds.redraw(1000, true);
        expect(paint).toHaveBeenLastCalledWith(key, { state: "long", fraction: 1.25 / HOLD_TRACK });
    });

    it("keeps early keys across a repeat even when their release preceded the rewind", () => {
        const paint = vi.fn();
        const holds = playedHolds(paint);
        const first = note();
        const second = note();
        holds.start(attack(first), 1, []);
        holds.release(off(150));
        holds.start(attack(second), 1, []);
        holds.clear({ from: 0, to: 1 }, [first, second]);
        paint.mockClear();
        holds.redraw(210);
        expect(paint).toHaveBeenCalledWith(first, expect.objectContaining({ state: "short" }));
        expect(paint).toHaveBeenCalledWith(second, expect.objectContaining({ state: "holding" }));
        holds.release(off(600));
        expect(paint).toHaveBeenLastCalledWith(second, expect.objectContaining({ state: "ready" }));
    });

    it("uses a tie's full length, skips the continuation and keeps the pace at attack", () => {
        const paint = vi.fn();
        const holds = playedHolds(paint);
        const [first, last] = [note(), note()] as const;
        const NoteTie = { StartNote: first, Notes: [first, last], Duration: { RealValue: 0.5 } };
        Object.assign(first, { NoteTie });
        Object.assign(last, { NoteTie });
        holds.start(attack(first), 1.5, []);
        holds.start(attack(last), 1.5, []);
        expect(paint).toHaveBeenCalledTimes(1);
        holds.release(off(1600));
        expect(paint).toHaveBeenLastCalledWith(first, expect.objectContaining({ state: "ready" }));
        paint.mockClear();
        holds.redraw(2600);
        expect(paint).toHaveBeenCalledWith(first, expect.objectContaining({ state: "ready" }));
        holds.clear({ from: 0, to: 1 });
        expect(paint).toHaveBeenLastCalledWith(first, null);
    });
    it("uses the staccato duration unless the note is slurred on its own staff", () => {
        const key = note(true);
        const paint = vi.fn();
        const holds = playedHolds(paint);
        for (const staff of [0, 1]) {
            holds.start(attack(key), 1, [{ from: 0, to: 1, staff }]);
            holds.release(off(350));
            expect(paint).toHaveBeenLastCalledWith(
                key,
                expect.objectContaining({ state: staff === 0 ? "ready" : "short" }),
            );
        }
    });
    it("does not infer releases from the mic, a reset or a stale key-up", () => {
        const key = note();
        const paint = vi.fn();
        const holds = playedHolds(paint);
        holds.start({ ...attack(key), device: MIC_DEVICE }, 1, []);
        holds.release({ ...off(110), device: MIC_DEVICE });
        expect(paint).not.toHaveBeenCalled();
        holds.start(attack(key), 1, []);
        holds.release({ ...off(300), cancelled: true });
        expect(paint).toHaveBeenLastCalledWith(key, null);
        holds.start(attack(key), 1, []);
        holds.release(off(90));
        expect(paint).toHaveBeenLastCalledWith(key, null);
        expect(holds.advance(1010)).toBe(false);
    });
});
