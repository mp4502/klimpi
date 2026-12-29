// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildScore } from "../../../core/musicxmlBuild";
import { browserStore } from "../../adapters/browserStore";
import { fakeMidi, fakeMidiInput } from "../../adapters/fakeMidi";
import { MidiProvider } from "../../contexts/midi";
import { ServicesProvider } from "../../contexts/services";
import { m } from "../../paraglide/messages.js";
import { createTakesStore } from "../../stores/takesStore";
import { advanceScheduler } from "../../testing/advanceScheduler";
import { choose, pressed, reveal, switchOn, toggle } from "../../testing/controls";
import { fakeScheduler } from "../../testing/fakeScheduler";
import { testPrefsStore } from "../../testing/stores";
import { ScoreViewer } from "./scoreViewer";

const pitch = (step: string, octave = 5) => ({ step, octave, alter: 0 });
const c = { pitch: pitch("C"), value: "quarter" as const };
const d = { ...c, pitch: pitch("D") };
const quarters = buildScore({
    title: "Four beats",
    beatsPerBar: 4,
    fifths: 0,
    treble: [c, d, c, d],
});

async function mount(xml = quarters, id = "timing", midi = fakeMidi()) {
    const scheduler = fakeScheduler();
    vi.spyOn(Element.prototype, "requestFullscreen").mockResolvedValue(undefined);
    render(
        <MemoryRouter>
            <ServicesProvider services={{ midi, scheduler }}>
                <MidiProvider>
                    <ScoreViewer
                        id={id}
                        xml={xml}
                        title="Timing"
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

    const advance = async (ms = 0) => {
        await advanceScheduler(scheduler, ms);
        act(() => scheduler.runFrames());
    };
    const key = (key: string, down = true) => {
        const event = new KeyboardEvent(down ? "keydown" : "keyup", {
            key,
            code: `Key${key.toUpperCase()}`,
        });
        Object.defineProperty(event, "timeStamp", { value: scheduler.now() });
        fireEvent(window, event);
    };
    const play = (letter: string) => {
        key(letter);
        key(letter, false);
    };
    return { advance, key, play };
}

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
});

function click(label: () => string) {
    fireEvent.click(screen.getByRole("button", { name: label() }));
}

const majorDots = () => [
    ...document.querySelectorAll<SVGCircleElement>('circle[data-beat]:not([data-beat="division"])'),
];
const ratings = () => majorDots().map((dot) => dot.getAttribute("data-timing"));
const moving = () => document.querySelectorAll("[data-beat][transform]");

describe("saved score guides", () => {
    it("restores the guides and touch keyboard on another piece, including quick changes", async () => {
        await mount();
        toggle(m.score_compare_toggle);
        toggle(m.beat_dots_toggle);
        toggle(m.hold_bars_toggle);
        click(m.action_practice);
        expect(screen.queryByLabelText("C 5")).toBeNull();
        click(m.action_show_keyboard);
        expect(testPrefsStore.load().scoreComparison).toBe("keys");
        cleanup();
        vi.restoreAllMocks();

        const { advance } = await mount(quarters, "another-piece");
        await advance();
        expect(switchOn(m.score_compare_toggle)).toBe(true);
        expect(switchOn(m.action_show_keyboard)).toBe(true);
        expect(majorDots()).toHaveLength(4);
        expect(document.querySelectorAll("[data-hold-pitch]")).toHaveLength(4);
        click(m.action_practice);
        expect(pressed(m.score_compare_toggle)).toBe(true);
        expect(screen.getByLabelText("C 5")).toBeTruthy();
        click(m.action_hide_keyboard);
        expect(testPrefsStore.load().scoreComparison).toBe("staff");
        click(m.score_compare_toggle);
        expect(testPrefsStore.load()).toMatchObject({
            scoreComparison: "off",
            beatDots: true,
            holdBars: true,
            highway: true,
        });
    });

    it("pauses the saved layout for a cold read or hidden notes without losing it", async () => {
        const saved = { scoreComparison: "keys" as const, beatDots: true, holdBars: true };
        testPrefsStore.save({ ...testPrefsStore.load(), ...saved });
        const { advance } = await mount();
        reveal(m.run_group_sheet_title);
        for (const mode of [m.sight_read, m.hidden_notes_toggle]) {
            toggle(mode);
            await advance();
            for (const label of [m.score_compare_toggle, m.beat_dots_toggle, m.hold_bars_toggle]) {
                expect(switchOn(label)).toBe(false);
                const field = screen.getByRole<HTMLButtonElement>("switch", { name: label() });
                expect(field.disabled).toBe(true);
            }
            expect(testPrefsStore.load()).toMatchObject(saved);
            toggle(mode);
            await advance();
            expect(switchOn(m.score_compare_toggle)).toBe(true);
            expect(switchOn(m.action_show_keyboard)).toBe(true);
            expect(switchOn(m.beat_dots_toggle)).toBe(true);
            expect(switchOn(m.hold_bars_toggle)).toBe(true);
        }
    });
});

describe("personal bar heat", () => {
    const heat = (bar: number) =>
        document.querySelector<SVGRectElement>(`rect[data-practice-bar="${bar}"]`);
    const level = (bar: number) => heat(bar)?.getAttribute("data-heat");
    const twoBars = buildScore({
        title: "One slip",
        beatsPerBar: 4,
        fifths: 0,
        treble: [c, c, c, c, d, d, d, d],
    });

    it("remembers only the missed bar and fades it after clean laps on the same score", async () => {
        const { play } = await mount(twoBars);
        click(m.action_practice);
        for (const key of "qqqqttwwww") play(key);
        await expect.poll(() => level(2)).toBe("2");
        expect(heat(1)).toBeNull();
        expect(heat(2)?.getAttribute("pointer-events")).toBe("none");
        expect(screen.getByRole("button", { name: m.retry_bar({ bar: 2 }) })).toBeTruthy();
        cleanup();
        vi.restoreAllMocks();
        const again = await mount(twoBars);
        await expect.poll(() => level(2)).toBe("2");
        toggle(m.practice_heat_toggle);
        expect(heat(2)).toBeNull();
        toggle(m.practice_heat_toggle);
        expect(level(2)).toBe("2");
        reveal(m.run_group_sheet_title);
        toggle(m.sight_read);
        expect(heat(2)).toBeNull();
        toggle(m.sight_read);
        await expect.poll(() => level(2)).toBe("2");
        // Stay on the staff during the lap instead of switching to the highway.
        toggle(m.score_compare_toggle);
        toggle(m.loop_section);
        fireEvent.change(screen.getByLabelText(m.loop_from()), { target: { value: "2" } });
        click(m.action_practice);
        for (const key of "twwww") again.play(key);
        await expect.poll(() => level(2)).toBe("4");
        const darker = Number(heat(2)?.getAttribute("fill-opacity"));
        for (const key of "wwww") again.play(key);
        await expect.poll(() => level(2)).toBe("2");
        expect(Number(heat(2)?.getAttribute("fill-opacity"))).toBeLessThan(darker);
        for (const key of "wwwwwwww") again.play(key);
        await expect.poll(() => heat(2)).toBeNull();
        expect(document.querySelector(".klimpi-bar-selection")).toBeTruthy();
    });

    it("waits for Keep up's last late window and counts corrected wrong notes", async () => {
        const { advance, play } = await mount();
        choose(m.run_pace_label, m.keep_up_toggle);
        click(m.action_practice);
        await advance(2000);
        play("t");
        for (const letter of "qwqw") {
            play(letter);
            await advance(500);
        }
        expect(heat(1)).toBeNull();
        await advance(110);
        await expect.poll(() => level(1)).toBe("2");
    });
});

describe("tempo trainer", () => {
    const check = (tempo: number, count: number) => {
        expect(screen.getAllByText(m.home_bpm({ tempo })).length).toBeGreaterThan(0);
        expect(screen.getAllByText(m.tempo_trainer_progress({ count })).length).toBeGreaterThan(0);
    };

    it("raises the next run after two whole pieces, preserving the take under the final held key", async () => {
        const { advance, key, play } = await mount();
        toggle(m.tempo_trainer);
        click(m.action_practice);
        for (const note of "qwqw") play(note);
        await advance();
        check(120, 1);
        click(m.action_practice);
        for (const note of "qwq") play(note);
        key("w");
        check(125, 0);
        key("w", false);
        await advance();
        check(125, 0);
        const takes = createTakesStore(browserStore).list("timing");
        expect(takes.map((take) => take.composition.tempo)).toEqual([120, 120]);
        click(m.action_practice);
        check(125, 0);
    });

    it("does not count a resumed tail or a forgiving skip as a complete clean run", async () => {
        const { play, advance } = await mount();
        toggle(m.tempo_trainer);
        toggle(m.score_compare_toggle);
        click(m.action_practice);
        for (const note of "qwqw") play(note);
        await advance();
        check(120, 1);
        click(m.action_practice);
        play("q");
        click(m.action_practice);
        check(120, 0);
        click(m.action_practice);
        for (const note of "wqw") play(note);
        await advance();
        check(120, 0);
        click(m.action_practice);
        play("w"); // Forgiving mode skips the opening C.
        expect(document.querySelector("[data-pitch-hint]")).toBeNull();
        play("q");
        play("w");
        await advance();
        check(120, 0);
        await expect
            .poll(() =>
                document.querySelector('[data-practice-bar="1"]')?.getAttribute("data-heat"),
            )
            .toBe("2");
    });

    it("ignores Listen laps and restarts the count after a corrected slip or a dial adjustment", async () => {
        const twoBars = buildScore({
            title: "Two bars",
            beatsPerBar: 4,
            fifths: 0,
            treble: [c, c, c, c, d, d, d, d],
        });
        const { play, advance } = await mount(twoBars);
        toggle(m.tempo_trainer);
        toggle(m.loop_section);
        fireEvent.change(screen.getByLabelText(m.loop_from()), { target: { value: "2" } });
        click(m.action_listen);
        await advance(5000);
        click(m.action_practice);
        check(120, 0);
        const lap = () => {
            for (let i = 0; i < 4; i++) play("w");
        };
        lap();
        check(120, 1);
        play("t");
        check(120, 0);
        lap();
        check(120, 0);
        lap();
        check(120, 1);
        lap();
        check(125, 0);
        lap();
        check(125, 1);
        play("w");
        click(m.scores_tempo);
        fireEvent.change(screen.getByRole("slider", { name: m.scores_tempo() }), {
            target: { value: "105" },
        });
        for (const note of "www") play(note);
        check(105, 0);
        lap();
        check(105, 1);
        lap();
        check(110, 0);
    });

    it("attributes a corrected slip in the final late window to the last bar", async () => {
        const { advance, play } = await mount();
        toggle(m.tempo_trainer);
        toggle(m.score_compare_toggle);
        choose(m.run_pace_label, m.keep_up_toggle);
        const lastWindow = async () => {
            click(m.action_practice);
            await advance(2000);
            for (const note of "qwq") {
                play(note);
                await advance(500);
            }
            // The last beat has ended. Its 100 ms grace period still accepts keys.
            await advance(530);
        };
        await lastWindow();
        play("w");
        play("w"); // Repeating a correct key is harmless.
        await advance(80);
        check(120, 1);
        await lastWindow();
        play("t");
        expect(document.querySelector("[data-pitch-hint]")?.textContent).toContain("G5 → D5");
        check(120, 0);
        play("w");
        expect(document.querySelector("[data-pitch-hint]")).toBeNull();
        await advance(80);
        check(120, 0);
        await expect
            .poll(() =>
                document.querySelector('[data-practice-bar="1"]')?.getAttribute("data-heat"),
            )
            .toBe("2");
    });

    it("waits for the late window in Keep up, rejecting missed and corrected beats", async () => {
        const { advance, play } = await mount();
        toggle(m.tempo_trainer);
        choose(m.run_pace_label, m.keep_up_toggle);
        const pass = async (notes: string, slip = false) => {
            click(m.action_practice);
            await advance(2000);
            if (slip) play("t");
            for (const note of notes) {
                if (note !== "-") play(note);
                await advance(500);
            }
            expect(screen.getAllByText(m.home_bpm({ tempo: 120 })).length).toBeGreaterThan(0);
            await advance(110);
        };
        await pass("qwqw");
        check(120, 1);
        await pass("----");
        check(120, 0);
        expect(document.querySelector("[data-practice-bar]")).toBeNull();
        await pass("q-qw");
        check(120, 0);
        await pass("qwqw", true);
        check(120, 0);
        await pass("qwqw");
        check(120, 1);
        await pass("qwqw");
        check(125, 0);
    });
});

describe("beat dots on the engraved page", () => {
    it("keeps one row above the music, independent of comparison and the saved highway", async () => {
        const { advance } = await mount();
        expect(majorDots()).toHaveLength(0);
        toggle(m.beat_dots_toggle);
        await advance();
        expect(switchOn(m.score_compare_toggle)).toBe(false);
        expect(testPrefsStore.load().beatDots).toBe(true);
        expect(testPrefsStore.load().highway).toBe(true);
        const dots = majorDots();
        expect(dots.map((d) => d.dataset.beat)).toEqual(["down", "beat", "beat", "beat"]);
        expect(document.querySelectorAll('[data-beat="division"]').length).toBeGreaterThan(0);
        const head = document.querySelector<SVGGraphicsElement>("svg .vf-notehead")!.getBBox();
        expect(dots[0]!.cy.baseVal.value).toBeGreaterThan(7);
        expect(dots[0]!.cy.baseVal.value).toBeLessThan(head.y);
        expect(Math.abs(dots[0]!.cx.baseVal.value - head.x - head.width / 2)).toBeLessThan(4);
        toggle(m.score_compare_toggle);
        toggle(m.beat_dots_toggle);
        await advance();
        expect(majorDots()).toHaveLength(0);
        expect(switchOn(m.score_compare_toggle)).toBe(true);
    });

    it("suspends the aid during sight-reading and restores the saved choice", async () => {
        const { advance } = await mount();
        toggle(m.beat_dots_toggle);
        await advance();
        toggle(m.sight_read);
        await advance();
        expect(majorDots()).toHaveLength(0);
        expect(switchOn(m.beat_dots_toggle)).toBe(false);
        expect(testPrefsStore.load().beatDots).toBe(true);
        toggle(m.sight_read);
        await advance();
        expect(majorDots()).toHaveLength(4);
    });

    it("rates only played positions and clears a pass on restart", async () => {
        const { advance, play } = await mount();
        toggle(m.beat_dots_toggle);
        await advance();
        click(m.action_practice);
        play("q");
        await advance(500);
        play("w");
        await advance(700);
        play("q");
        expect(ratings()).toEqual([null, "steady", "near", null]);
        click(m.action_restart);
        expect(ratings()).toEqual([null, null, null, null]);
        await advance();
        expect(moving()).toHaveLength(0);
    });

    it("follows Listen without recording attacks", async () => {
        const { advance } = await mount();
        toggle(m.beat_dots_toggle);
        await advance();
        click(m.action_listen);
        await advance(260);
        expect(moving().length).toBeGreaterThan(0);
        await advance(2200);
        expect(moving()).toHaveLength(0);
        expect(ratings()).toEqual([null, null, null, null]);
    });

    it("keeps the previous and upcoming targets during Keep up's overlapping windows", async () => {
        const { advance, play } = await mount();
        toggle(m.beat_dots_toggle);
        toggle(m.score_compare_toggle);
        await advance();
        choose(m.run_pace_label, m.keep_up_toggle);
        click(m.action_practice);
        play("q");
        await advance(2450);
        play("w");
        expect(ratings()).toEqual([null, "steady", null, null]);
        expect(document.querySelector("[data-pitch-hint]")).toBeNull();
        await advance(100);
        play("q");
        // D is 50 ms early. C is 550 ms after the previous beat opened,
        // still in its late window, but more than a whole beat out.
        expect(ratings()).toEqual(["far", "steady", null, null]);
        expect(document.querySelector("[data-pitch-hint]")).toBeNull();
        play("t");
        expect(document.querySelector("[data-pitch-hint]")?.textContent).toContain("G5 → D5");
    });
});

const bar = (pitch: number, index = 0) =>
    document.querySelectorAll<SVGGElement>(`[data-hold-pitch="${pitch}"]`)[index]!;
const hold = (pitch: number, index = 0) => bar(pitch, index).getAttribute("data-hold");
const ends = (pitch: number, index = 0) => {
    const mark = bar(pitch, index);
    return [mark.getAttribute("data-hold-start"), mark.getAttribute("data-hold-end")];
};
const interval = (pitch: number) => {
    const stops = bar(pitch).querySelectorAll("stop");
    return [stops[1]!.offset.baseVal, stops[2]!.offset.baseVal] as const;
};
const progress = (pitch: number) => interval(pitch)[1];
const bass = { pitch: pitch("C", 4), value: "half" as const };

describe("key duration on the score", () => {
    it("keeps both target ticks fixed while the played interval moves along a single bar", async () => {
        const { advance, key } = await mount();
        toggle(m.hold_bars_toggle);
        await advance();
        click(m.action_practice);
        const strip = bar(74);
        expect(strip.querySelectorAll("rect")).toHaveLength(1);
        expect(strip.querySelector("path, circle, polygon")).toBeNull();
        const track = strip.querySelector("rect")!;
        const guides = [...strip.querySelectorAll("line")];
        expect(guides).toHaveLength(2);
        const positions = () =>
            guides.map((tick) => tick.x1.baseVal.value / track.width.baseVal.value);
        const targets = positions();
        expect(targets[0]).toBeCloseTo(0.2);
        expect(targets[1]).toBeCloseTo(0.8);
        const ink = () => guides.map((tick) => tick.getAttribute("stroke"));
        const idle = ink();
        expect(strip.querySelector("linearGradient")).toBeNull();

        key("q");
        await advance(500);
        key("q", false);
        expect(interval(72)[0]).toBeCloseTo(targets[0]!);
        expect(interval(72)[1]).toBeCloseTo(targets[1]!);
        await advance(150);
        key("w");
        expect(positions()).toEqual(targets);
        expect(ink()).toEqual(["var(--score-long)", idle[1]]);
        await advance(350);
        expect(ends(74)).toEqual(["late", null]);
        expect(ink()[1]).toBe(idle[1]);
        const live = interval(74);
        expect(live[0]).toBeCloseTo(0.38);
        expect(live[1]).toBeCloseTo(targets[1]!);
        key("w", false);
        expect(interval(74)).toEqual(live);
        expect(ink()).toEqual(["var(--score-long)", "var(--score-played)"]);
        expect(positions()).toEqual(targets);
        expect([...strip.querySelectorAll("line")]).toEqual(guides);

        click(m.action_restart);
        expect(ink()).toEqual(idle);
        expect(positions()).toEqual(targets);
        expect(strip.querySelector("linearGradient")).toBeNull();
    });

    it("shows a press before the first tick and a lift past the second on the same scale", async () => {
        const { advance, key } = await mount();
        toggle(m.hold_bars_toggle);
        await advance();
        click(m.action_practice);
        key("q");
        await advance(250);
        key("q", false);
        await advance(125);
        key("w");
        await advance(750);
        key("w", false);
        expect(ends(74)).toEqual(["early", "late"]);
        expect(interval(74)[0]).toBeCloseTo(0.05);
        expect(interval(74)[1]).toBeCloseTo(0.95);
        expect(interval(72)[1]).toBeCloseTo(0.5);
    });

    it("drains the piano key at the same written end as its bar after a late attack", async () => {
        testPrefsStore.save({
            ...testPrefsStore.load(),
            noteHints: "always",
            scoreComparison: "keys",
            holdBars: true,
        });
        const { advance, key } = await mount();
        await advance();
        click(m.action_practice);
        const fill = () =>
            screen.getByLabelText("D 5").querySelector<HTMLElement>("span[style*=height]");
        key("q");
        await advance(500);
        key("q", false);
        await advance(170);
        key("w");
        expect(ends(74)).toEqual(["late", null]);
        expect(fill()?.style.height).toBe("66%");
        await advance(330);
        expect(hold(74)).toBe("ready");
        expect(fill()).toBeNull();
        key("w", false);
        expect(ends(74)).toEqual(["late", "on-time"]);
    });

    it("uses the physical MIDI key up even while the sustain pedal stays down", async () => {
        const input = fakeMidiInput();
        const { advance } = await mount(
            quarters,
            "pedal",
            fakeMidi({ inputs: [input], permission: "granted" }),
        );
        toggle(m.hold_bars_toggle);
        await advance();
        click(m.action_practice);
        act(() => input.emit([0xb0, 64, 127], 0));
        act(() => input.emit([0x90, 72, 85], 0));
        expect(ends(72)).toEqual(["on-time", null]);
        await advance(300);
        act(() => input.emit([0x80, 72, 0], 300));
        expect(ends(72)).toEqual(["on-time", "early"]);
        await advance(500);
        act(() => input.emit([0xb0, 64, 0], 800));
        expect(ends(72)).toEqual(["on-time", "early"]);
    });

    it("separates a late attack from its release even with the beat dots off", async () => {
        const { advance, key } = await mount();
        toggle(m.hold_bars_toggle);
        await advance();
        click(m.action_practice);
        key("q");
        await advance(500);
        key("q", false);
        expect(ends(72)).toEqual(["on-time", "on-time"]);
        await advance(170);
        key("w");
        expect(ends(74)).toEqual(["late", null]);
        await advance(330);
        expect(hold(74)).toBe("ready");
        expect(ends(74)).toEqual(["late", null]);
        key("w", false);
        expect(ends(74)).toEqual(["late", "on-time"]);
        expect(majorDots()).toHaveLength(0);
        click(m.action_restart);
        expect(ends(74)).toEqual([null, null]);
    });

    it("keeps the release on the clock when both ends shift by the same amount", async () => {
        const { advance, key } = await mount();
        toggle(m.hold_bars_toggle);
        choose(m.run_pace_label, m.keep_up_toggle);
        await advance();
        click(m.action_practice);
        await advance(2170);
        key("q");
        await advance(500);
        key("q", false);
        expect(ends(72)).toEqual(["late", "late"]);
        key("w");
        await advance(330);
        key("w", false);
        expect(ends(74)).toEqual(["late", "on-time"]);
        expect(ends(72)).toEqual(["late", "late"]);
    });

    it("judges an early eighth against its own beat and its written end", async () => {
        const { advance, key } = await mount(
            buildScore({
                title: "Shorter beat",
                beatsPerBar: 4,
                fifths: 0,
                treble: [c, { ...d, value: "eighth" }, { ...c, value: "eighth" }, c, d],
            }),
        );
        toggle(m.hold_bars_toggle);
        toggle(m.beat_dots_toggle);
        choose(m.run_pace_label, m.keep_up_toggle);
        await advance();
        click(m.action_practice);
        await advance(2425);
        key("w");
        expect(ends(74)).toEqual(["early", null]);
        expect(ratings()[1]).toBe("near");
        await advance(325);
        key("w", false);
        expect(ends(74)).toEqual(["early", "on-time"]);
    });

    it("shows the release cue without an animated fill or wave under reduced motion", async () => {
        const matchMedia = window.matchMedia.bind(window);
        vi.spyOn(window, "matchMedia").mockImplementation((query) =>
            matchMedia(query === "(prefers-reduced-motion: reduce)" ? "all" : query),
        );
        const { advance, key } = await mount();
        toggle(m.beat_dots_toggle);
        toggle(m.hold_bars_toggle);
        await advance();
        click(m.action_practice);
        key("q");
        const initial = progress(72);
        await advance(320);
        expect(hold(72)).toBe("holding");
        expect(progress(72)).toBe(initial);
        expect(moving()).toHaveLength(0);
        await advance(100);
        expect(hold(72)).toBe("ready");
        expect(ends(72)).toEqual(["on-time", null]);
        const ready = progress(72);
        expect(ready).toBeGreaterThan(initial);
        await advance(150);
        expect(progress(72)).toBe(ready);
        await advance(50);
        expect(hold(72)).toBe("long");
        expect(progress(72)).toBeGreaterThan(ready);
        expect(ends(72)).toEqual(["on-time", null]);
        const lift = bar(72).querySelectorAll("line")[1]!;
        expect(lift.getAttribute("stroke")).toBe("var(--score-ink)");
        expect(getComputedStyle(lift).opacity).toBe("1");
        key("q", false);
        expect(hold(72)).toBe("long");
        expect(ends(72)).toEqual(["on-time", "late"]);
        expect(lift.getAttribute("stroke")).toBe("var(--score-long)");
        expect(progress(72)).toBeCloseTo(0.2 + (620 / 500) * 0.6);
    });

    it("keeps an early left-hand release separate from an on-time right-hand beat", async () => {
        const xml = buildScore({
            title: "Hands together",
            fifths: 0,
            beatsPerBar: 4,
            treble: [c, d, c, d],
            bass: [bass, bass],
        });
        const { advance, key } = await mount(xml);
        toggle(m.hold_bars_toggle);
        toggle(m.beat_dots_toggle);
        toggle(m.score_compare_toggle);
        await advance();
        expect(document.querySelectorAll("[data-hold-pitch]")).toHaveLength(6);
        expect(majorDots()).toHaveLength(4);
        expect(bar(60).getBoundingClientRect().top).toBeGreaterThan(
            bar(72).getBoundingClientRect().bottom,
        );
        expect(bar(72).getBoundingClientRect().top).toBeGreaterThan(
            majorDots()[0]!.getBoundingClientRect().bottom,
        );
        click(m.action_practice);
        key("z");
        key("q");
        await advance(240);
        expect(hold(60)).toBe("holding");
        const initial = progress(60);
        await advance(260);
        expect(progress(60)).toBeGreaterThan(initial);
        key("z", false);
        key("q", false);
        key("w");
        expect(hold(60)).toBe("short");
        expect(hold(72)).toBe("ready");
        expect(hold(74)).toBe("holding");
        expect(ends(60)).toEqual(["on-time", "early"]);
        expect(ends(72)).toEqual(["on-time", "on-time"]);
        expect(ends(74)).toEqual(["on-time", null]);
        expect(ratings()).toEqual([null, "steady", null, null]);
        await advance(700);
        key("w", false);
        expect(hold(74)).toBe("long");
        expect(hold(60)).toBe("short");
        expect(ratings()[1]).toBe("steady");
    });

    it("uses the same beat for a spread chord but judges each finger through the last key-up", async () => {
        const xml = buildScore({
            title: "One chord",
            beatsPerBar: 2,
            fifths: 0,
            treble: [{ ...c, value: "half", with: [pitch("E"), pitch("G")] }],
        });
        const { advance, key } = await mount(xml);
        toggle(m.hold_bars_toggle);
        await advance();
        expect(majorDots()).toHaveLength(0);
        expect(bar(79).getBoundingClientRect().top).toBeLessThan(
            bar(72).getBoundingClientRect().top,
        );
        click(m.action_practice);
        key("q");
        await advance(350);
        key("q", false);
        expect(hold(72)).toBe("short");
        key("e");
        await advance(300);
        key("t");
        await advance(350);
        key("e", false);
        expect(ends(72)).toEqual(["on-time", "early"]);
        expect(ends(76)).toEqual(["late", "on-time"]);
        expect(ends(79)).toEqual(["late", null]);
        await advance(650);
        key("t", false);
        // G was held for the exact written second, but both edges were 650 ms late.
        expect(ends(79)).toEqual(["late", "late"]);
        expect([hold(72), hold(76), hold(79)]).toEqual(["short", "ready", "long"]);
    });

    it("drops unfinished keys on stop, restart and blur", async () => {
        const { advance, key } = await mount();
        toggle(m.hold_bars_toggle);
        await advance();
        click(m.action_practice);
        key("q");
        await advance(100);
        act(() => window.dispatchEvent(new Event("blur")));
        expect(hold(72)).toBeNull();
        expect(ends(72)).toEqual([null, null]);
        key("w");
        expect(hold(74)).toBe("holding");
        click(m.action_restart);
        key("w", false);
        expect(hold(74)).toBeNull();
        key("q");
        click(m.action_practice);
        key("q", false);
        expect(hold(72)).toBeNull();
    });

    it("preserves the fill and waits for the real release after a Keep up run ends", async () => {
        const xml = buildScore({ title: "Tail", beatsPerBar: 4, fifths: 0, treble: [c, d, c, d] });
        const { advance, key } = await mount(xml);
        toggle(m.hold_bars_toggle);
        await advance();
        choose(m.run_pace_label, m.keep_up_toggle);
        click(m.action_practice);
        await advance(3500);
        key("w");
        await advance(800);
        key("w", false);
        expect(hold(74, 1)).toBe("long");
        expect(ends(74, 1)).toEqual(["on-time", "late"]);
        expect(hold(74)).toBeNull();
    });
});

describe("focusing the next practice run", () => {
    const e = { ...c, pitch: pitch("E") };
    const piece = buildScore({
        title: "Nine bars",
        beatsPerBar: 4,
        fifths: 0,
        treble: [c, c, c, c, c, c, d, e, c].flatMap((note) =>
            [note, note].map((n) => ({ ...n, value: "half" as const })),
        ),
    });

    it("starts the recommended bars immediately and loops back instead of grading again", async () => {
        const { advance, play } = await mount(piece);
        toggle(m.beat_dots_toggle);
        toggle(m.hold_bars_toggle);
        await advance();
        click(m.action_practice);
        for (const bar of ["qq", "qq", "qq", "qq", "qq", "qq", "tww", "tee", "qq"]) {
            for (const letter of bar) {
                play(letter);
                if (letter !== "t") {
                    await advance(1000);
                }
            }
        }
        const label = m.retry_bars({ from: 7, to: 8 });
        const retry = await screen.findByRole("button", { name: label });
        expect(screen.getByText(m.retry_notes_hint())).toBeTruthy();
        fireEvent.click(retry);
        await advance();
        expect(screen.queryByText(label)).toBeNull();
        expect(document.querySelectorAll("[data-hold]")).toHaveLength(0);
        play("w");
        expect(hold(74)).toBe("short");
        expect(hold(72)).toBeNull();
        for (const letter of "wee") {
            play(letter);
        }
        play("w");
        expect(document.querySelectorAll("[data-hold]")).toHaveLength(1);
        expect(hold(74)).toBe("short");
        click(m.action_practice);
        expect(screen.getByLabelText<HTMLInputElement>(m.loop_from()).value).toBe("7");
        expect(screen.getByLabelText<HTMLInputElement>(m.loop_to()).value).toBe("8");
        expect(screen.queryByText(label)).toBeNull();
    });

    it("offers one bar for a sustained slowdown with no wrong keys", async () => {
        const { advance, play } = await mount(piece);
        click(m.action_practice);
        for (const [i, letter] of [...`${"qq".repeat(6)}wweeqq`].entries()) {
            await advance(i === 12 || i === 13 ? 1800 : 1000);
            play(letter);
        }
        const label = m.retry_bar({ bar: 7 });
        await screen.findByRole("button", { name: label });
        expect(screen.getByText(m.retry_pace_hint())).toBeTruthy();
        expect(screen.queryByText(m.retry_notes_hint())).toBeNull();
        choose(m.run_pace_label, m.keep_up_toggle);
        expect(screen.queryByText(label)).toBeNull();
    });

    it("leaves the result alone when the piece went smoothly", async () => {
        const { advance, play } = await mount(piece);
        click(m.action_practice);
        for (const letter of `${"qq".repeat(6)}wweeqq`) {
            play(letter);
            await advance(1000);
        }
        await screen.findByText(m.takes_saved());
        expect(screen.queryByText(m.retry_notes_hint())).toBeNull();
        expect(screen.queryByText(m.retry_pace_hint())).toBeNull();
    });
});
