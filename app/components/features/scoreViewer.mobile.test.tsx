// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_DRILL, generateDrill } from "../../../core/drill";
import { PLAYED_COLOR } from "../../../core/scoreCanvas";
import { fakeMidi } from "../../adapters/fakeMidi";
import { MidiProvider } from "../../contexts/midi";
import { ServicesProvider } from "../../contexts/services";
import { testPrefsStore } from "../../testing/stores";
import { ScoreViewer } from "./scoreViewer";

// These are the desktop `browser` project's own passing assertions — the Runs drawer, loop
// bar-selection, played-note colouring and the finish-run/leave-full-screen flow — re-run
// under the phone profile (390×844, coarse pointer, touch). The desktop project already runs
// at phone *width* but with a fine pointer and no touch, so anything that only breaks here
// is a genuine mobile regression: a coarse-pointer branch, a touch-vs-mouse path, or an
// isMobile behaviour the desktop gate can never exercise.

// The browser context arrives with MIDI pre-granted; without a fake seam the provider would
// silently open a real Web MIDI connection under every test.
const midiFake = { midi: fakeMidi() };

// The Runs tab lives with the route (the mode bar), so the harness mirrors that
// wiring: the Runs button switches the view in place.
function Harness({ xml, ...props }: { xml: string; beatsPerBar?: number }) {
    const [runsView, setRunsView] = useState(false);
    // The Runs tab lives with the route's mode bar; this stand-in button plays
    // that part so the surface can be driven the way the page drives it.
    return (
        <>
            <button type="button" onClick={() => setRunsView(true)}>
                Runs
            </button>
            <ScoreViewer
                id="t"
                xml={xml}
                title="T"
                runsView={runsView}
                onShowScore={() => setRunsView(false)}
                {...props}
            />
        </>
    );
}

const mount = (xml: string, props: Partial<{ beatsPerBar: number }> = {}) =>
    render(
        <MemoryRouter>
            <ServicesProvider services={midiFake}>
                <MidiProvider>
                    <Harness xml={xml} {...props} />
                </MidiProvider>
            </ServicesProvider>
        </MemoryRouter>,
    );

const awaitReady = async () => {
    const practice = await screen.findByRole("button", { name: "Practice" }, { timeout: 30000 });
    // The default expect.poll timeout is 1s — far too short for OSMD's cold render under the
    // istanbul-instrumented coverage run, where the Practice button stays disabled for many
    // seconds. Match the 30s the rest of the suite's waits use.
    await expect
        .poll(() => (practice as HTMLButtonElement).disabled, { timeout: 30000, interval: 100 })
        .toBe(false);
    return practice;
};

afterEach(() => {
    cleanup();
    localStorage.clear();
});

describe("ScoreViewer on a phone", () => {
    it("keeps pitch feedback above the paper and clear of the timing guides", async () => {
        testPrefsStore.save({
            ...testPrefsStore.load(),
            scoreComparison: "keys",
            beatDots: true,
            holdBars: true,
        });
        const phrase = generateDrill(
            { ...DEFAULT_DRILL, bars: 1, beatsPerBar: 4, low: 72, high: 79 },
            () => 0,
        );
        const { container } = mount(phrase, { beatsPerBar: 4 });
        fireEvent.click(await awaitReady());
        const tap = async (label: string) => {
            const key = await screen.findByLabelText(label);
            fireEvent.pointerDown(key, { pointerType: "touch", pointerId: 1 });
            fireEvent.pointerUp(key, { pointerType: "touch", pointerId: 1 });
        };
        await tap("D 5");
        const hint = container.querySelector("[data-pitch-hint]")!;
        const paper = container.querySelector("[data-score-paper]")!;
        expect(hint.textContent).toContain("D5 → C5");
        expect(hint.querySelector(".sr-only")?.textContent).toContain(
            "You played D 5. Aim for C 5.",
        );
        expect(screen.queryByText("Wrong note: D 5")).toBeNull();
        expect(screen.getByLabelText("D 5").className).toContain("bg-danger-fill");
        expect(paper.querySelector('img[id^="cursorImg"]')?.getAttribute("alt")).toBe("");
        expect(paper.contains(hint)).toBe(false);
        expect(hint.getBoundingClientRect().bottom).toBeLessThanOrEqual(
            paper.getBoundingClientRect().top,
        );
        expect(paper.querySelector("[data-beat]")).toBeTruthy();
        await tap("D 5");
        expect(container.querySelector("[data-pitch-hint]")).not.toBe(hint);
        expect(container.querySelector("[data-pitch-hint]")?.textContent).toContain("D5 → C5");
        expect(screen.queryByText("Wrong note: D 5")).toBeNull();
        await tap("C 5");
        expect(container.querySelector("[data-pitch-hint]")).toBeNull();
    });

    it("fits one continuous bar per note even in a full measure of eighths", async () => {
        testPrefsStore.save({ ...testPrefsStore.load(), holdBars: true });
        const phrase = generateDrill(
            { ...DEFAULT_DRILL, rhythm: "eighths", bars: 1, beatsPerBar: 4, low: 72, high: 79 },
            () => 0,
        );
        const { container } = mount(phrase, { beatsPerBar: 4 });
        fireEvent.click(await awaitReady());
        const bars = container.querySelectorAll("[data-hold-pitch]");
        expect(bars).toHaveLength(8);
        let last: DOMRect | undefined;
        for (const bar of bars) {
            expect(bar.querySelectorAll("rect")).toHaveLength(1);
            expect(bar.querySelector("path, circle, polygon")).toBeNull();
            const ticks = [...bar.querySelectorAll("line")];
            expect(ticks).toHaveLength(2);
            const track = bar.querySelector("rect")!.getBoundingClientRect();
            expect(track.height).toBeGreaterThan(0);
            expect(track.width).toBeGreaterThan(track.height * 2);
            const [press, lift] = ticks.map((tick) => tick.getBoundingClientRect().left);
            expect(press!).toBeGreaterThan(track.left);
            expect(lift!).toBeGreaterThan(press!);
            expect(lift!).toBeLessThan(track.right);
            if (last) expect(track.left - last.right).toBeGreaterThan(track.height);
            last = track;
        }
    });

    it("keeps the staff and touch keys usable with both timing guides on", async () => {
        testPrefsStore.save({
            ...testPrefsStore.load(),
            beatDots: true,
            holdBars: true,
            highway: true,
        });
        const phrase = generateDrill(
            { ...DEFAULT_DRILL, bars: 1, beatsPerBar: 4, low: 72, high: 79 },
            () => 0,
        );
        const { container } = mount(phrase, { beatsPerBar: 4 });
        fireEvent.click(await awaitReady());
        const key = await screen.findByLabelText("C 5");
        const layer = container.querySelector<SVGGElement>("[data-score-timing]")!;
        expect(layer.getAttribute("pointer-events")).toBe("none");
        expect(layer.getAttribute("aria-hidden")).toBe("true");
        const top = layer.getBoundingClientRect().top;
        expect(top).toBeGreaterThanOrEqual(layer.ownerSVGElement!.getBoundingClientRect().top);
        expect(layer.querySelectorAll("[data-hold-pitch]")).toHaveLength(4);
        expect(layer.querySelectorAll('[data-beat="down"]')).toHaveLength(1);
        const track = layer.querySelector("[data-hold-pitch] rect")!;
        const original = track.getBoundingClientRect();
        fireEvent.pointerDown(key, { pointerType: "touch", pointerId: 1 });
        expect(container.querySelector('[data-hold="holding"]')).toBeTruthy();
        const first = layer.querySelector('[data-hold-start="on-time"]')!;
        expect(first.hasAttribute("data-hold-end")).toBe(false);
        fireEvent.pointerUp(key, { pointerType: "touch", pointerId: 1 });
        expect(container.querySelector('[data-hold="short"]')).toBeTruthy();
        expect(first.getAttribute("data-hold-end")).toBe("early");
        expect(first.querySelectorAll("rect")).toHaveLength(1);
        expect(first.querySelector("path, circle, polygon")).toBeNull();
        expect(first.querySelector("rect")).toBe(track);
        expect(track.getBoundingClientRect().left).toBeCloseTo(original.left);
        expect(track.getBoundingClientRect().width).toBeCloseTo(original.width);
        expect([...first.querySelectorAll("line")].map((s) => s.getAttribute("stroke"))).toEqual([
            "var(--score-played)",
            "var(--score-near)",
        ]);
    });

    it("opens the Runs view from the resting action row", async () => {
        const phrase = generateDrill(
            { ...DEFAULT_DRILL, bars: 1, beatsPerBar: 4, low: 72, high: 79 },
            () => 0.5,
        );
        mount(phrase, { beatsPerBar: 4 });
        await awaitReady();
        fireEvent.click(screen.getByRole("button", { name: "Runs" }));
        expect(await screen.findByText(/play a piece through/i)).toBeTruthy();
    });

    it("puts the cursor at a tapped bar while the loop is off, to start from there", async () => {
        const phrase = generateDrill(
            { ...DEFAULT_DRILL, bars: 3, beatsPerBar: 4, low: 72, high: 79 },
            () => 0.5,
        );
        mount(phrase, { beatsPerBar: 4 });
        const score = await screen.findByRole("img", { name: "T" });
        const svg = await waitFor(
            () => {
                const rendered = score.querySelector("svg");
                if (!rendered || rendered.querySelectorAll("g").length === 0) {
                    throw new Error("not rendered yet");
                }
                return rendered;
            },
            { timeout: 30000 },
        );
        await waitFor(
            () => {
                const rect = svg.getBoundingClientRect();
                const at = {
                    clientX: rect.left + rect.width * 0.3,
                    clientY: rect.top + rect.height * 0.5,
                };
                // A genuine tap on the score: the pointer press arms the click.
                fireEvent.pointerDown(score, at);
                fireEvent.click(score, at);
                // The tap claims no loop — it shows the cursor at the bar instead, the
                // start position the next Practice or Listen resumes from.
                const cursor = document.querySelector('img[id^="cursorImg"]');
                if (!(cursor instanceof HTMLImageElement) || cursor.style.display === "none") {
                    throw new Error("cursor not shown yet");
                }
            },
            { timeout: 30000 },
        );
        expect(screen.queryByLabelText("Loop from bar")).toBeNull();
        expect(score.querySelectorAll("rect.klimpi-bar-selection")).toHaveLength(0);
    });

    it("narrows the loop to a tapped bar, filling it with a red overlay", async () => {
        const phrase = generateDrill(
            { ...DEFAULT_DRILL, bars: 3, beatsPerBar: 4, low: 72, high: 79 },
            () => 0.5,
        );
        mount(phrase, { beatsPerBar: 4 });
        const score = await screen.findByRole("img", { name: "T" });
        const svg = await waitFor(
            () => {
                const rendered = score.querySelector("svg");
                if (!rendered || rendered.querySelectorAll("g").length === 0) {
                    throw new Error("not rendered yet");
                }
                return rendered;
            },
            { timeout: 30000 },
        );
        // With the loop on (whole song), a tap narrows the range to the tapped bar.
        fireEvent.click(screen.getByRole("switch", { name: "Loop" }));
        await waitFor(
            () => {
                const rect = svg.getBoundingClientRect();
                const at = {
                    clientX: rect.left + rect.width * 0.3,
                    clientY: rect.top + rect.height * 0.5,
                };
                // A genuine tap on the score: the pointer press arms the click.
                fireEvent.pointerDown(score, at);
                fireEvent.click(score, at);
                // The whole-song 1–3 range narrows to the single tapped bar.
                const from = screen.getByLabelText("Loop from bar") as HTMLInputElement;
                const to = screen.getByLabelText("Loop to bar") as HTMLInputElement;
                expect(to.value).toBe(from.value);
            },
            { timeout: 30000 },
        );
        const fills = score.querySelectorAll("rect.klimpi-bar-selection");
        expect(fills.length).toBeGreaterThan(0);
        expect(fills[0]?.getAttribute("fill")).toBe("#ef4444");
    });

    it("does not build a loop from a retargeted click when a run finishes", async () => {
        // On a touch device the tap that completes the run lands on the on-screen keyboard,
        // but its compatibility click retargets to the score once the keyboard unmounts and
        // the score reclaims that space — a click with no pointer press on the score. That
        // must not silently build a one-bar loop the player never asked for.
        vi.spyOn(Element.prototype, "requestFullscreen").mockResolvedValue(undefined);
        const phrase = generateDrill(
            { ...DEFAULT_DRILL, bars: 2, beatsPerBar: 4, low: 72, high: 79 },
            () => 0,
        );
        const score = mount(phrase, { beatsPerBar: 4 }).container;
        const img = await screen.findByRole("img", { name: "T" });
        fireEvent.click(await awaitReady());
        const key = await screen.findByLabelText("C 5");
        // A two-bar, four-per-bar phrase clears in eight presses of its single degree.
        for (let i = 0; i < 8; i++) {
            fireEvent.pointerDown(key);
            fireEvent.pointerUp(key);
        }
        await screen.findAllByText("Accuracy", undefined, { timeout: 30000 });
        // The retargeted compatibility click: a bare click on the score, no pointer press.
        const svg = img.querySelector("svg")!;
        const rect = svg.getBoundingClientRect();
        fireEvent.click(img, {
            clientX: rect.left + rect.width * 0.3,
            clientY: rect.top + rect.height * 0.5,
        });
        expect(screen.queryByLabelText("Loop from bar")).toBeNull();
        expect(score.querySelectorAll("rect.klimpi-bar-selection").length).toBe(0);
    });

    it("colours notes on the score as they are played", async () => {
        const phrase = generateDrill(
            { ...DEFAULT_DRILL, bars: 1, beatsPerBar: 4, low: 72, high: 79 },
            () => 0,
        );
        const { container } = mount(phrase, { beatsPerBar: 4 });
        fireEvent.click(await awaitReady());
        const key = await screen.findByLabelText("C 5");
        for (let i = 0; i < 4; i++) {
            fireEvent.pointerDown(key);
            fireEvent.pointerUp(key);
        }
        await waitFor(
            () => expect(container.querySelector(`[fill="${PLAYED_COLOR}"]`)).toBeTruthy(),
            { timeout: 30000 },
        );
    });

    it("leaves full screen and keeps the score on screen when the run finishes", async () => {
        vi.spyOn(Element.prototype, "requestFullscreen").mockResolvedValue(undefined);
        const phrase = generateDrill(
            { ...DEFAULT_DRILL, bars: 1, beatsPerBar: 4, low: 72, high: 79 },
            () => 0,
        );
        mount(phrase, { beatsPerBar: 4 });
        fireEvent.click(await awaitReady());
        const key = await screen.findByLabelText("C 5");
        for (let i = 0; i < 4; i++) {
            fireEvent.pointerDown(key);
            fireEvent.pointerUp(key);
        }
        // Finishing the run drops back to the resting view: Practice is offered again and the
        // score is still mounted (a jump back to the library would unmount both).
        expect(
            await screen.findByRole("button", { name: "Practice" }, { timeout: 30000 }),
        ).toBeTruthy();
        expect(screen.getByRole("img", { name: "T" })).toBeTruthy();
    });
});
