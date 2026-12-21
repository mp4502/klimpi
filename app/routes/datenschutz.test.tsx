// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { readdirSync, readFileSync } from "node:fs";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { m } from "../paraglide/messages.js";
import { cookieMaxAge, cookieName } from "../paraglide/runtime.js";
import { renderWithServices } from "../testing/renderWithServices";
import Datenschutz, { meta } from "./datenschutz";

afterEach(cleanup);

describe("Datenschutzerklärung meta", () => {
    it("keeps the privacy policy out of the search index", () => {
        const tags = meta({} as Parameters<typeof meta>[0]) as Record<string, string>[];
        expect(tags).toContainEqual({ name: "robots", content: "noindex, follow" });
    });
});

describe("Datenschutzerklärung", () => {
    it("names the controller and covers the key processing sections", () => {
        renderWithServices(<Datenschutz />);
        expect(screen.getByRole("heading", { level: 1, name: m.datenschutz_title() })).toBeTruthy();
        expect(
            screen.getByRole("heading", { name: m.datenschutz_controller_heading() }),
        ).toBeTruthy();
        expect(screen.getByText(/Bremer Platz 7/)).toBeTruthy();
        // The processing actually described: hosting/logs, local storage, and rights.
        expect(screen.getByRole("heading", { name: m.datenschutz_hosting_heading() })).toBeTruthy();
        expect(
            screen.getByRole("heading", { name: m.datenschutz_localstorage_heading() }),
        ).toBeTruthy();
        expect(screen.getByRole("heading", { name: m.datenschutz_rights_heading() })).toBeTruthy();
    });

    it("shows the machine-translation notice on a non-German locale, linking to the original", () => {
        // The shared test setup pins getLocale to the base locale (en), so the page
        // renders a translation and carries the notice back to the German original.
        renderWithServices(<Datenschutz />);
        const link = screen.getByRole("link", { name: m.legal_mt_view_original() });
        expect(link.getAttribute("href")).toBe("/de/datenschutz/");
    });
});

// Every catalogue, read straight from messages/, so a locale that still tells its readers
// there is no cookie fails here rather than only in the language the tests render.
const catalogues = readdirSync("messages")
    .filter((file) => file.endsWith(".json"))
    .map((file) => ({
        locale: file.slice(0, -".json".length),
        messages: JSON.parse(readFileSync(`messages/${file}`, "utf8")) as Record<string, string>,
    }));

// The language switcher writes paraglide's locale cookie, and the edge reads it to answer
// the bare "/". The notice has to say so: its name, its lifetime and where it goes.
describe("the locale cookie in the privacy notice", () => {
    it("has a section of its own that names the cookie", () => {
        renderWithServices(<Datenschutz />);
        expect(screen.getByRole("heading", { name: m.datenschutz_cookie_heading() })).toBeTruthy();
        expect(screen.getByText(new RegExp(cookieName))).toBeTruthy();
    });

    it.each(catalogues)("names the cookie and its lifetime in $locale", ({ messages }) => {
        const body = messages.datenschutz_cookie_body ?? "";
        expect(body).toContain(cookieName);
        expect(body).toContain(String(cookieMaxAge / (60 * 60 * 24)));
    });

    it("no longer says there are no cookies", () => {
        const en = catalogues.find((one) => one.locale === "en")?.messages ?? {};
        const de = catalogues.find((one) => one.locale === "de")?.messages ?? {};
        expect(en.datenschutz_short_body).not.toMatch(/no cookies/i);
        expect(de.datenschutz_short_body).not.toMatch(/keine Cookies/i);
    });
});
