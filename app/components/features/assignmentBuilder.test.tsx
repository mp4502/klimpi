// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { makeAssignment, MAX_NAME_LENGTH, MAX_NOTE_LENGTH } from "../../../core/assignment";
import type { AssignmentDraft } from "../../hooks/useAssignmentDraft";
import { m } from "../../paraglide/messages.js";
import { AssignmentBuilder } from "./assignmentBuilder";

const TITLE = "Minuet in G";

// A draft frozen with one step in the basket: the builder holds no state of its own,
// so a literal is the whole input.
const draft = (): AssignmentDraft => {
    const items = [{ id: "minuet" }];
    return {
        name: "",
        setName: () => {},
        description: "",
        setDescription: () => {},
        dueOn: "",
        setDueOn: () => {},
        items,
        query: "",
        setQuery: () => {},
        visible: 20,
        showMore: () => {},
        editingId: null,
        canSave: false,
        addItem: () => {},
        removeItem: () => {},
        moveItem: () => {},
        reorder: () => {},
        setItemTempo: () => {},
        setItemNote: () => {},
        draft: () => makeAssignment({ id: "demo", name: "", items }),
        reset: () => {},
        startEdit: () => {},
    };
};

afterEach(cleanup);

describe("AssignmentBuilder", () => {
    // A field that accepts what the save discards loses the teacher's work silently,
    // so each text field stops at the length makeAssignment keeps.
    it("holds a step's note and the name to the lengths the save keeps", () => {
        render(
            <AssignmentBuilder
                draft={draft()}
                pool={[{ id: "minuet", title: TITLE }]}
                titleOf={() => TITLE}
                isMissing={() => false}
                copiedDraft={false}
                onSave={() => {}}
                onDownloadDraft={() => {}}
                onShareDraft={() => {}}
                onCancelEdit={() => {}}
            />,
        );
        const note = screen.getByRole("textbox", {
            name: m.assignments_note_label({ title: TITLE }),
        });
        const name = screen.getByRole("textbox", { name: m.assignments_name_label() });
        expect(note.getAttribute("maxlength")).toBe(String(MAX_NOTE_LENGTH));
        expect(name.getAttribute("maxlength")).toBe(String(MAX_NAME_LENGTH));
    });

    it("keeps a note exactly as long as the field allows", () => {
        const note = "n".repeat(MAX_NOTE_LENGTH);
        const saved = makeAssignment({ name: "Set", items: [{ id: "minuet", note }] });
        expect(saved.items[0]?.note).toBe(note);
    });
});
