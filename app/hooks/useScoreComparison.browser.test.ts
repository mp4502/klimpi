// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { cleanup, renderHook } from "@testing-library/react";
import { OpenSheetMusicDisplay, type VexFlowGraphicalNote } from "opensheetmusicdisplay";
import { afterEach, describe, expect, it } from "vitest";
import { buildScore } from "../../core/musicxmlBuild";
import { ASSISTED_COLOR, PLAYED_COLOR } from "../../core/scoreCanvas";
import { haloColor } from "../lib/scoreColor";
import { useScoreComparison } from "./useScoreComparison";

const host = document.createElement("div");
afterEach(() => {
    cleanup();
    host.replaceChildren();
    host.remove();
});

async function grandStaff(bassOctave = 3) {
    document.body.appendChild(host);
    const score = new OpenSheetMusicDisplay(host, { autoResize: false });
    const pitch = (step: string, octave = 4, alter = 0) => ({ step, octave, alter });
    await score.load(
        buildScore({
            title: "Chords",
            beatsPerBar: 2,
            fifths: 0,
            treble: [
                { pitch: pitch("C"), with: [pitch("E"), pitch("G")], value: "quarter" },
                { pitch: pitch("D", 5, -1), value: "quarter" },
            ],
            bass: [{ pitch: pitch("C", bassOctave), value: "half" }],
        }),
    );
    score.render();
    const first = score.cursor.NotesUnderCursor();
    score.cursor.next();
    const second = score.cursor.NotesUnderCursor();
    const { result, rerender } = renderHook(
        (version) => useScoreComparison(() => score, version, true, [{ whole: 0.25, fifths: -1 }]),
        { initialProps: 1 },
    );
    return { score, first, second, result, rerender };
}

async function singleE(octave: number) {
    document.body.appendChild(host);
    const score = new OpenSheetMusicDisplay(host, { autoResize: false });
    await score.load(
        buildScore({
            title: "Seconds",
            beatsPerBar: 1,
            fifths: 0,
            treble: [{ pitch: { step: "E", octave, alter: 0 }, value: "quarter" }],
        }),
    );
    score.render();
    const notes = score.cursor.NotesUnderCursor();
    const graphic = score.EngravingRules.GNote(notes[0]!) as VexFlowGraphicalNote;
    const stem = graphic.vfnote[0].getStemDirection();
    const box = host.querySelector<SVGGraphicsElement>(".vf-notehead")!.getBBox();
    const { result } = renderHook(() => useScoreComparison(() => score, 1, true, []));
    return { notes, stem, box, result };
}

const mark = (pitch: number) =>
    host.querySelector<SVGGElement>(`.klimpi-played-note[data-pitch="${pitch}"]`)!;
const head = (pitch: number) => mark(pitch).querySelector("ellipse")!;
const x = (pitch: number) => head(pitch).cx.baseVal.value;

describe("played pitch overlay", () => {
    it.each([
        { octave: 4, direction: 1, aligned: 67 },
        { octave: 5, direction: -1, aligned: 69 },
    ])(
        "keeps G4 left of A4 in either playing order over E$octave",
        async ({ octave, direction, aligned }) => {
            const { notes, stem, box, result } = await singleE(octave);
            // Check the direction actually engraved by VexFlow (up = 1, down = -1).
            expect(stem).toBe(direction);
            const column = box.x + box.width / 2;
            for (const [first, second] of [
                [67, 69],
                [69, 67],
            ] as const) {
                result.current.strike(notes, first, 0);
                expect(x(first)).toBeCloseTo(column);
                result.current.strike(notes, second, 0);
                expect(x(67)).toBeLessThan(x(69));
                expect(x(aligned)).toBeCloseTo(column);
                result.current.release(first);
                expect(mark(first)).toBeNull();
                expect(x(second)).toBeCloseTo(column);
                result.current.release(second);
            }
        },
    );

    it("leaves room for the written E4 and separates G4 from G sharp on the same line", async () => {
        const { notes, box, result } = await singleE(4);
        result.current.strike(notes, 65, 0);
        const f = head(65);
        const gap = Math.abs(x(65) - (box.x + box.width / 2));
        expect(gap).toBeGreaterThanOrEqual(box.width / 2 + f.rx.baseVal.value);
        result.current.release(65);

        result.current.strike(notes, 67, 0);
        result.current.strike(notes, 68, 0);
        expect(head(67).cy.baseVal.value).toBeCloseTo(head(68).cy.baseVal.value);
        expect(x(67)).not.toBeCloseTo(x(68));
        expect(mark(68).textContent).toBe("♯");
    });

    it("ignores unisons and never restores a released slip after a redraw", async () => {
        const { score, first, second, result, rerender } = await grandStaff(4);
        const count = () => host.querySelectorAll(".klimpi-played-note").length;
        result.current.strike(first, 60, 0);
        expect(count()).toBe(0);
        result.current.release(60);
        result.current.strike(second, 60, 0.25);
        expect(count()).toBe(1);
        score.updateGraphic();
        score.render();
        result.current.release(60);
        rerender(2);
        expect(count()).toBe(0);
    });

    it("restores the mixed chord across a reflow and keeps another occurrence separate", async () => {
        const { score, first, result, rerender } = await grandStaff();
        const tinted = () =>
            [...host.querySelectorAll(".vf-notehead[data-compared-key]")]
                .map((head) => Number(head.getAttribute("data-compared-key")))
                .sort();
        // An earlier pass has the same printed notes, but it owns its own keys.
        result.current.strike([...first], 64, 0);
        result.current.strike(first, 65, 0);
        result.current.strike(first, 48, 0);
        result.current.strike(first, 60, 0);
        // The pressed keys already have green ink before the matcher reports
        // any progress. The only background yet belongs to the wrong F.
        expect(tinted()).toEqual([48, 60]);
        expect(host.querySelectorAll("rect.klimpi-note-halo")).toHaveLength(1);
        host.style.setProperty("--score-played", PLAYED_COLOR);
        expect(getComputedStyle(head(65)).fill).toBe("rgb(34, 197, 94)");
        host.style.removeProperty("--score-played");
        result.current.partial([{ notes: first, pitches: [48, 60] }]);
        expect(tinted()).toEqual([48, 60]);
        expect(haloColor(head(65))).toBe(ASSISTED_COLOR);
        score.updateGraphic();
        score.render();
        rerender(2);
        expect(tinted()).toEqual([48, 60]);
        expect(host.querySelectorAll("rect.klimpi-note-halo")).toHaveLength(3);
        expect(haloColor(head(65))).toBe(ASSISTED_COLOR);
        result.current.release(48);
        expect(tinted()).toEqual([60]);
        result.current.release(65);
        expect(tinted()).toEqual([48, 60]);
        for (const head of host.querySelectorAll<SVGElement>("[data-compared-key]")) {
            expect(haloColor(head)).toBe(PLAYED_COLOR);
        }
        result.current.strike(first, 48, 0);
        result.current.strike(first, 65, 0);
        expect(tinted()).toEqual([48, 60]);
        result.current.clear();
        expect(tinted()).toEqual([]);
        expect(host.querySelectorAll("rect.klimpi-note-halo")).toHaveLength(0);
    });

    it("shows only the two wrong keys of a chord and keeps their staves through a redraw", async () => {
        const { score, first, second, result, rerender } = await grandStaff();
        for (const pitch of [64, 48, 67, 60]) {
            result.current.strike(first, pitch, 0);
        }
        expect(host.querySelectorAll(".klimpi-played-note")).toHaveLength(0);
        result.current.strike(first, 50, 0);
        result.current.strike(first, 69, 0);
        expect(head(50).cy.baseVal.value).toBeGreaterThan(head(69).cy.baseVal.value + 40);
        const old = head(69);
        score.updateGraphic();
        score.render();
        rerender(2);
        expect(old.isConnected).toBe(false);
        expect(host.querySelectorAll(".klimpi-played-note")).toHaveLength(2);
        expect(head(50).cy.baseVal.value).toBeGreaterThan(head(69).cy.baseVal.value + 40);
        result.current.release(69);
        expect(mark(69)).toBeNull();
        expect(mark(50)).toBeTruthy();
        result.current.strike(second, 74, 0.25);
        expect(head(74).cx.baseVal.value).toBeGreaterThan(head(50).cx.baseVal.value);
        result.current.clear();
        expect(host.querySelector(".klimpi-played-note")).toBeNull();
    });

    it("uses the written spelling, changed signature, ledger lines and distant pitch names", async () => {
        const { first, second, result } = await grandStaff();
        result.current.strike(first, 61, 0);
        expect(mark(61).textContent).toBe("♯");
        result.current.strike(first, 57, 0);
        expect(mark(57).querySelectorAll("line")).toHaveLength(2);
        result.current.strike(first, 21, 0);
        expect(mark(21).textContent).toBe("↓A0");
        expect(haloColor(mark(21).querySelector("text")!)).toBe(ASSISTED_COLOR);
        for (const pitch of [73, 74, 72, 70]) {
            result.current.strike(second, pitch, 0.25);
        }
        // Written D flat to D natural is a different key on the same staff line.
        expect(mark(74).textContent).toBe("♮");
        expect(mark(73)).toBeNull();
        const written = [...host.querySelectorAll<SVGGraphicsElement>(".vf-notehead")]
            .map((head) => head.getBBox())
            .sort((a, b) => b.x - a.x)[0]!;
        expect(head(74).cy.baseVal.value).toBeCloseTo(written.y + written.height / 2);
        expect(Math.abs(x(74) - (written.x + written.width / 2))).toBeGreaterThan(
            written.width / 2,
        );
        expect(head(72).cy.baseVal.value).toBeCloseTo(head(74).cy.baseVal.value + 5);
        expect(mark(70).textContent).toBe("♭");
    });
});
