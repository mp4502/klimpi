// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { cleanup, fireEvent, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MidiProvider } from "../contexts/midi";
import { m } from "../paraglide/messages.js";
import { baseLocale, overwriteGetLocale } from "../paraglide/runtime.js";
import { choose, chosen } from "../testing/controls";
import { switchOn, toggle } from "../testing/controls";
import { renderWithServices } from "../testing/renderWithServices";
import Settings, { meta } from "./settings";

afterEach(cleanup);

describe("Settings meta", () => {
    it("keeps the personal settings page out of the search index", () => {
        const tags = meta({} as Parameters<typeof meta>[0]) as Record<string, string>[];
        expect(tags).toContainEqual({ name: "robots", content: "noindex, follow" });
    });
});

const mount = () =>
    renderWithServices(
        <MemoryRouter>
            <MidiProvider>
                <Settings />
            </MidiProvider>
        </MemoryRouter>,
    );

// One control forced to throw, so the page can be asked what survives it. The module is
// mocked rather than the component broken in place: a boundary is only worth having if it
// catches a fault the component did not anticipate, and an anticipated one would not
// exercise it.
vi.mock("./../components/features/handSize", () => ({
    HandSize: () => {
        throw new Error("hand size exploded");
    },
}));

describe("Settings, when one control breaks", () => {
    it("keeps the rest of the page, including the way out", () => {
        // Settings is where both recovery tools live — the backup and the danger zone —
        // so one broken control taking the page is the difference between a bad state you
        // can get out of and one you cannot.
        mount();
        expect(screen.getByText(m.feature_broken())).toBeTruthy();
        expect(screen.getByRole("heading", { name: m.settings_danger_heading() })).toBeTruthy();
        expect(screen.getByRole("heading", { name: m.settings_sound() })).toBeTruthy();
    });

    it("leaves the broken control's own heading standing, so it says which one it was", () => {
        // The boundary sits INSIDE the section, around the control: the heading and hint
        // are copy that cannot fail, and keeping them means the failure is placed.
        mount();
        expect(screen.getByRole("heading", { name: m.settings_fingering() })).toBeTruthy();
    });
});

describe("Settings index", () => {
    it("offers every section on the page, grouped, and none the page hides", () => {
        mount();
        const nav = screen.getByRole("navigation", { name: m.settings_index_label() });
        expect(nav).toBeTruthy();
        expect(screen.getByRole("list", { name: m.settings_group_playing() })).toBeTruthy();
        for (const title of [
            m.settings_sound(),
            m.settings_grades(),
            m.settings_danger_heading(),
        ]) {
            const link = screen.getByRole("link", { name: title });
            const anchor = link.getAttribute("href")?.slice(1) ?? "";
            expect(document.getElementById(anchor)).toBeTruthy();
        }
        expect(
            screen.getByRole("link", { name: m.settings_connect_midi() }).getAttribute("href"),
        ).toBe("#midi");
        expect(document.getElementById("midi")).toBeTruthy();
    });
});

describe("Settings", () => {
    it("persists a flipped switch through the prefs store", () => {
        const { services } = mount();
        expect(services.prefs.load().sound).toBe(true);

        toggle(m.settings_play_sounds);
        expect(services.prefs.load().sound).toBe(false);
        expect(switchOn(m.settings_play_sounds)).toBe(false);
    });

    it("keeps the app on the device only once asked", () => {
        const { services } = mount();
        expect(services.prefs.load().keepOffline).toBe(false);
        expect(switchOn(m.keep_offline_toggle)).toBe(false);

        toggle(m.keep_offline_toggle);
        expect(services.prefs.load().keepOffline).toBe(true);
    });

    it("turns the human touch off through the prefs store, and on by default", () => {
        const { services } = mount();
        expect(services.prefs.load().listenShaping).toBe(true);
        expect(switchOn(m.settings_listen_shaping)).toBe(true);

        toggle(m.settings_listen_shaping);
        expect(services.prefs.load().listenShaping).toBe(false);
    });

    it("persists a segmented choice and marks it selected", () => {
        const { services } = mount();

        choose(m.settings_mastery_threshold, "S");
        expect(services.prefs.load().masteryThreshold).toBe("S");
    });

    it("exposes the run panel's reading prefs in the Reading section", () => {
        const { services } = mount();
        // A reading pref that used to live only in the run-setup panel now persists
        // from the Settings page too.
        // The highway ships on, as part of the starter rung a fresh device sits at.
        expect(services.prefs.load().highway).toBe(true);
        toggle(m.highway_toggle);
        expect(services.prefs.load().highway).toBe(false);
    });

    it("saves the score guides independently and keeps them when changing reading level", () => {
        const { services } = mount();
        expect(switchOn(m.score_compare_toggle)).toBe(false);
        expect(switchOn(m.practice_heat_toggle)).toBe(true);
        toggle(m.practice_heat_toggle);
        toggle(m.score_compare_toggle);
        expect(services.prefs.load().scoreComparison).toBe("staff");
        toggle(m.action_show_keyboard);
        toggle(m.beat_dots_toggle);
        toggle(m.hold_bars_toggle);
        choose(m.reading_level_label, m.reading_level_confident);
        expect(services.prefs.load()).toMatchObject({
            scoreComparison: "keys",
            practiceHeat: false,
            beatDots: true,
            holdBars: true,
        });
        toggle(m.score_compare_toggle);
        expect(services.prefs.load().scoreComparison).toBe("off");
        expect(screen.queryByRole("switch", { name: m.action_show_keyboard() })).toBeNull();
        expect(switchOn(m.beat_dots_toggle)).toBe(true);
        expect(switchOn(m.hold_bars_toggle)).toBe(true);
    });

    it("leaves the score switches unchanged when the device refuses a write", () => {
        const { services } = mount();
        const save = vi.spyOn(services.prefs, "save").mockReturnValue(false);
        for (const label of [m.score_compare_toggle, m.beat_dots_toggle, m.hold_bars_toggle]) {
            toggle(label);
            expect(switchOn(label)).toBe(false);
        }
        toggle(m.practice_heat_toggle);
        expect(switchOn(m.practice_heat_toggle)).toBe(true);
        expect(save).toHaveBeenCalledTimes(4);
    });

    it("sets every reading aid at once from the skill-level preset", () => {
        const { services } = mount();
        choose(m.reading_level_label, m.reading_level_sight_reader);
        const prefs = services.prefs.load();
        expect(prefs.noteLabels).toBe("off");
        expect(prefs.noteHints).toBe("never");
        expect(prefs.highway).toBe(false);
        expect(prefs.colorNotes).toBe(false);
    });

    it("disables the volume slider while sound is off, and persists the level", () => {
        const { services } = mount();
        const slider = screen.getByLabelText<HTMLInputElement>(m.settings_volume());

        fireEvent.change(slider, { target: { value: "25" } });
        expect(services.prefs.load().volume).toBe(25);

        toggle(m.settings_play_sounds);
        expect(slider.disabled).toBe(true);
    });

    it("relabels the example piano when the note-labels choice changes", () => {
        const { services } = mount();
        // The default labels every key the language's way, so a non-C key carries its letter.
        expect(services.prefs.load().noteLabels).toBe("auto");
        expect(screen.getByLabelText("D 4").textContent).toContain("D");

        choose(m.settings_note_labels, m.note_labels_c);
        expect(services.prefs.load().noteLabels).toBe("c");
        // Only the C landmarks stay labelled now.
        expect(screen.getByLabelText("D 4").textContent).not.toContain("D");
    });

    it("starts the letter names at the language's and returns to it when picked again", () => {
        overwriteGetLocale(() => "de");
        try {
            const { services } = mount();
            expect(chosen(m.settings_note_letters)).toBe("C D E F G A H");
            expect(screen.getByLabelText("H 4")).toBeTruthy();

            choose(m.settings_note_letters, "C D E F G A B");
            expect(services.prefs.load().noteLetters).toBe("b");
            expect(chosen(m.settings_note_letters)).toBe("C D E F G A B");
            expect(screen.getByLabelText("B 4")).toBeTruthy();

            // The language's own choice again is the way back to following the language.
            choose(m.settings_note_letters, "C D E F G A H");
            expect(services.prefs.load().noteLetters).toBe("auto");
            expect(screen.getByLabelText("H 4")).toBeTruthy();
        } finally {
            overwriteGetLocale(() => baseLocale);
        }
    });

    it("starts the letter names at B on an English page", () => {
        mount();
        expect(chosen(m.settings_note_letters)).toBe("C D E F G A B");
    });

    it("hides the letter names while do re mi names the notes", () => {
        overwriteGetLocale(() => "fr");
        try {
            const { services } = mount();
            expect(screen.queryByRole("tablist", { name: m.settings_note_letters() })).toBeNull();
            choose(m.settings_note_labels, m.note_labels_all);
            expect(services.prefs.load().noteLabels).toBe("all");
            expect(screen.getByRole("tablist", { name: m.settings_note_letters() })).toBeTruthy();
        } finally {
            overwriteGetLocale(() => baseLocale);
        }
    });

    it("stays in sync with a save made by a nested panel", () => {
        const { services } = mount();

        // The Hand size panel saves independently; the page-level controls must
        // keep editing the latest prefs rather than clobbering that save.
        services.prefs.save({ ...services.prefs.load(), handSpan: { left: 9, right: null } });
        // Whichever way the switch starts — it follows the reading ladder's default, which
        // is not this test's subject.
        const before = services.prefs.load().showFingerings;
        toggle(m.settings_show_fingerings);

        const stored = services.prefs.load();
        expect(stored.showFingerings).toBe(!before);
        expect(stored.handSpan).toEqual({ left: 9, right: null });
    });

    it("explains unavailable MIDI instead of hiding its settings entry", () => {
        mount();
        expect(screen.getByRole("heading", { name: m.settings_connect_midi() })).toBeTruthy();
        expect(screen.getByText(m.midi_unavailable_help())).toBeTruthy();
        expect(screen.queryByRole("button", { name: m.midi_connect() })).toBeNull();
    });
});
