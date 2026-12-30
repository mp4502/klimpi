// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { todayKey } from "../../core/daily";
import { shiftDay } from "../../core/dateKey";
import { DEFAULT_DRILL, generateDrill } from "../../core/drill";
import type { Hand } from "../../core/matcher";
import { buildScore } from "../../core/musicxmlBuild";
import { readPlanScore } from "../../core/planHands";
import { DEFAULT_PREFS } from "../../core/prefs";
import { fakeAudioEngine } from "../adapters/fakeAudioEngine";
import { fakeMidi, fakeMidiInput, type FakeMidiInput } from "../adapters/fakeMidi";
import { memoryStore } from "../adapters/memoryStore";
import { MidiProvider } from "../contexts/midi";
import { createServices, ServicesProvider } from "../contexts/services";
import { saveUserScore } from "../lib/catalog";
import { m } from "../paraglide/messages.js";
import { chosen, reveal } from "../testing/controls";
import type { Route } from "./+types/play";
import Play from "./play";

afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
});

const id = "planned";
const page = `/en/play/${id}`;
const planBar = () => screen.findByRole("region", { name: m.plan_title() }, { timeout: 30000 });
const practice = () => fireEvent.click(screen.getByRole("button", { name: m.action_practice() }));
const progress = () => screen.getByRole("status", { name: m.plan_title() });

async function expectStep(hand: string, counts: number[], notes = 1) {
    await waitFor(() => {
        const steps = progress();
        expect(steps.querySelector('[aria-current="step"]')?.textContent).toContain(hand);
        expect(
            Array.from(steps.querySelectorAll("li"), (el) => el.lastElementChild?.textContent),
        ).toEqual(counts.map((value) => `${value}/2`));
        // A two-note passage can show 0/2 for both notes and clean runs.
        expect(
            screen.getByRole("progressbar", { name: m.practice_notes_played() }).textContent,
        ).toBe(`0/${notes}`);
    });
}

async function exitPlan() {
    fireEvent.click(screen.getByRole("button", { name: m.action_exit_fullscreen() }));
    await planBar();
}

// One chord with two distinct pitches. Either pitch can finish its own
// hand's run, and neither can finish the last stage alone.
const chord = buildScore({
    title: "Two hands",
    fifths: 0,
    beatsPerBar: 2,
    treble: [{ pitch: { step: "E", octave: 4, alter: 0 }, value: "half" }],
    bass: [{ pitch: { step: "C", octave: 4, alter: 0 }, value: "half" }],
});

// One attack per bar, with a different pitch and hand in each passage.
function passageScore(upper: string, lower?: string) {
    const staff = (keys: string) =>
        Array.from(keys, (step) => ({
            pitch: { step, octave: 4, alter: 0 },
            value: "half" as const,
        }));
    return buildScore({
        title: "Passages",
        fifths: 0,
        beatsPerBar: 2,
        treble: staff(upper),
        bass: lower ? staff(lower) : undefined,
    }).replaceAll(/<pitch><step>-<\/step>.*?<\/pitch>/g, "<rest/>");
}

function Address() {
    return <span data-testid="address">{useLocation().search}</span>;
}

const address = () => screen.getByTestId("address").textContent;

function player(input: FakeMidiInput) {
    let at = 1000;
    return async (...groups: number[][]) => {
        await act(async () => {
            for (const notes of groups) {
                for (const note of notes) input.emit([0x90, note, 80], at);
                for (const note of notes) input.emit([0x80, note, 0], at + 150);
                at += 500;
            }
        });
    };
}

function strike(note: string) {
    const key = screen.getByLabelText(note);
    fireEvent.pointerDown(key);
    fireEvent.pointerUp(key);
}

// MIDI supplies the key times explicitly so rendering speed cannot affect a
// rhythm verdict. Leave the last key down to test the final release as well.
async function playPhrase(
    input: FakeMidiInput,
    times: [number, number, number, number],
    {
        wrong = false,
        beforeRelease,
    }: { wrong?: boolean; beforeRelease?: () => void | Promise<void> } = {},
) {
    if (!screen.queryByRole("status", { name: m.plan_title() })) practice();
    await screen.findByText("0/4");
    const c = 72;
    await act(async () => {
        for (const [i, time] of times.entries()) {
            if (wrong && i === 2) {
                input.emit([0x90, c + 2, 90], time - 200);
                input.emit([0x80, c + 2, 0], time - 100);
            }
            input.emit([0x90, c, 90], time);
            if (i < times.length - 1) input.emit([0x80, c, 0], time + 100);
        }
    });
    await beforeRelease?.();
    await act(async () => input.emit([0x80, c, 0], times[3] + 100));
}

async function openPlan(
    bars: number,
    {
        rests = false,
        music,
        hand,
        melody = false,
        review = false,
        input,
        length = 4,
    }: {
        rests?: boolean;
        music?: string;
        hand?: Hand;
        melody?: boolean;
        review?: boolean;
        input?: FakeMidiInput;
        length?: number;
    } = {},
) {
    vi.spyOn(Element.prototype, "requestFullscreen").mockResolvedValue(undefined);
    const audio = fakeAudioEngine();
    const midi = input ? fakeMidi({ permission: "granted", inputs: [input] }) : fakeMidi();
    const services = createServices({ store: memoryStore(), midi, audio });
    services.prefs.save({ ...DEFAULT_PREFS, keepUp: true, reduction: melody ? "melody" : "" });
    const phrase = generateDrill({ ...DEFAULT_DRILL, bars, low: 72, high: 79 }, () => 0);
    // A written repeat in a one-bar score still asks for one pass of that bar.
    const repeated =
        bars === 1
            ? phrase.replace(
                  "</measure>",
                  '<barline location="right"><repeat direction="backward"/></barline></measure>',
              )
            : phrase;
    const xml =
        music ?? (rests ? repeated.replaceAll(/<pitch>.*?<\/pitch>/g, "<rest/>") : repeated);
    const score = { id, title: "Planned study", ...readPlanScore(services.xml, xml) };
    saveUserScore(services.store, {
        id,
        title: score.title,
        composer: "",
        description: "",
        xml,
        tempo: 180,
        beatsPerBar: music ? 2 : 4,
        bundled: false,
    });
    await services.practicePlan.add([score]);
    if (length !== 4)
        await services.practicePlan.change(services.practicePlan.load()[0]!, todayKey(new Date()), {
            length,
        });
    if (review) {
        const section = {
            on: shiftDay(todayKey(new Date()), -7),
            to: Math.min(length, bars),
            interval: 7,
        };
        services.store.set(
            "klimpi:practice-plan",
            JSON.stringify([{ ...services.practicePlan.load()[0], sections: [section] }]),
        );
    }
    const props = { params: { scoreId: id } } as unknown as Route.ComponentProps;
    const url = `${page}?loop=1-${Math.min(length, bars)}&plan=1${hand ? `&hands=${hand}` : ""}`;
    render(
        <MemoryRouter initialEntries={[url]}>
            <ServicesProvider services={services}>
                <MidiProvider>
                    <Address />
                    <Link to={`${page}?loop=1-1&plan=1&hands=both`}>Reopen</Link>
                    <Link to={`${page}?loop=${bars}-999&plan=1`}>Tail</Link>
                    <Link to={`${page}?plan=1`}>No passage</Link>
                    <Link to={page}>Ordinary</Link>
                    <Play {...props} />
                </MidiProvider>
            </ServicesProvider>
        </MemoryRouter>,
    );
    await planBar();
    return { services, audio };
}

describe("a passage from today's plan", () => {
    it("moves from both hands to the next four bars and on to the short tail in one session", async () => {
        const input = fakeMidiInput();
        const music = passageScore("EEEEFFFF--", "CCCCDDDDGG");
        const { services } = await openPlan(10, { input, music });
        const play = player(input);
        const plan = () => services.practicePlan.load()[0]!;
        const twice = (...keys: number[]) => Array(8).fill(keys);
        practice();
        await expectStep(m.hand_right(), [0, 0, 0], 4);
        const surface = screen.getByRole("button", { name: m.action_exit_fullscreen() });
        await play(...twice(64), ...twice(60), ...twice(60, 64));
        await waitFor(() => expect(address()).toContain("loop=5-8&plan=1&hands=right"));
        await expectStep(m.hand_right(), [0, 0, 0], 4);
        expect(progress().textContent).toContain(m.fingering_bars({ from: 5, to: 8, total: 10 }));
        expect(plan().sections.map((s) => s.to)).toEqual([4]);
        expect(plan().study).toBeUndefined();
        expect(surface.isConnected).toBe(true);
        expect(services.activity.active()).toBe(true);
        await play(...twice(65), ...twice(62), ...twice(62, 65));
        await expectStep(m.hand_left(), [0], 2);
        await waitFor(() => expect(address()).toContain("loop=9-10&plan=1&hands=left"));
        expect(plan().sections.map((s) => s.to)).toEqual([4, 8]);
        await play([67], [67], [67], [67]);
        await screen.findByText(m.plan_done());
        expect(screen.getByText(m.plan_finished())).toBeTruthy();
        expect(plan().sections.map((s) => [s.to, s.interval])).toEqual([
            [4, 7],
            [8, 7],
            [10, 7],
        ]);
        expect(services.activity.active()).toBe(false);
        expect(services.practiceLog.load()[0]?.notes).toBe(52);
        expect(Element.prototype.requestFullscreen).toHaveBeenCalledTimes(1);
    });

    it("keeps early MIDI across a silent stretch and resumes the new hand after a manual exit", async () => {
        const input = fakeMidiInput();
        const music = passageScore("EE----", "----CC");
        const { services } = await openPlan(6, { input, music, length: 2 });
        const play = player(input);
        practice();
        await expectStep(m.hand_right(), [0], 2);
        await play([64], [64], [64], [64], [60], [60]);
        await expectStep(m.hand_left(), [1], 2);
        await exitPlan();
        await waitFor(() => expect(address()).toContain("loop=5-6&plan=1&hands=left"));
        const piece = services.practicePlan.load()[0]!;
        expect(piece.sections.map((s) => [s.to, s.interval])).toEqual([
            [2, 7],
            [4, 0],
        ]);
        expect(piece.study?.rated?.streak).toBe(1);
        expect(screen.getByText(m.plan_streak())).toBeTruthy();
        expect(services.activity.active()).toBe(false);
        practice();
        await expectStep(m.hand_left(), [1], 2);
        await play([60], [60]);
        await screen.findByText(m.plan_done());
        expect(services.practiceLog.load()[0]?.notes).toBe(8);
        expect(services.practicePlan.load()[0]?.sections.at(-1)?.to).toBe(6);
    });

    it("finishes the piece after its last playable bar, undoing trailing rests with it", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(3, { input, music: passageScore("E--"), length: 1 });
        practice();
        await expectStep(m.drill_hands_one(), [0]);
        await player(input)([64], [64]);
        await screen.findByText(m.plan_finished());
        expect(services.practicePlan.load()[0]!.sections.map((s) => s.interval)).toEqual([7, 0, 0]);
        fireEvent.click(screen.getByRole("button", { name: m.plan_undo() }));
        await screen.findByText(m.plan_streak());
        expect(services.practicePlan.load()[0]!.sections).toEqual([]);
        expect(address()).toContain("loop=1-1");
    });

    it("saves the last completed pass after Exit but never turns the page or replays buffered notes", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(2, { input, music: passageScore("EF"), length: 1 });
        const play = player(input);
        practice();
        await expectStep(m.drill_hands_one(), [0]);
        await play([64]);
        await expectStep(m.drill_hands_one(), [1]);
        const gate = Promise.withResolvers<void>();
        const { commit } = services.practicePlan;
        vi.spyOn(services.practicePlan, "commit").mockImplementationOnce(async (...args) => {
            await gate.promise;
            return commit(...args);
        });
        await play([64], [65]);
        await exitPlan();
        await act(async () => gate.resolve());
        await screen.findByText(m.plan_done());
        expect(services.activity.active()).toBe(false);
        expect(services.practiceLog.load()[0]?.notes).toBe(2);
        expect(address()).toContain("loop=1-1");
        const resume = await screen.findByRole("link", {
            name: `${m.plan_revisit()} · ${m.plan_bar({ bar: 2, total: 2 })}`,
        });
        fireEvent.click(resume);
        await screen.findByText(m.plan_clear_hint());
        expect(address()).toContain("loop=2-2");
        expect(Element.prototype.requestFullscreen).toHaveBeenCalledTimes(1);
    });

    it("drops the queued first note when exiting during the next engraving", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(2, { input, music: passageScore("EF"), length: 1 });
        const gate = Promise.withResolvers<void>();
        const { prototype } = (await import("opensheetmusicdisplay")).OpenSheetMusicDisplay;
        const load = prototype.load;
        const held = vi.spyOn(prototype, "load").mockImplementationOnce(async function (
            this: typeof prototype,
            ...args
        ) {
            await gate.promise;
            return load.apply(this, args);
        });
        practice();
        await expectStep(m.drill_hands_one(), [0]);
        await player(input)([64], [64], [65]);
        try {
            await waitFor(() => expect(held).toHaveBeenCalledTimes(1));
            expect(services.activity.active()).toBe(true);
            fireEvent.click(screen.getByRole("button", { name: m.action_exit_fullscreen() }));
        } finally {
            await act(async () => gate.resolve());
        }
        await screen.findByText(m.plan_clear_hint());
        expect(services.activity.active()).toBe(false);
        expect(services.practiceLog.load()[0]?.notes).toBe(2);
        expect(services.practicePlan.load()[0]?.study).toBeUndefined();
        expect(Element.prototype.requestFullscreen).toHaveBeenCalledTimes(1);
    });

    it("keeps the completed bars if the next engraving fails and drops its queued keys", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(2, { input, music: passageScore("EF"), length: 1 });
        const { prototype } = (await import("opensheetmusicdisplay")).OpenSheetMusicDisplay;
        vi.spyOn(prototype, "load").mockRejectedValueOnce(new Error("No engraving"));
        practice();
        await expectStep(m.drill_hands_one(), [0]);
        await player(input)([64], [64], [65]);
        await screen.findByText(m.score_load_error());
        await waitFor(() => expect(services.activity.active()).toBe(false));
        expect(screen.queryByRole("button", { name: m.action_exit_fullscreen() })).toBeNull();
        expect(services.practiceLog.load()[0]?.notes).toBe(2);
        expect(services.practicePlan.load()[0]!.sections.map((s) => s.to)).toEqual([1]);
        expect(services.practicePlan.load()[0]?.study).toBeUndefined();
    });

    it("does not open a stale next passage if a second tab resizes it before the save returns", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(3, { input, music: passageScore("EFG"), length: 1 });
        const play = player(input);
        practice();
        await expectStep(m.drill_hands_one(), [0]);
        await play([64]);
        await expectStep(m.drill_hands_one(), [1]);
        const plan = services.practicePlan;
        const save = plan.commit;
        vi.spyOn(plan, "commit").mockImplementationOnce(async (...args) => {
            const result = await save(...args);
            if (result.status === "saved") {
                await plan.change(result.pieces[0]!, args[1], { length: 2 });
            }
            return result;
        });
        await play([64], [65]);
        await screen.findByText(m.plan_changed());
        expect(address()).toContain("loop=1-1");
        expect(plan.load()[0]?.length).toBe(2);
        expect(plan.load()[0]?.study).toBeUndefined();
        expect(services.practiceLog.load()[0]?.notes).toBe(2);
    });

    it("uses the day of the final lift when a live passage runs past midnight", async () => {
        vi.setSystemTime(new Date(2026, 11, 31, 23, 59));
        const input = fakeMidiInput();
        const { services } = await openPlan(2, { input, music: passageScore("EF"), length: 1 });
        const play = player(input);
        practice();
        await expectStep(m.drill_hands_one(), [0]);
        await play([64]);
        await expectStep(m.drill_hands_one(), [1]);
        await act(async () => input.emit([0x90, 64, 80], 1500));
        vi.setSystemTime(new Date(2027, 0, 1, 0, 1));
        await act(async () => input.emit([0x80, 64, 0], 1650));
        await waitFor(() => expect(address()).toContain("loop=2-2"));
        await expectStep(m.drill_hands_one(), [0]);
        expect(services.practicePlan.load()[0]?.sections[0]?.on).toBe("2027-01-01");
        await exitPlan();
    });

    it("does not continue from a scheduled review into unplayed bars", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(2, {
            input,
            music: passageScore("EF"),
            length: 1,
            review: true,
        });
        practice();
        await screen.findByText("0/1");
        await player(input)([64], [65]);
        await screen.findByText(m.plan_done_review());
        expect(services.practicePlan.load()[0]?.study).toBeUndefined();
        expect(services.practiceLog.load()[0]?.notes).toBe(1);
        expect(address()).toContain("loop=1-1");
    });

    it("restarts four bars after a slip, keeps the first clean pass and stops after the second", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(4, { input });
        practice();
        const pass = async (offset: number, wrong = false) => {
            await screen.findByText("0/16");
            await act(async () => {
                for (let i = 0; i < 16; i++) {
                    const at = offset + 500 * i;
                    if (wrong && i === 2) {
                        input.emit([0x90, 74, 80], at - 200);
                        input.emit([0x80, 74, 0], at - 100);
                    }
                    input.emit([0x90, 72, 80], at);
                    input.emit([0x80, 72, 0], at + 150);
                }
            });
        };
        await pass(1000, true);
        await waitFor(() =>
            expect(services.practicePlan.load()[0]?.study?.rated?.passed).toBe(false),
        );
        expect(screen.getByRole("button", { name: m.action_exit_fullscreen() })).toBeTruthy();
        await pass(9000);
        await waitFor(() => expect(services.practicePlan.load()[0]?.study?.rated?.streak).toBe(1));
        await pass(17000);
        await screen.findByText(m.plan_done());
        expect(services.practiceLog.load()[0]?.notes).toBe(48);
        expect(services.takes.list(id)).toEqual([]);
        expect(Element.prototype.requestFullscreen).toHaveBeenCalledTimes(1);
    });

    it("keeps the next note when MIDI releases and strikes again before a save settles", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(1, { input });
        practice();
        await screen.findByText("0/4");
        await act(async () => {
            for (let n = 0; n < 8; n++) {
                input.emit([0x90, 72, 80], 1000 + n * 500);
                input.emit([0x80, 72, 0], 1100 + n * 500);
            }
        });
        await screen.findByText(m.plan_done());
        expect(services.practiceLog.load()[0]?.notes).toBe(8);
    });

    it("uses the current hand for every step in a single burst of MIDI input", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(1, { input, music: chord });
        practice();
        await expectStep(m.hand_right(), [0, 0, 0]);
        await act(async () => {
            const passes = [[64], [64], [60], [60], [64, 60], [60, 64]];
            for (const [i, notes] of passes.entries()) {
                for (const note of notes) input.emit([0x90, note, 80], 1000 + i * 500);
                for (const note of notes) input.emit([0x80, note, 0], 1300 + i * 500);
            }
        });
        await screen.findByText(m.plan_done());
        expect(services.practiceLog.load()[0]?.notes).toBe(6);
        expect(services.practicePlan.load()[0]?.sections[0]?.hands).toEqual([
            "right",
            "left",
            "both",
        ]);
    });

    it("keeps the app busy while saving but an exit cancels the next pass and any buffered keys", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(1, { input });
        const gate = Promise.withResolvers<void>();
        const plan = services.practicePlan;
        const save = plan.commit;
        const commit = vi.spyOn(plan, "commit").mockImplementationOnce(async (...args) => {
            await gate.promise;
            return save(...args);
        });
        await playPhrase(input, [1000, 1500, 2000, 2500]);
        expect(commit).toHaveBeenCalledTimes(1);
        expect(services.activity.active()).toBe(true);
        await act(async () => {
            input.emit([0x90, 72, 80], 3000);
            input.emit([0x80, 72, 0], 3100);
        });
        await exitPlan();
        await act(async () => gate.resolve());
        await screen.findByText(m.plan_streak());
        expect(services.activity.active()).toBe(false);
        expect(screen.queryByRole("status", { name: m.plan_title() })).toBeNull();
        practice();
        await expectStep(m.drill_hands_one(), [1], 4);
        await exitPlan();
        expect(services.practiceLog.load()[0]?.notes).toBe(4);
        expect(commit).toHaveBeenCalledTimes(1);
    });

    it("stops without advancing on a failed save and retries that result only", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(1, { input });
        const plan = services.practicePlan;
        const commit = vi.spyOn(plan, "commit").mockResolvedValueOnce({ status: "failed" });
        await playPhrase(input, [1000, 1500, 2000, 2500]);
        await screen.findByText(m.storage_write_failed());
        expect(plan.load()[0]?.study).toBeUndefined();
        fireEvent.click(screen.getByRole("button", { name: m.play_retry() }));
        await screen.findByText(m.plan_streak());
        expect(commit).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole("status", { name: m.plan_title() })).toBeNull();
        expect(services.practiceLog.load()[0]?.notes).toBe(4);
    });

    it("aborts on a keyboard blur instead of rating the last held note", async () => {
        const { services } = await openPlan(1, { music: chord });
        practice();
        await expectStep(m.hand_right(), [0, 0, 0]);
        fireEvent.keyDown(window, { key: "c", code: "KeyC" });
        await screen.findByText("1/1");
        fireEvent(window, new Event("blur"));
        await planBar();
        expect(services.practicePlan.load()[0]?.study).toBeUndefined();
    });

    it("keeps the MIDI piano active on blur but ignores an all-notes-off as a final lift", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(1, { input });
        const commit = vi.spyOn(services.practicePlan, "commit");
        await playPhrase(input, [1000, 1500, 2000, 2500], {
            beforeRelease() {
                fireEvent(window, new Event("blur"));
                expect(commit).not.toHaveBeenCalled();
            },
        });
        await expectStep(m.drill_hands_one(), [1], 4);
        await playPhrase(input, [3000, 3500, 4000, 4500], {
            beforeRelease() {
                act(() => input.emit([0xb0, 123, 0], 4550));
            },
        });
        expect(commit).toHaveBeenCalledTimes(1);
        await planBar();
        expect(services.practicePlan.load()[0]?.sections).toHaveLength(0);
    });

    it("keeps a due review to a single performance even when the first pass is difficult", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(1, { input, review: true });
        await playPhrase(input, [1000, 1500, 2000, 2500], {
            wrong: true,
            beforeRelease() {
                expect(progress().textContent).toContain(m.plan_review());
                expect(progress().textContent).not.toContain("/2");
            },
        });
        await screen.findByText(m.plan_done_review());
        expect(services.practicePlan.load()[0]?.sections[0]?.interval).toBe(1);
    });

    it("accepts a left-hand pickup before the last right-hand release and resumes the saved hand", async () => {
        const { services } = await openPlan(1, { music: chord, hand: "right" });
        practice();
        await expectStep(m.hand_right(), [0, 0, 0]);
        strike("E 4");
        await expectStep(m.hand_right(), [1, 0, 0]);
        const right = screen.getByLabelText("E 4");
        const left = screen.getByLabelText("C 4");
        fireEvent.pointerDown(right, { pointerId: 1 });
        fireEvent.pointerDown(left, { pointerId: 2 });
        expect(services.practicePlan.load()[0]?.study?.step).toBe(0);
        fireEvent.pointerUp(right, { pointerId: 1 });
        await waitFor(() =>
            expect(progress().querySelector('[aria-current="step"]')?.textContent).toContain(
                m.hand_left(),
            ),
        );
        expect(services.practicePlan.load()[0]?.study?.rated?.streak).toBeUndefined();
        fireEvent.pointerUp(left, { pointerId: 2 });
        await expectStep(m.hand_left(), [2, 1, 0]);
        await exitPlan();

        // The link still names another hand. The saved checkpoint wins.
        fireEvent.click(screen.getByRole("link", { name: "Reopen" }));
        await screen.findByText(m.plan_streak());
        practice();
        await expectStep(m.hand_left(), [2, 1, 0]);
        strike("E 4");
        strike("C 4");
        await expectStep(m.hand_left(), [2, 0, 0]);
        await exitPlan();
        expect(screen.getByText(m.plan_advice_notes())).toBeTruthy();
    });

    it("restores the previous hand and streak after undoing a switch", async () => {
        const { services } = await openPlan(1, { music: chord });
        practice();
        await expectStep(m.hand_right(), [0, 0, 0]);
        strike("E 4");
        await expectStep(m.hand_right(), [1, 0, 0]);
        strike("E 4");
        await expectStep(m.hand_left(), [2, 0, 0]);
        await exitPlan();
        fireEvent.click(screen.getByRole("button", { name: m.plan_undo() }));
        await screen.findByText(m.plan_streak());
        fireEvent.click(await screen.findByRole("button", { name: m.action_practice() }));
        await expectStep(m.hand_right(), [1, 0, 0]);
        strike("E 4");
        await expectStep(m.hand_left(), [2, 0, 0]);
        expect(services.practicePlan.load()[0]?.study?.step).toBe(1);
    });

    it("does not restart a saved pass when a second tab changes it before the hand switches", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(1, { input });
        const plan = services.practicePlan;
        const save = plan.commit;
        const commit = vi.spyOn(plan, "commit").mockImplementationOnce(async (...args) => {
            const result = await save(...args);
            if (result.status === "saved") {
                await plan.change(result.pieces[0]!, args[1], { stage: 1, rating: "undo" });
            }
            return result;
        });
        await playPhrase(input, [1000, 1500, 2000, 2500]);
        await screen.findByText(m.plan_changed());
        expect(plan.load()[0]?.study).toBeUndefined();
        expect(commit).toHaveBeenCalledTimes(1);
    });

    it("starts an old link on the right, then matches left and both afresh on the very same bar", async () => {
        const { services } = await openPlan(1, { music: chord, melody: true });
        reveal(m.run_group_practice_title);
        expect(screen.queryByRole("tablist", { name: m.hand_label() })).toBeNull();
        reveal(m.run_group_sheet_title);
        expect(screen.queryByRole("tablist", { name: m.reduction_label() })).toBeNull();

        practice();
        await expectStep(m.hand_right(), [0, 0, 0]);
        strike("C 4");
        expect(screen.getByText("0/1")).toBeTruthy();
        await exitPlan();
        expect(services.practicePlan.load()[0]?.study).toBeUndefined();

        practice();
        await expectStep(m.hand_right(), [0, 0, 0]);
        strike("E 4");
        await expectStep(m.hand_right(), [1, 0, 0]);
        strike("E 4");
        await expectStep(m.hand_left(), [2, 0, 0]);
        expect(progress().textContent).toContain(`${m.plan_last_pass()} · ${m.hand_right()}`);
        strike("C 4");
        await expectStep(m.hand_left(), [2, 1, 0]);
        strike("C 4");
        await expectStep(m.hand_both(), [2, 2, 0]);
        strike("E 4");
        expect(screen.getByText("0/1")).toBeTruthy();
        strike("C 4");
        await expectStep(m.hand_both(), [2, 2, 1]);
        expect(services.practicePlan.load()[0]?.sections).toHaveLength(0);
        strike("E 4");
        strike("C 4");
        await screen.findByText(m.plan_done());
        expect(Element.prototype.requestFullscreen).toHaveBeenCalledTimes(2);
        // A chord counts as one cleared group in the practice log.
        expect(services.practiceLog.load()[0]?.notes).toBe(6);
        expect(services.prefs.load().reduction).toBe("melody");

        fireEvent.click(screen.getByRole("link", { name: "Ordinary" }));
        await screen.findByRole("button", { name: m.run_group_sheet_title() });
        reveal(m.run_group_sheet_title);
        expect(chosen(m.reduction_label)).toBe(m.reduction_melody());
    });

    it("lets a player exit after switching hands and listen to just that part without rating it", async () => {
        const { services, audio } = await openPlan(1, { music: chord, melody: true });
        async function listenToNext(key: string, next: string, counts: number[], heard: number[]) {
            practice();
            await screen.findByText("0/1");
            strike(key);
            await waitFor(() => expect(progress().textContent).toContain("1/2"));
            await screen.findByText("0/1");
            strike(key);
            await expectStep(next, counts);
            await exitPlan();
            const before = services.practicePlan.load();
            const at = audio.strikes.length;
            fireEvent.click(screen.getByRole("button", { name: m.action_listen() }));
            await planBar();
            expect(
                audio.strikes
                    .slice(at)
                    .map(({ note }) => note)
                    .sort(),
            ).toEqual(heard);
            expect(services.practicePlan.load()).toBe(before);
        }
        await listenToNext("E 4", m.hand_left(), [2, 0, 0], [60]);
        await listenToNext("C 4", m.hand_both(), [2, 2, 0], [60, 64]);
    });

    it.each([
        { silent: "E", hand: "right", playable: "C 4", label: m.hand_left },
        { silent: "C", hand: "both", playable: "E 4", label: m.hand_right },
    ] as const)(
        "uses the only sounding hand when $silent rests",
        async ({ silent, hand, playable, label }) => {
            const music = chord.replace(
                `<pitch><step>${silent}</step><octave>4</octave></pitch>`,
                "<rest/>",
            );
            await openPlan(1, { music, hand });
            practice();
            await expectStep(label(), [0]);
            strike(playable);
            await expectStep(label(), [1]);
            expect(screen.getByText(m.plan_short())).toBeTruthy();
            strike(playable);
            await screen.findByText(m.plan_done());
        },
    );

    it("counts a steady slow pass only on release and remembers it across reopening and undo", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(1, { input });
        const plan = services.practicePlan;
        const initial = plan.load();
        expect(screen.getByText(m.plan_clear_hint())).toBeTruthy();
        expect(screen.queryByText(m.plan_auto_title())).toBeNull();
        practice();
        await screen.findByText("0/4");
        const highway = screen.getByRole("img", { name: m.highway_label() });
        await playPhrase(input, [1000, 2500, 4000, 5500], {
            beforeRelease() {
                expect(screen.getByText(m.drill_hands_one())).toBeTruthy();
                expect(highway.isConnected).toBe(true);
                expect(screen.queryByRole("region", { name: m.plan_title() })).toBeNull();
                expect(plan.load()).toBe(initial);
            },
        });
        await expectStep(m.drill_hands_one(), [1], 4);
        expect(highway.isConnected).toBe(true);
        await exitPlan();
        await screen.findByText(m.plan_streak());
        expect(screen.getByText(m.plan_auto_title())).toBeTruthy();
        expect(screen.getByText(m.plan_flow({ percent: 100, target: 80 }))).toBeTruthy();
        expect(screen.getByText(m.plan_no_pause())).toBeTruthy();
        expect(services.practiceLog.load()[0]).toMatchObject({ notes: 4, pieces: [id] });
        expect(services.takes.list(id)).toEqual([]);
        expect(services.ghosts.load(id)).toBeNull();
        const first = plan.load();
        expect(first[0]?.sections).toHaveLength(0);
        expect(services.prefs.load().keepUp).toBe(true);

        fireEvent.click(screen.getByRole("link", { name: "Reopen" }));
        await screen.findByText(m.plan_streak());
        expect(plan.load()).toBe(first);
        await playPhrase(input, [6000, 6500, 7000, 7500], {
            beforeRelease: () => {
                expect(plan.load()).toBe(first);
            },
        });
        await screen.findByText(m.plan_done());
        expect(plan.load()[0]?.sections[0]?.interval).toBe(7);
        fireEvent.click(screen.getByRole("button", { name: m.plan_undo() }));
        await screen.findByText(m.plan_streak());
        const undone = plan.load();
        expect(undone[0]?.sections).toHaveLength(0);
        practice();
        fireEvent.click(await screen.findByRole("button", { name: m.action_exit_fullscreen() }));
        await planBar();
        expect(screen.queryByText(m.plan_auto_title())).toBeNull();
        expect(plan.load()).toBe(undone);
    });

    it("does not count a late final release as a second pass over another tab's first pass", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(1, { input });
        const plan = services.practicePlan;
        const initial = plan.load()[0]!;
        await playPhrase(input, [1000, 1500, 2000, 2500], {
            async beforeRelease() {
                expect(plan.load()[0]).toBe(initial);
                const status = await plan.change(initial, todayKey(new Date()), {
                    stage: 1,
                    rating: "auto",
                    hand: "both",
                    hands: ["both"],
                    result: {
                        wrong: 0,
                        missed: 0,
                        total: 4,
                        pauses: 0,
                        longestPauseMs: 0,
                        fluency: 100,
                    },
                });
                expect(status).toBe("saved");
            },
        });
        await screen.findByText(m.plan_changed());
        expect(screen.getByText(m.plan_streak())).toBeTruthy();
        expect(plan.load()[0]?.sections).toHaveLength(0);
    });

    it("distinguishes a wrong note, a long pause and uneven rhythm from a steady streak", async () => {
        const input = fakeMidiInput();
        const { services } = await openPlan(1, { input });
        await playPhrase(input, [1000, 1500, 2000, 2500]);
        await expectStep(m.drill_hands_one(), [1], 4);
        await playPhrase(input, [3000, 3500, 4000, 4500], { wrong: true });
        await expectStep(m.drill_hands_one(), [0], 4);
        expect(screen.getByText(m.plan_accuracy({ wrong: 1, missed: 0 }))).toBeTruthy();
        await playPhrase(input, [5000, 5500, 6000, 6500]);
        await expectStep(m.drill_hands_one(), [1], 4);
        await playPhrase(input, [7000, 7500, 10500, 11000]);
        await expectStep(m.drill_hands_one(), [0], 4);
        expect(screen.getByText(m.plan_pauses({ count: 1, seconds: "2.5" }))).toBeTruthy();
        expect(services.practicePlan.load()[0]?.sections).toHaveLength(0);
        expect(Element.prototype.requestFullscreen).toHaveBeenCalledTimes(1);
        await exitPlan();
        expect(screen.getByText(m.plan_advice_pause())).toBeTruthy();

        await playPhrase(input, [12000, 12500, 13600, 14100]);
        await expectStep(m.drill_hands_one(), [0], 4);
        await exitPlan();
        expect(screen.getByText(m.plan_advice_flow())).toBeTruthy();
        expect(screen.getByText(m.plan_no_pause())).toBeTruthy();
        expect(screen.queryByText(m.plan_streak())).toBeNull();
        await playPhrase(input, [15000, 15500, 16000, 16500]);
        await expectStep(m.drill_hands_one(), [1], 4);
        await playPhrase(input, [17000, 17500, 18000, 18500]);
        await screen.findByText(m.plan_done());
    });

    it("plays the passage once, with neither a lap nor a practice result", async () => {
        const { audio, services } = await openPlan(1);
        fireEvent.click(screen.getByRole("button", { name: m.action_listen() }));
        expect(screen.queryByRole("region", { name: m.plan_title() })).toBeNull();
        await waitFor(() => expect(screen.getByText(m.plan_clear_hint())).toBeTruthy(), {
            timeout: 6000,
        });
        expect(audio.strikes).toHaveLength(4);
        expect(screen.queryByText(m.plan_auto_title())).toBeNull();
        expect(services.practicePlan.load()[0]?.study).toBeUndefined();
        expect(services.practiceLog.load()).toEqual([]);
        practice();
        await screen.findByText("0/4");
    });

    it("keeps a silent passage editable and never falls back to the whole piece on a broken link", async () => {
        const { services } = await openPlan(2, { rests: true });
        await screen.findByText(m.plan_no_notes());
        expect(
            screen.getByRole<HTMLButtonElement>("button", { name: m.action_practice() }).disabled,
        ).toBe(true);
        expect(screen.getByLabelText(m.plan_length())).toBeTruthy();
        expect(services.practiceLog.load()).toEqual([]);
        fireEvent.click(screen.getByRole("link", { name: "No passage" }));
        await screen.findByText(m.plan_changed());
        expect(screen.queryByRole("button", { name: m.action_practice() })).toBeNull();
        expect(screen.getByRole("link", { name: m.plan_title() })).toBeTruthy();
    });

    it("resizes the same piece, bounds the final bar, and leaves ordinary playback unchanged", async () => {
        await openPlan(5);
        reveal(m.run_group_practice_title);
        expect(screen.queryByRole("tablist", { name: m.run_pace_label() })).toBeNull();
        expect(screen.queryByRole("switch", { name: m.loop_section() })).toBeNull();
        expect(screen.queryByLabelText(m.loop_from())).toBeNull();
        const drawn = () => document.querySelectorAll("svg#osmdSvgPage1 .vf-stavenote").length;
        expect(drawn()).toBe(16);
        fireEvent.change(screen.getByLabelText(m.plan_length()), { target: { value: "2" } });
        fireEvent.click(screen.getByRole("button", { name: m.action_save() }));
        await screen.findByText(m.fingering_bars({ from: 1, to: 2, total: 5 }), undefined, {
            timeout: 10000,
        });
        expect(drawn()).toBe(8);

        fireEvent.click(screen.getByRole("link", { name: "Tail" }));
        await planBar();
        expect(drawn()).toBe(4);
        practice();
        await screen.findByText("0/4");
        fireEvent.click(screen.getByRole("button", { name: m.action_exit_fullscreen() }));
        fireEvent.click(screen.getByRole("link", { name: "Ordinary" }));
        await screen.findByRole("button", { name: m.run_group_practice_title() });
        reveal(m.run_group_practice_title);
        expect(chosen(m.run_pace_label)).toBe(m.keep_up_toggle());
        expect(screen.queryByRole("region", { name: m.plan_title() })).toBeNull();
        await waitFor(() => expect(drawn()).toBe(20));
    });
});
