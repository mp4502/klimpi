// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// A Boomwhacker-style colour per note name, so a beginner can read the notes by hue —
// every C the same red, every D the same orange — the way coloured percussion tubes and
// many first-instrument methods teach note identity, with each colour mapping to a
// position on the staff.
//
// This is the eight-entry set OSMD's CustomColorSet colouring expects: the seven note
// names C, D, E, F, G, A, B in order, then the rest colour. Colouring is by letter, so a
// sharp shares its natural's hue. The pitches use midtones that read on both the
// score's light paper and its dark paper. A rest carries no pitch, so it stays grey.
export const BOOMWHACKER_SET = [
    "#d42a2a", // C  red
    "#ae5f11", // D  orange
    "#877700", // E  gold
    "#588018", // F  yellow-green
    "#008368", // G  teal-green
    "#1971c2", // A  blue
    "#a44ebd", // B  violet
    "#737d8f", // rest — neutral grey
];
