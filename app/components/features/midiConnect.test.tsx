// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeMidi, fakeMidiInput } from "../../adapters/fakeMidi";
import { MidiProvider } from "../../contexts/midi";
import { m } from "../../paraglide/messages.js";
import { renderWithServices } from "../../testing/renderWithServices";
import { MidiConnect } from "./midiConnect";

afterEach(cleanup);

function mount(midi: ReturnType<typeof fakeMidi>) {
    renderWithServices(
        <MemoryRouter>
            <MidiProvider>
                <MidiConnect />
            </MidiProvider>
        </MemoryRouter>,
        { midi },
    );
}

describe("MidiConnect", () => {
    it("explains unavailable MIDI without requesting access", () => {
        const midi = fakeMidi({ supported: false });
        const request = vi.spyOn(midi, "request");
        mount(midi);
        expect(screen.getByText(m.midi_unavailable_help())).toBeTruthy();
        expect(screen.queryByRole("button")).toBeNull();
        expect(request).not.toHaveBeenCalled();
    });

    it("connects on request and displays the piano and its live notes", async () => {
        const input = fakeMidiInput({ name: "My Piano" });
        mount(fakeMidi({ inputs: [input] }));
        fireEvent.click(screen.getByRole("button", { name: m.midi_connect() }));
        expect(await screen.findByText("My Piano")).toBeTruthy();
        expect(screen.getByRole("button", { name: m.midi_debug_reconnect() })).toBeTruthy();
        // Deliver through the input adapter, rather than bypassing the MIDI pipeline.
        act(() => input.emit([0x90, 60, 80]));
        expect(screen.getByText(/\(60\)/)).toBeTruthy();
        act(() => input.emit([0x80, 60, 0]));
        expect(screen.getByText(m.midi_debug_press_key())).toBeTruthy();
    });

    it("keeps reconnect available when access succeeds without any inputs", async () => {
        mount(fakeMidi());
        fireEvent.click(screen.getByRole("button", { name: m.midi_connect() }));
        expect(await screen.findByRole("button", { name: m.midi_debug_reconnect() })).toBeTruthy();
        expect(screen.getByText(m.midi_debug_no_inputs())).toBeTruthy();
    });

    it("reports denied permission and keeps the connect action available", async () => {
        mount(fakeMidi({ rejectWith: "Permission blocked" }));
        fireEvent.click(screen.getByRole("button", { name: m.midi_connect() }));
        expect(await screen.findByText(m.midi_debug_denied())).toBeTruthy();
        expect(screen.getByText("Permission blocked")).toBeTruthy();
        expect(
            screen.getByRole("button", { name: m.midi_connect() }).hasAttribute("disabled"),
        ).toBe(false);
    });
});
