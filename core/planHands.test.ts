// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { domXmlCodec } from "../app/adapters/domXmlCodec";
import { handStages, planEngraving, planHands, readPlanScore } from "./planHands";

const note = (staff: number, ties = "") =>
    `<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration>${ties}<staff>${staff}</staff></note>`;
const right = note(1);
const left = note(2);
const rest = "<note><rest/><duration>1</duration></note>";
const grand = "<attributes><staves>2</staves></attributes>";
const part = (id: string, ...bars: string[]) =>
    `<part id="${id}">${bars.map((bar, i) => `<measure number="${i}">${bar}</measure>`).join("")}</part>`;
const read = (...parts: string[]) =>
    readPlanScore(domXmlCodec, `<score-partwise>${parts.join("")}</score-partwise>`);

describe("engraving a practice passage", () => {
    it("removes repeats and endings but keeps the printed bars and barlines", () => {
        const jump =
            '<barline><bar-style>light-heavy</bar-style><ending number="1" type="stop"/><repeat direction="backward"/></barline>';
        const xml = `<score-partwise>${part("P1", right, right + jump)}</score-partwise>`;
        const result = planEngraving(domXmlCodec, xml);
        expect(result).toContain("<barline><bar-style>light-heavy</bar-style></barline>");
        expect(readPlanScore(domXmlCodec, result)).toEqual({ bars: 2, handMap: "ss" });
    });

    it("adds missing printed ties across a chain without duplicating existing marks", () => {
        const start = '<tie type="start"/>';
        const stop = '<tie type="stop"/>';
        const middle = note(1, stop + start).replace(
            "</note>",
            '<notations><tied type="start" placement="above"/><fermata/></notations></note>',
        );
        const last = note(1, stop).replace("</note>", "<lyric><text>end</text></lyric></note>");
        const xml = `<score-partwise>${part("P1", note(1, start), middle, last)}</score-partwise>`;
        const result = planEngraving(domXmlCodec, xml);
        expect(result).toContain('<notations><tied type="start"/></notations>');
        expect(result).toContain(
            '<notations><tied type="stop"/><tied type="start" placement="above"/><fermata/></notations>',
        );
        expect(result).toContain('<notations><tied type="stop"/></notations><lyric>');
        expect(readPlanScore(domXmlCodec, result)).toEqual({ bars: 3, handMap: "s--" });
        expect(planEngraving(domXmlCodec, result)).toBe(result);
    });

    it("leaves plain scores and unreadable input alone", () => {
        const xml = `<?xml version="1.0"?><score-partwise>${part("P1", right)}</score-partwise>`;
        expect(planEngraving(domXmlCodec, xml)).toBe(xml);
        expect(planEngraving(domXmlCodec, "<broken")).toBe("<broken");
    });
});

describe("hands in a practice plan", () => {
    it("recomputes the steps for the exact printed bars when the section is resized", () => {
        const score = read(part("P1", grand + right + right, rest, left, left + right + left));
        expect(score).toEqual({ bars: 4, handMap: "r-lb" });
        expect(planHands(score.handMap, 1, 2)).toEqual(["right"]);
        expect(planHands(score.handMap, 1, 3)).toEqual(["right", "left", "both"]);
        expect(planHands(score.handMap, 2, 3)).toEqual(["left"]);
        expect(planHands(score.handMap, 4, 4)).toEqual(["right", "left", "both"]);
    });

    it("ignores the singer and counts only new key presses on the piano", () => {
        const start = '<tie type="start"/>';
        const stop = '<tie type="stop"/>';
        const score = read(
            part("Voice", right, right, right, right),
            part(
                "Piano",
                grand + note(2, start),
                note(2, stop + start),
                note(2, stop) + right,
                rest,
            ),
        );
        expect(score).toEqual({ bars: 4, handMap: "l-r-" });
        expect(planHands(score.handMap, 2, 2)).toEqual([]);
        expect(planHands(score.handMap, 4, 4)).toEqual([]);
    });

    it("recognises the two single-staff parts in generated piano studies", () => {
        expect(read(part("RH", right, rest, right), part("LH", rest, right, right))).toEqual({
            bars: 3,
            handMap: "rlb",
        });
    });

    it("uses one unfiltered step for a single staff or a plan saved before hand detection", () => {
        const score = read(part("Study", rest, right));
        expect(score).toEqual({ bars: 2, handMap: "-s" });
        expect(planHands(score.handMap, 1, 2)).toEqual(["both"]);
        expect(planHands(undefined, 2, 2)).toEqual(["both"]);
        expect(handStages(false, false, true)).toEqual([]);
    });

    it("keeps empty measures but rejects unreadable or missing scores", () => {
        expect(read(part("P1", "", rest))).toEqual({ bars: 2, handMap: "--" });
        expect(read()).toEqual({ bars: 0, handMap: "" });
        expect(readPlanScore(domXmlCodec, "<broken")).toEqual({ bars: 0, handMap: "" });
    });
});
