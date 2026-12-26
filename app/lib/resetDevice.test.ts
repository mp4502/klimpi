// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { SCHEMA_VERSION } from "../../core/schema";
import { SCHEMA_KEY } from "../adapters/versionedStore";
import { withDeniedStorage } from "../testing/deniedStorage";
import { browserStore } from "../adapters/browserStore";
import { resetDevice } from "./resetDevice";

afterEach(() => localStorage.clear());

describe("resetDevice", () => {
    it("clears every klimpi key and leaves others untouched", () => {
        // The version guard stamps a fresh store at import. Seed the marker
        // explicitly so running this after a storage clear tests the same five keys.
        localStorage.setItem(SCHEMA_KEY, String(SCHEMA_VERSION));
        localStorage.setItem("klimpi:prefs", "{}");
        localStorage.setItem("klimpi:mastery:scale-c-major", "{}");
        localStorage.setItem("klimpi:heat:scale-c-major", '{"7":4}');
        localStorage.setItem("klimpi:scores", "[]");
        localStorage.setItem("other-app", "keep");

        const cleared = resetDevice(browserStore);

        expect(cleared).toBe(5);
        expect(localStorage.getItem(SCHEMA_KEY)).toBeNull();
        expect(localStorage.getItem("klimpi:prefs")).toBeNull();
        expect(localStorage.getItem("klimpi:mastery:scale-c-major")).toBeNull();
        expect(localStorage.getItem("klimpi:heat:scale-c-major")).toBeNull();
        expect(localStorage.getItem("klimpi:scores")).toBeNull();
        expect(localStorage.getItem("other-app")).toBe("keep");
    });

    it("clears nothing on a fresh device", () => {
        expect(resetDevice(browserStore)).toBe(0);
    });
});

describe("resetDevice under denied storage", () => {
    it("clears nothing rather than throwing when storage is blocked", () => {
        expect(withDeniedStorage(() => resetDevice(browserStore))).toBe(0);
    });
});
