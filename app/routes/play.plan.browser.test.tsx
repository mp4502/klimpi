// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { todayKey } from "../../core/daily";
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
    vi.restoreAllMocks();
});

const id = "planned";
const page = `/en/play/${id}`;
const planBar = () => screen.findByRole("region", { name: m.plan_title() }, { timeout: 30000 });
const practice = () => fireEvent.click(screen.getByRole("button", { name: m.action_practice() }));

// One chord with two distinct pitches. Either pitch can finish its own
// hand's run, and neither can finish the last stage alone.
const chord = buildScore({
    title: "Two hands",
    fifths: 0,
    beatsPerBar: 2,
    treble: [{ pitch: { step: "E", octave: 4, alter: 0 }, value: "half" }],
    bass: [{ pitch: { step: "C", octave: 4, alter: 0 }, value: "half" }],
});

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
    practice();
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
    await planBar();
}

async function openPlan(
    bars: number,
    {
        rests = false,
        music,
        hand,
        melody = false,
        input,
    }: {
        rests?: boolean;
        music?: string;
        hand?: Hand;
        melody?: boolean;
        input?: FakeMidiInput;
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
    const props = { params: { scoreId: id } } as unknown as Route.ComponentProps;
    const url = `${page}?loop=1-${Math.min(4, bars)}&plan=1${hand ? `&hands=${hand}` : ""}`;
    render(
        <MemoryRouter initialEntries={[url]}>
            <ServicesProvider services={services}>
                <MidiProvider>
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
    it("starts an old link on the right, then matches left and both afresh on the very same bar", async () => {
        const { services, audio } = await openPlan(1, { music: chord, melody: true });
        reveal(m.run_group_practice_title);
        expect(screen.queryByRole("tablist", { name: m.hand_label() })).toBeNull();
        reveal(m.run_group_sheet_title);
        expect(screen.queryByRole("tablist", { name: m.reduction_label() })).toBeNull();

        async function start(hand: string) {
            await planBar();
            practice();
            await screen.findByText("0/1");
            expect(screen.getByText(hand)).toBeTruthy();
        }
        async function repeat(hand: string) {
            await screen.findByText(m.plan_streak());
            expect(screen.queryByText(m.plan_done())).toBeNull();
            expect(services.practicePlan.load()[0]?.sections).toHaveLength(0);
            await start(hand);
        }
        async function next(hand: string, heard: number[]) {
            const link = await screen.findByRole("link", { name: m.plan_hand_next({ hand }) });
            expect(screen.queryByText(m.plan_done())).toBeNull();
            expect(screen.queryByRole("button", { name: m.action_practice() })).toBeNull();
            expect(screen.queryByRole("button", { name: m.action_listen() })).toBeNull();
            fireEvent.click(link);
            await screen.findByText(m.plan_clear_hint());
            expect(screen.queryByText(m.plan_auto_title())).toBeNull();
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
            expect(screen.queryByText(m.plan_auto_title())).toBeNull();
            await start(hand);
        }

        await start(m.hand_right());
        strike("C 4");
        expect(screen.getByText("0/1")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: m.action_exit_fullscreen() }));
        await planBar();
        expect(services.practicePlan.load()[0]?.study).toBeUndefined();
        await start(m.hand_right());
        strike("E 4");
        await repeat(m.hand_right());
        strike("E 4");
        await next(m.hand_left(), [60]);
        strike("C 4");
        await repeat(m.hand_left());
        strike("C 4");
        await next(m.hand_both(), [60, 64]);
        strike("E 4");
        expect(screen.getByText("0/1")).toBeTruthy();
        strike("C 4");
        await repeat(m.hand_both());
        strike("E 4");
        strike("C 4");
        await screen.findByText(m.plan_done());
        expect(services.prefs.load().reduction).toBe("melody");

        fireEvent.click(screen.getByRole("link", { name: "Ordinary" }));
        await screen.findByRole("button", { name: m.run_group_sheet_title() });
        reveal(m.run_group_sheet_title);
        expect(chosen(m.reduction_label)).toBe(m.reduction_melody());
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
            await screen.findByText("0/1");
            expect(screen.getByText(label())).toBeTruthy();
            strike(playable);
            await screen.findByText(m.plan_streak());
            expect(screen.getByText(m.plan_short())).toBeTruthy();
            practice();
            await screen.findByText("0/1");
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
        await playPhrase(input, [1000, 2500, 4000, 5500], {
            beforeRelease() {
                expect(screen.getByText(m.drill_hands_one())).toBeTruthy();
                expect(screen.queryByRole("region", { name: m.plan_title() })).toBeNull();
                expect(plan.load()).toBe(initial);
            },
        });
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
        await screen.findByText(m.plan_streak());
        await playPhrase(input, [3000, 3500, 4000, 4500], { wrong: true });
        await screen.findByText(m.plan_advice_notes());
        expect(screen.getByText(m.plan_accuracy({ wrong: 1, missed: 0 }))).toBeTruthy();
        expect(screen.queryByText(m.plan_streak())).toBeNull();
        await playPhrase(input, [5000, 5500, 6000, 6500]);
        await screen.findByText(m.plan_streak());
        await playPhrase(input, [7000, 7500, 10500, 11000]);
        await screen.findByText(m.plan_advice_pause());
        expect(screen.getByText(m.plan_pauses({ count: 1, seconds: "2.5" }))).toBeTruthy();
        expect(screen.queryByText(m.plan_streak())).toBeNull();
        expect(services.practicePlan.load()[0]?.sections).toHaveLength(0);
        // This gap is uneven enough to affect fluency but is not a stop.
        await playPhrase(input, [12000, 12500, 13600, 14100]);
        await screen.findByText(m.plan_advice_flow());
        expect(screen.getByText(m.plan_no_pause())).toBeTruthy();
        expect(screen.queryByText(m.plan_streak())).toBeNull();
        await playPhrase(input, [15000, 15500, 16000, 16500]);
        await screen.findByText(m.plan_streak());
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
