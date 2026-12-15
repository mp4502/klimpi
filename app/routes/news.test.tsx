// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { act, cleanup, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Release } from "../../core/changelog";
import { LATEST_RELEASES } from "../../core/newsLatest";
import { overwriteGetLocale } from "../paraglide/runtime.js";
import { renderWithServices } from "../testing/renderWithServices";
import NewsRoute, { links } from "./news";

vi.mock("../../core/newsLatest", () => ({
    LATEST_RELEASES: [
        {
            date: "2026-12-16",
            label: null,
            entries: [
                {
                    body: "**Loop.**",
                    zh: "**循环** [试弹](/play/scale-c-major?loop=1-1)",
                    twip: true,
                },
            ],
        },
        { date: "2026-12-15", label: "night", entries: [{ body: "Earlier", twip: true }] },
    ],
}));

afterEach(() => {
    cleanup();
    overwriteGetLocale(() => "en");
});

describe("the changes in the running page", () => {
    const older: Release = {
        date: "2026-12-15",
        label: "morning",
        entries: [{ body: "Old news", twip: true }],
    };
    const mount = (feed: Release[] | null) =>
        renderWithServices(
            <MemoryRouter>
                <NewsRoute />
            </MemoryRouter>,
            { news: { releases: async () => feed } },
        );

    it("shows the bundled translation immediately and keeps it offline", async () => {
        overwriteGetLocale(() => "zh");
        await act(async () => {
            mount(null);
        });
        expect(screen.getByText("循环").closest("[lang]")?.getAttribute("lang")).toBe("zh");
        expect(screen.getByText("Earlier").closest("[lang]")?.getAttribute("lang")).toBe("en");
        expect(screen.getByRole("link", { name: "试弹" }).getAttribute("href")).toBe(
            "/zh/play/scale-c-major/?loop=1-1",
        );
        expect(screen.getByText("2026-12-16")).toBeTruthy();
    });

    it("keeps the newest entry when a cached archive starts one release late", async () => {
        mount([...LATEST_RELEASES.slice(1), older]);
        await screen.findByText("Old news");
        expect(screen.getByText("Loop.")).toBeTruthy();
        expect(screen.getAllByText("Earlier")).toHaveLength(1);
        expect(screen.queryByText("循环")).toBeNull();
    });

    it("does not advertise another build even if its feed has already arrived", async () => {
        const next = { ...older, date: "2026-12-17", entries: [{ body: "Future", twip: true }] };
        mount([next, ...LATEST_RELEASES, older]);
        await screen.findByText("Old news");
        expect(screen.queryByText("Future")).toBeNull();
        expect(screen.getAllByText("Loop.")).toHaveLength(1);
        expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(3);
    });
});

const preloadedFont = (): string | null => {
    const found = links().find((link) => "as" in link && link.as === "font");
    return found && "href" in found ? String(found.href) : null;
};

// The archive includes English entries on all twenty-six localised pages, so this page
// needs the Latin subset whatever its chrome is in. A page that does
// not ask for that subset gets it from the stylesheet instead, paints in a fallback and
// re-lays itself out — which on a page of dense prose is a whole viewport of movement, and
// is what failed the layout-shift budget on the Greek run at 0.157 against 0.1.

describe("the font this page asks for", () => {
    it("asks for the Latin subset where the interface is in another script", () => {
        for (const locale of ["el", "ru", "uk", "sr"] as const) {
            overwriteGetLocale(() => locale);
            expect(preloadedFont()).toMatch(/latin/);
        }
    });

    it("asks for it where the reader's own system fonts draw the interface", () => {
        // A CJK page preloads no interface font, and the entries are still English.
        for (const locale of ["ja", "ko", "zh"] as const) {
            overwriteGetLocale(() => locale);
            expect(preloadedFont()).toMatch(/latin/);
        }
    });

    it("asks for nothing extra where the root already preloads Latin", () => {
        for (const locale of ["en", "de", "pl"] as const) {
            overwriteGetLocale(() => locale);
            expect(links()).toEqual([]);
        }
    });
});
