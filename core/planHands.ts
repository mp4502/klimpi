// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { stavesPerPart } from "./accompaniment";
import type { Hand } from "./matcher";
import { readTimeline } from "./musicxmlTimeline";
import { partsOf } from "./parts";
import type { XmlCodec } from "./xml";

// Play each printed bar once. The timeline understands both the sounding
// <tie> and the printed <tied>, but the engraver only joins the latter.
// Keep the matcher from asking for another strike on a held note.
export function planEngraving(codec: XmlCodec, xml: string): string {
    const doc = codec.parse(xml);
    if (!doc) return xml;
    const jumps = doc.querySelectorAll("barline > repeat, barline > ending");
    for (const jump of jumps) jump.remove();
    let changed = jumps.length > 0;
    for (const tie of doc.querySelectorAll("note > tie")) {
        const type = tie.getAttribute("type");
        const note = tie.parentElement;
        if (!note || (type !== "start" && type !== "stop")) continue;
        if (note.querySelector(`notations > tied[type="${type}"]`)) continue;
        let marks = note.querySelector("notations");
        if (!marks) {
            marks = doc.createElementNS(note.namespaceURI, "notations");
            note.insertBefore(marks, note.querySelector("lyric, play, listen"));
        }
        const tied = doc.createElementNS(note.namespaceURI, "tied");
        tied.setAttribute("type", type);
        if (type === "stop") marks.prepend(tied);
        else marks.append(tied);
        changed = true;
    }
    return changed ? codec.serialize(doc) : xml;
}

// Keep one character per printed bar so a change of section length can be
// resolved offline. A single staff (s) can be a study for either hand.
export function readPlanScore(codec: XmlCodec, xml: string): { bars: number; handMap: string } {
    const doc = codec.parse(xml);
    const bars =
        doc?.querySelector("score-partwise > part")?.querySelectorAll("measure").length ?? 0;
    if (!doc || !bars) return { bars: 0, handMap: "" };

    const counts = stavesPerPart(doc);
    const { right, left } = partsOf(counts);
    const single = left >= counts.reduce((total, count) => total + count, 0);
    const map = Array<string>(bars).fill("-");
    for (const { measure, midi, tie, staffId } of readTimeline(doc).notes) {
        // Only a fresh attack asks for a key press. Tied notes may extend
        // across the boundary into a section with nothing new to play.
        if (measure >= bars || midi === null || tie === "stop" || tie === "both") continue;
        if (staffId !== right && staffId !== left) continue;
        const hand = single ? "s" : staffId === right ? "r" : "l";
        const previous = map[measure];
        map[measure] = previous === "-" || previous === hand ? hand : "b";
    }
    return { bars, handMap: map.join("") };
}

// The player and the planner use the same progression. A lone staff
// occupies the upper slot even when the whole study is for the left hand.
export function handStages(right: boolean, left: boolean, single: boolean): Hand[] {
    if (!right && !left) return [];
    if (single) return ["both"];
    if (right && left) return ["right", "left", "both"];
    return [right ? "right" : "left"];
}

// A section can need both hands even when they never play in the same bar.
export function planHands(handMap: string | undefined, from: number, to: number): Hand[] {
    if (!handMap) return ["both"];
    const section = handMap.slice(Math.max(0, from - 1), to);
    const both = section.includes("b");
    const single = section.includes("s");
    return handStages(
        single || both || section.includes("r"),
        both || section.includes("l"),
        single,
    );
}
