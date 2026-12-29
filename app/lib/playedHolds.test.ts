// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Note } from "opensheetmusicdisplay";
import { describe, expect, it, vi } from "vitest";
import { PRESS_TICK, RELEASE_TICK } from "../../core/holdBars";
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
const target = { dueMs: 100, intervalMs: 500, pace: 1 };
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
    it("keeps the two ends across relayout even when the final frame and key up coincide", () => {
        const paint = vi.fn();
        const holds = playedHolds(paint);
        const key = note();
        holds.start({ ...attack(key), at: 280 }, target, []);
        holds.advance(600);
        expect(paint).toHaveBeenLastCalledWith(
            key,
            expect.objectContaining({ start: "late", end: null, state: "ready" }),
        );
        holds.release(off(600));
        paint.mockClear();
        holds.redraw(2500);
        expect(paint).toHaveBeenLastCalledWith(
            key,
            expect.objectContaining({ start: "late", end: "on-time", state: "ready" }),
        );
        holds.start(attack(key), target, []);
        expect(paint).toHaveBeenLastCalledWith(
            key,
            expect.objectContaining({ start: "on-time", end: null }),
        );
        holds.cancel();
        holds.release(off(650));
        expect(paint).toHaveBeenLastCalledWith(key, null);
    });

    it("keeps a stationary cue across a redraw and restores the measured length on release", () => {
        const paint = vi.fn();
        const holds = playedHolds(paint);
        const key = note();
        holds.start(attack(key), target, []);
        expect(holds.advance(300, true)).toBe(true);
        expect(paint).toHaveBeenLastCalledWith(key, {
            state: "holding",
            from: PRESS_TICK,
            to: PRESS_TICK,
            start: "on-time",
            end: null,
        });
        holds.redraw(525, true);
        expect(paint).toHaveBeenLastCalledWith(key, {
            state: "ready",
            from: PRESS_TICK,
            to: RELEASE_TICK,
            start: "on-time",
            end: null,
        });
        expect(holds.advance(720, true)).toBe(false);
        expect(paint).toHaveBeenLastCalledWith(key, {
            state: "long",
            from: PRESS_TICK,
            to: 1,
            start: "on-time",
            end: null,
        });
        holds.release(off(725));
        holds.redraw(1000, true);
        expect(paint).toHaveBeenLastCalledWith(key, {
            state: "long",
            from: PRESS_TICK,
            to: expect.closeTo(0.95),
            start: "on-time",
            end: "late",
        });
    });

    it("keeps early keys across a repeat even when their release preceded the rewind", () => {
        const paint = vi.fn();
        const holds = playedHolds(paint);
        const first = note();
        const second = note();
        holds.start(attack(first), target, []);
        holds.release(off(150));
        holds.start(attack(second), target, []);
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
        holds.start(attack(first), { ...target, pace: 1.5 }, []);
        holds.start(attack(last), { ...target, pace: 1.5 }, []);
        expect(paint).toHaveBeenCalledTimes(1);
        holds.release(off(1600));
        expect(paint).toHaveBeenLastCalledWith(first, expect.objectContaining({ state: "ready" }));
        paint.mockClear();
        holds.redraw(2600);
        expect(paint).toHaveBeenCalledWith(first, expect.objectContaining({ state: "ready" }));
        holds.clear({ from: 0, to: 1 });
        expect(paint).toHaveBeenLastCalledWith(first, null);
    });
    it("shows the longer guide for a shared key but judges each written voice", () => {
        const longer = note();
        const shorter = note(true);
        const paint = vi.fn();
        const holds = playedHolds(paint);
        for (const notes of [
            [longer, shorter],
            [shorter, longer],
        ]) {
            const guide = holds.start({ ...attack(longer), notes }, target, []);
            expect(guide).toMatchObject({ dueMs: 100, lengthMs: 500 });
            paint.mockClear();
            holds.release(off(600));
            expect(paint).toHaveBeenCalledWith(longer, expect.objectContaining({ end: "on-time" }));
            expect(paint).toHaveBeenCalledWith(shorter, expect.objectContaining({ end: "late" }));
        }
    });
    it("uses the staccato duration unless the note is slurred on its own staff", () => {
        const key = note(true);
        const paint = vi.fn();
        const holds = playedHolds(paint);
        for (const staff of [0, 1]) {
            holds.start(attack(key), target, [{ from: 0, to: 1, staff }]);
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
        holds.start({ ...attack(key), device: MIC_DEVICE }, target, []);
        holds.release({ ...off(110), device: MIC_DEVICE });
        expect(paint).not.toHaveBeenCalled();
        holds.start(attack(key), target, []);
        holds.release({ ...off(300), cancelled: true });
        expect(paint).toHaveBeenLastCalledWith(key, null);
        holds.start(attack(key), target, []);
        holds.release(off(90));
        expect(paint).toHaveBeenLastCalledWith(key, null);
        expect(holds.advance(1010)).toBe(false);
    });
});
