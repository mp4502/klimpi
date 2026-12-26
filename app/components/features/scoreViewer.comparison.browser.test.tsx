// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_DRILL, generateDrill } from "../../../core/drill";
import { buildScore } from "../../../core/musicxmlBuild";
import { ASSISTED_COLOR, PLAYED_COLOR } from "../../../core/scoreCanvas";
import { fakeMidi } from "../../adapters/fakeMidi";
import { MidiProvider } from "../../contexts/midi";
import { ServicesProvider } from "../../contexts/services";
import { m } from "../../paraglide/messages.js";
import { advanceScheduler } from "../../testing/advanceScheduler";
import { choose, pressed, reveal, switchOn, toggle } from "../../testing/controls";
import { type FakeScheduler, fakeScheduler } from "../../testing/fakeScheduler";
import { testPrefsStore } from "../../testing/stores";
import { ScoreViewer } from "./scoreViewer";

const fourCs = generateDrill(
    { ...DEFAULT_DRILL, bars: 1, beatsPerBar: 4, low: 72, high: 79 },
    () => 0,
);
const pitch = (step: string) => ({ step, octave: 5, alter: 0 });
const triad = { pitch: pitch("C"), with: [pitch("E"), pitch("G")], value: "half" as const };
const twoTriads = buildScore({
    title: "Repeated chords",
    beatsPerBar: 4,
    fifths: 0,
    treble: [triad, triad],
});

async function mount(scheduler?: FakeScheduler, xml = fourCs) {
    vi.spyOn(Element.prototype, "requestFullscreen").mockResolvedValue(undefined);
    render(
        <MemoryRouter>
            <ServicesProvider services={{ midi: fakeMidi(), scheduler }}>
                <MidiProvider>
                    <ScoreViewer
                        id="compare"
                        xml={xml}
                        title="Comparison"
                        beatsPerBar={4}
                        initialTempo={120}
                    />
                </MidiProvider>
            </ServicesProvider>
        </MemoryRouter>,
    );
    const practice = await screen.findByRole<HTMLButtonElement>("button", {
        name: m.action_practice(),
    });
    await expect.poll(() => practice.disabled, { timeout: 30000 }).toBe(false);
    reveal(m.run_group_practice_title);
    expect(switchOn(m.score_compare_toggle)).toBe(false);
    toggle(m.score_compare_toggle);
}

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
});

function click(label: () => string) {
    fireEvent.click(screen.getByRole("button", { name: label() }));
}

// Q E T play the C5 triad. W and R are D and F, U adds B above it.
type Key = "q" | "w" | "e" | "r" | "t" | "u" | "z";
const eventFor = (key: Key) => ({ key, code: `Key${key.toUpperCase()}` });
const down = (key: Key) => fireEvent.keyDown(window, eventFor(key));
const up = (key: Key) => fireEvent.keyUp(window, eventFor(key));

function playC() {
    down("q");
    up("q");
}

const marks = () => document.querySelectorAll("svg g.klimpi-played-note");
const hint = () => document.querySelector("[data-pitch-hint]");
const boxes = (color: string) =>
    document.querySelectorAll<SVGRectElement>(`svg rect.klimpi-note-halo[fill="${color}"]`);
const compared = () =>
    Array.from(document.querySelectorAll("svg .vf-notehead[data-compared-key]"), (head) =>
        Number(head.getAttribute("data-compared-key")),
    ).sort((a, b) => a - b);
const comparedC = () =>
    document.querySelector<SVGGraphicsElement>('.vf-notehead[data-compared-key="72"]')!.getBBox();
const played = (pitch: number) =>
    document.querySelector<SVGEllipseElement>(
        `g.klimpi-played-note[data-pitch="${pitch}"] ellipse`,
    );

function written(index: number) {
    const box = document.querySelectorAll<SVGGraphicsElement>("svg .vf-notehead")[index]!.getBBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

describe("comparing played notes with the score", () => {
    it("explains a slip after key-up, replacing and clearing it on the next key", async () => {
        const clock = fakeScheduler();
        await mount(clock);
        click(m.action_practice);
        down("z");
        up("z");
        expect(marks()).toHaveLength(0);
        expect(hint()?.textContent).toContain(m.pitch_hint_octave());
        expect(hint()?.textContent).toContain("C4 → C5");
        await advanceScheduler(clock, 1500);
        down("w");
        up("w");
        await advanceScheduler(clock, 600);
        expect(hint()?.textContent).toContain(m.pitch_hint_other());
        expect(hint()?.textContent).toContain("D5 → C5");
        await advanceScheduler(clock, 1400);
        expect(hint()).toBeNull();
        down("w");
        playC();
        expect(hint()).toBeNull();
        expect(marks()).toHaveLength(1);
        up("w");
    });

    it("compares a rolled chord against the pitches still owed and clears on toggle", async () => {
        await mount(undefined, twoTriads);
        click(m.action_practice);
        playC();
        down("w");
        expect(hint()?.textContent).toContain("D5 → E5");
        up("w");
        down("r");
        expect(hint()?.textContent).toContain(m.pitch_hint_neighbour());
        expect(hint()?.textContent).toContain("F5 → E5");
        up("r");
        click(m.score_compare_toggle);
        expect(hint()).toBeNull();
        click(m.score_compare_toggle);
        expect(hint()).toBeNull();
        down("e");
        expect(hint()).toBeNull();
        up("e");
    });

    it("respects hidden correct keys and does not carry an explanation into a restart", async () => {
        testPrefsStore.save({ ...testPrefsStore.load(), noteHints: "never" });
        await mount();
        click(m.action_practice);
        down("w");
        up("w");
        expect(hint()?.textContent).toBe(m.pitch_hint_other());
        click(m.action_restart);
        expect(hint()).toBeNull();
    });

    it("removes a held slip on release even after the correction advances the cursor", async () => {
        await mount();
        click(m.action_practice);
        expect(pressed(m.score_compare_toggle)).toBe(true);
        expect(screen.queryByLabelText("C 5")).toBeNull();

        down("w"); // D5, one staff step above C5
        expect(boxes(ASSISTED_COLOR)).toHaveLength(1);
        expect(boxes(PLAYED_COLOR)).toHaveLength(0);
        expect(played(74)?.cy.baseVal.value).toBeCloseTo(written(0).y - 5);
        const head = document.querySelector("svg .vf-notehead")!;
        expect(
            played(74)!.compareDocumentPosition(head) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        down("q");
        expect(compared()).toEqual([]);
        up("q");
        expect(marks()).toHaveLength(1);
        expect(played(72)).toBeNull();
        up("w");
        expect(marks()).toHaveLength(0);
        expect(boxes(ASSISTED_COLOR)).toHaveLength(1);
        expect(boxes(PLAYED_COLOR)).toHaveLength(0);

        down("e");
        click(m.action_restart);
        expect(marks()).toHaveLength(0);
        up("e");
        expect(boxes(ASSISTED_COLOR)).toHaveLength(0);
        playC();
        expect(marks()).toHaveLength(0);
        expect(boxes(PLAYED_COLOR)).toHaveLength(1);
    });

    it("swaps individual green boxes for the ordinary practice box on a clean rolled chord", async () => {
        await mount(undefined, twoTriads);
        click(m.action_practice);
        down("q");
        expect(compared()).toEqual([72]);
        expect(boxes(PLAYED_COLOR)).toHaveLength(1);
        down("t");
        expect(compared()).toEqual([72, 79]);
        expect(boxes(PLAYED_COLOR)).toHaveLength(2);
        expect(marks()).toHaveLength(0);
        up("q");
        expect(compared()).toEqual([72, 79]);
        down("e");
        expect(compared()).toEqual([]);
        up("t");
        expect(compared()).toEqual([]);
        up("e");
        expect(compared()).toEqual([]);

        expect(boxes(PLAYED_COLOR)).toHaveLength(1);
        expect(boxes(ASSISTED_COLOR)).toHaveLength(0);
        const completed = boxes(PLAYED_COLOR)[0]!;
        expect(completed.width.baseVal.value).toBeGreaterThan(0);
        for (const index of [0, 1, 2]) {
            const { x, y } = written(index);
            const rect = completed.getBBox();
            expect(x).toBeGreaterThan(rect.x);
            expect(x).toBeLessThan(rect.x + rect.width);
            expect(y).toBeGreaterThan(rect.y);
            expect(y).toBeLessThan(rect.y + rect.height);
        }
        playC();
        expect(boxes(PLAYED_COLOR)).toHaveLength(2);
        expect(compared()).toEqual([72]);
        expect(comparedC().x).toBeGreaterThan(written(0).x);
        click(m.score_compare_toggle);
        expect(compared()).toEqual([]);
        expect(boxes(PLAYED_COLOR)).toHaveLength(1);
        expect(completed.isConnected).toBe(true);
        click(m.score_compare_toggle);
        expect(compared()).toEqual([72]);
        click(m.action_restart);
        expect(compared()).toEqual([]);
        expect(boxes(PLAYED_COLOR)).toHaveLength(0);
    });

    it("keeps C E G and an extra B green over the amber result until release", async () => {
        await mount(undefined, twoTriads);
        click(m.action_practice);
        down("q");
        down("u");
        expect(compared()).toEqual([72]);
        expect(played(83)).not.toBeNull();
        expect(boxes(PLAYED_COLOR)).toHaveLength(1);
        expect(boxes(ASSISTED_COLOR)).toHaveLength(1);
        down("t");
        down("e");
        // The cursor has moved on. The four keys still sound at the
        // original position, with no green boxes covering its verdict.
        expect(compared()).toEqual([72, 76, 79]);
        expect(played(83)).not.toBeNull();
        expect(comparedC().x).toBeLessThan(written(3).x);
        expect(boxes(PLAYED_COLOR)).toHaveLength(0);
        expect(boxes(ASSISTED_COLOR)).toHaveLength(2);
        for (const box of boxes(ASSISTED_COLOR)) {
            expect(
                box.compareDocumentPosition(played(83)!) & Node.DOCUMENT_POSITION_FOLLOWING,
            ).toBeTruthy();
        }
        up("q");
        expect(compared()).toEqual([76, 79]);
        up("u");
        expect(compared()).toEqual([]);
        expect(marks()).toHaveLength(0);
        up("t");
        up("e");
        expect(boxes(ASSISTED_COLOR)).toHaveLength(1);
        click(m.score_compare_toggle);
        expect(boxes(ASSISTED_COLOR)).toHaveLength(1);
    });

    it("returns to the unfinished chord when the last wrong key is lifted", async () => {
        await mount(undefined, twoTriads);
        click(m.action_practice);
        down("q");
        expect(compared()).toEqual([72]);
        down("w");
        expect(played(74)).not.toBeNull();
        expect(compared()).toEqual([72]);
        down("e");
        expect(compared()).toEqual([72, 76]); // G is still missing.
        up("q");
        expect(compared()).toEqual([76]);
        down("q");
        expect(compared()).toEqual([72, 76]);
        down("r");
        expect(marks()).toHaveLength(2);
        up("w");
        expect(played(77)).not.toBeNull();
        expect(compared()).toEqual([72, 76]);
        up("r");
        expect(compared()).toEqual([72, 76]);
        expect(marks()).toHaveLength(0);
        down("t");
        expect(compared()).toEqual([]);
        up("t");
        up("q");
        up("e");
    });

    it("keeps held keys from colouring the next identical chord and clears both layers on exit", async () => {
        await mount(undefined, twoTriads);
        click(m.action_practice);
        down("q");
        down("e");
        down("t");
        expect(marks()).toHaveLength(0);
        expect(compared()).toEqual([]);

        // The same pitches are written again. The first chord's held keys
        // cannot count towards the second until they are struck again.
        down("w");
        expect(played(74)?.cx.baseVal.value).toBeGreaterThan(written(0).x);
        expect(compared()).toEqual([]);
        up("q");
        down("q");
        expect(compared()).toEqual([72]);
        expect(comparedC().x).toBeGreaterThan(written(0).x);
        click(m.score_compare_toggle);
        expect(compared()).toEqual([]);
        expect(marks()).toHaveLength(0);
        up("q");
        up("w");
        up("e");
        up("t");
    });

    it("removes each wrong key independently, including rapid retries on the same key", async () => {
        await mount();
        click(m.action_practice);
        down("e");
        for (let i = 0; i < 3; i++) {
            down("w");
            expect(played(74)).not.toBeNull();
            expect(marks()).toHaveLength(2);
            up("w");
            expect(played(74)).toBeNull();
            expect(played(76)).not.toBeNull();
            expect(boxes(ASSISTED_COLOR)).toHaveLength(1);
        }
        up("e");
        expect(marks()).toHaveLength(0);
        expect(boxes(ASSISTED_COLOR)).toHaveLength(0);
    });

    it("ignores input while paused and leaves only practice results on completion", async () => {
        await mount();
        click(m.action_practice);
        playC();
        click(m.action_practice);
        expect(pressed(m.action_practice)).toBe(false);
        down("w");
        expect(marks()).toHaveLength(0);
        up("w");
        click(m.action_practice);
        down("w");
        expect(marks()).toHaveLength(1);
        expect(played(74)?.cx.baseVal.value).toBeGreaterThan(written(0).x);
        up("w");
        expect(marks()).toHaveLength(0);
        for (let i = 0; i < 3; i++) {
            playC();
        }
        await screen.findByText(m.takes_saved());
        expect(marks()).toHaveLength(0);
        expect(boxes(PLAYED_COLOR)).toHaveLength(3);
        expect(boxes(ASSISTED_COLOR)).toHaveLength(1);
    });

    it("lets touch players show the keys and restores both previous display choices when switched off", async () => {
        testPrefsStore.save({ ...testPrefsStore.load(), highway: true });
        await mount();
        click(m.action_practice);
        expect(screen.queryByLabelText(m.highway_label())).toBeNull();
        click(m.action_show_keyboard);
        const slip = screen.getByLabelText("D 5");
        fireEvent.pointerDown(slip);
        expect(hint()?.textContent).toContain(m.pitch_hint_other());
        expect(played(74)).not.toBeNull();
        fireEvent.pointerUp(slip);
        expect(marks()).toHaveLength(0);
        const key = screen.getByLabelText("C 5");
        fireEvent.pointerDown(key);
        fireEvent.pointerUp(key);
        expect(marks()).toHaveLength(0);
        down("w");
        expect(marks()).toHaveLength(1);

        click(m.score_compare_toggle);
        expect(marks()).toHaveLength(0);
        up("w");
        expect(screen.getByLabelText(m.highway_label())).toBeTruthy();
        expect(screen.getByLabelText("C 5")).toBeTruthy();
        click(m.action_hide_keyboard);
        click(m.score_compare_toggle);
        expect(screen.queryByLabelText(m.highway_label())).toBeNull();
        expect(marks()).toHaveLength(0);
        click(m.action_show_keyboard);
        click(m.score_compare_toggle);
        expect(screen.queryByLabelText("C 5")).toBeNull();
        expect(screen.getByLabelText(m.highway_label())).toBeTruthy();
    });

    it("marks the open beat in Keep up even though the cursor has already advanced", async () => {
        const scheduler = fakeScheduler();
        await mount(scheduler, twoTriads);
        choose(m.run_pace_label, m.keep_up_toggle);
        click(m.action_practice);
        playC();
        expect(marks()).toHaveLength(0);
        // Four count-in beats at 120 bpm. No guide note belongs in the trail.
        await advanceScheduler(scheduler, 2000);
        expect(marks()).toHaveLength(0);
        expect(hint()).toBeNull();
        down("q");
        expect(compared()).toEqual([72]);
        down("w");
        expect(hint()?.textContent).toContain("D5 → E5");
        expect(compared()).toEqual([72]);
        expect(boxes(PLAYED_COLOR)).toHaveLength(1);
        expect(boxes(ASSISTED_COLOR)).toHaveLength(1);
        const c = comparedC();
        expect(c.x + c.width / 2).toBeCloseTo(written(0).x);
        expect(played(74)?.cy.baseVal.value).toBeCloseTo(c.y + c.height / 2 - 5);
        up("w");
        expect(marks()).toHaveLength(0);
        expect(compared()).toEqual([72]);
        up("q");
        down("e");
        expect(compared()).toEqual([72, 76]);
        down("t");
        expect(compared()).toEqual([]);
        up("e");
        up("t");
        expect(boxes(PLAYED_COLOR)).toHaveLength(1);
        expect(boxes(ASSISTED_COLOR)).toHaveLength(0);
        click(m.action_practice);
        down("w");
        expect(marks()).toHaveLength(0);
        up("w");
    });
});
