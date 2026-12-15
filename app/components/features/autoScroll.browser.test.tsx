// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { createRef, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { memoryStore } from "../../adapters/memoryStore";
import { ServicesProvider } from "../../contexts/services";
import { useOsmdScore } from "../../hooks/useOsmdScore";

// Exercise the app's actual follow path, including its redraw observer. OSMD's
// built-in follow is disabled in the app and cannot stand in for this regression.

const ATTRS =
    "<attributes><divisions>1</divisions><key><fifths>0</fifths></key>" +
    "<time><beats>4</beats><beat-type>4</beat-type></time>" +
    "<clef><sign>G</sign><line>2</line></clef></attributes>";
const bar = (n: number) =>
    `<measure number="${n}">${n === 1 ? ATTRS : ""}` +
    "<note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>whole</type></note></measure>";
const TALL =
    '<?xml version="1.0"?><score-partwise version="3.1"><part-list>' +
    '<score-part id="P1"><part-name>M</part-name></score-part></part-list>' +
    `<part id="P1">${Array.from({ length: 24 }, (_, i) => bar(i + 1)).join("")}</part></score-partwise>`;

let host: HTMLDivElement | undefined;
afterEach(() => {
    cleanup();
    host?.remove();
    host = undefined;
});

describe("follow-cursor auto-scroll", () => {
    it.each([240, 768, 1024])(
        "follows the live cursor at %ipx without resetting it on first show",
        async (width) => {
            // A narrow, short box forces many systems and a real scroll overflow.
            host = document.createElement("div");
            host.style.width = `${width}px`;
            host.style.height = "120px";
            host.style.overflow = "auto";
            document.body.appendChild(host);

            const container = host;
            const ref = createRef<HTMLDivElement>();
            ref.current = container;
            const store = memoryStore();
            const wrapper = ({ children }: { children: ReactNode }) => (
                <ServicesProvider services={{ store }}>{children}</ServicesProvider>
            );
            const { result, rerender } = renderHook(
                ({ follow }) =>
                    useOsmdScore(ref, {
                        xml: TALL,
                        transpose: 0,
                        showMine: false,
                        saved: {},
                        barsPerRow: 2,
                        noteScale: 1,
                        barNumbers: false,
                        treadmill: false,
                        showBeams: true,
                        chordSymbols: false,
                        showAccompaniment: false,
                        colorNotes: false,
                        focus: null,
                        showFingerings: true,
                        scrollFollow: follow,
                        onReload: () => {},
                        onRendered: () => {},
                        onFingeringRedraw: () => {},
                    }),
                {
                    wrapper,
                    initialProps: { follow: true },
                },
            );
            await waitFor(() => expect(result.current.ready).toBe(true));
            const osmd = result.current.getOsmd()!;
            const version = result.current.renderVersion;
            await act(async () => {
                osmd.cursor.show();
            });
            expect(osmd.cursor.Hidden).toBe(false);
            expect(result.current.renderVersion).toBe(version);

            // Walk the cursor well down the piece; follow-cursor scrolls the box to it.
            act(() => {
                for (let i = 0; i < 20; i++) osmd.cursor.next();
                result.current.centerCursor();
            });
            await waitFor(() => expect(container.scrollTop).toBeGreaterThan(0));
            await waitFor(() => {
                const note = osmd.cursor.cursorElement.getBoundingClientRect();
                const box = container.getBoundingClientRect();
                expect(note.top).toBeGreaterThanOrEqual(box.top - 1);
                expect(note.bottom).toBeLessThanOrEqual(box.bottom + 1);
            });

            const at = osmd.cursor.iterator.CurrentMeasureIndex;
            await act(async () => osmd.render());
            expect(osmd.cursor.Hidden).toBe(false);
            expect(osmd.cursor.iterator.CurrentMeasureIndex).toBe(at);
            expect(result.current.renderVersion).toBeGreaterThan(version);

            // A hidden cursor has a zero rect and used to pull manual scrolling back
            // to the top. Turning follow off must also leave the chosen position alone.
            osmd.cursor.hide();
            container.scrollTop = 200;
            result.current.centerCursor();
            expect(container.scrollTop).toBe(200);
            rerender({ follow: false });
            osmd.cursor.show();
            result.current.centerCursor();
            expect(container.scrollTop).toBe(200);
        },
    );
});
