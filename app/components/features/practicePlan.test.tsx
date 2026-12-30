// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// @vitest-environment jsdom

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { todayKey } from "../../../core/daily";
import type { Hand } from "../../../core/matcher";
import type { PassagePerformance } from "../../../core/passagePerformance";
import { usePlanPerformance } from "../../hooks/usePlanPerformance";
import { m } from "../../paraglide/messages.js";
import { advanceScheduler } from "../../testing/advanceScheduler";
import { fakeScheduler } from "../../testing/fakeScheduler";
import { renderWithServices } from "../../testing/renderWithServices";
import { PlanPracticeBar } from "./planPracticeBar";
import { PracticePlan } from "./practicePlan";

const first = { id: "a", title: "Sarabande", bars: 9 };
const second = { id: "b", title: "Gigue", bars: 3 };
const known = {
    ready: true,
    isMissing: () => false,
    titleOf: () => null,
    incipitOf: () => undefined,
};
const result: PassagePerformance = {
    wrong: 0,
    missed: 0,
    total: 10,
    pauses: 0,
    longestPauseMs: 0,
    fluency: 96,
};
const hands = ["right", "left", "both"] as const;
const loop = { on: true, from: 1, to: 4 };

function Session({
    activeHand = "both",
    sequence = ["both"],
}: {
    activeHand?: Hand;
    sequence?: readonly Hand[];
}) {
    const [performance, setPerformance] = useState<PassagePerformance | null>(null);
    const { begin, feedback, lastStrike, clear } = usePlanPerformance(performance, false, () => {});
    const play = (tally: PassagePerformance) => {
        begin(first.id, first.bars, loop, activeHand, sequence);
        lastStrike();
        setPerformance({ ...tally });
    };
    return (
        <PlanPracticeBar
            id={first.id}
            measureCount={first.bars}
            loop={loop}
            activeHand={activeHand}
            hands={sequence}
            feedback={feedback}
            clearFeedback={() => {
                clear();
                setPerformance(null);
            }}
        >
            <button type="button" onClick={() => play(result)}>
                Clean
            </button>
            <button type="button" onClick={() => play({ ...result, wrong: 1, missed: 1 })}>
                Miss
            </button>
        </PlanPracticeBar>
    );
}
const passage = <Session />;

afterEach(() => {
    cleanup();
    vi.useRealTimers();
});

describe("the day's sections", () => {
    it("links to the picker and edits only one piece, including a multi-digit draft and removal", async () => {
        const { services } = renderWithServices(
            <MemoryRouter>
                <PracticePlan known={known} />
            </MemoryRouter>,
        );
        expect(screen.getByRole("link", { name: m.plan_choose() }).getAttribute("href")).toContain(
            "music/?plan=1",
        );
        await act(async () => {
            await services.practicePlan.add([{ ...first, bars: 14 }, second]);
        });
        const [a, b] = screen.getAllByRole("listitem");
        const field = within(a!).getByRole<HTMLInputElement>("spinbutton");
        fireEvent.change(field, { target: { value: "12" } });
        expect(within(a!).getByRole("link").getAttribute("href")).toContain("loop=1-4&plan=1");
        fireEvent.click(within(a!).getByRole("button", { name: m.action_save() }));
        expect(
            await within(a!).findByText(m.fingering_bars({ from: 1, to: 12, total: 14 })),
        ).toBeTruthy();
        expect(within(a!).getByRole("link").getAttribute("href")).toContain("loop=1-12&plan=1");
        expect(within(b!).getByRole("link").getAttribute("href")).toContain("loop=1-3&plan=1");
        const remove = within(a!).getByRole<HTMLButtonElement>("button", {
            name: m.plan_remove({ title: first.title }),
        });
        await waitFor(() => expect(remove.disabled).toBe(false));
        fireEvent.click(remove);
        fireEvent.click(within(a!).getByRole("button", { name: m.action_remove_confirm() }));
        expect(await screen.findByText(m.plan_progress({ done: 0, total: 1 }))).toBeTruthy();
        expect(services.practicePlan.load().map(({ id }) => id)).toEqual(["b"]);
    });

    it("reports the mistakes automatically and offers the next piece, with undo and no whole-score mastery", async () => {
        const { services, rerender } = renderWithServices(
            <StrictMode>
                <MemoryRouter>{passage}</MemoryRouter>
            </StrictMode>,
        );
        await act(async () => {
            await services.practicePlan.add([first, second]);
        });
        expect(screen.queryByText(m.plan_auto_title())).toBeNull();
        fireEvent.click(screen.getByText("Miss"));
        expect(await screen.findByText(m.plan_advice_notes())).toBeTruthy();
        expect(screen.getByText(m.plan_accuracy({ wrong: 1, missed: 1 }))).toBeTruthy();
        expect(screen.getByRole("link", { name: m.plan_next() }).getAttribute("href")).toContain(
            "play/b/?loop=1-3&plan=1",
        );
        expect(services.practicePlan.load()[0]?.sections).toHaveLength(0);
        expect(services.mastery.load(first.id)).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: m.plan_undo() }));
        await waitFor(() => expect(screen.queryByText(m.plan_auto_title())).toBeNull());
        expect(services.practicePlan.load()[0]?.study).toBeUndefined();
        fireEvent.click(screen.getByText("Clean"));
        expect(await screen.findByText(m.plan_streak())).toBeTruthy();
        const once = services.practicePlan.load();
        rerender(
            <StrictMode>
                <MemoryRouter>
                    <Session />
                </MemoryRouter>
            </StrictMode>,
        );
        expect(services.practicePlan.load()).toBe(once);
        expect(screen.queryByText(m.plan_done())).toBeNull();
        fireEvent.click(screen.getByText("Clean"));
        expect(await screen.findByText(m.plan_done())).toBeTruthy();
        expect(services.practicePlan.load()[0]?.sections[0]).toMatchObject({ to: 4, interval: 7 });
    });

    it("links to the next passage today, counts the piece once and offers only the latest undo", async () => {
        const { services } = renderWithServices(
            <MemoryRouter>
                <PracticePlan known={known} />
            </MemoryRouter>,
        );
        const plan = services.practicePlan;
        const today = todayKey(new Date());
        const rate = (stage: number) =>
            plan.change(plan.load()[0]!, today, {
                stage,
                rating: "auto",
                hand: "both",
                hands: ["both"],
                result,
            });
        await act(async () => {
            await plan.add([first, second]);
            await rate(1);
            await rate(1);
        });
        const row = within(screen.getAllByRole("listitem")[0]!);
        expect(screen.getByText(m.plan_progress({ done: 1, total: 2 }))).toBeTruthy();
        expect(row.getByText(m.fingering_bars({ from: 5, to: 8, total: 9 }))).toBeTruthy();
        expect(row.getAllByRole("link")[0]?.getAttribute("href")).toContain("loop=5-8");
        expect(row.getByRole("button", { name: m.plan_undo() })).toBeTruthy();
        await act(async () => {
            await rate(2);
        });
        expect(row.getByRole("link").getAttribute("href")).toContain("loop=5-8");
        expect(row.getByText(m.plan_streak())).toBeTruthy();
        fireEvent.click(row.getByRole("button", { name: m.plan_undo() }));
        await waitFor(() => expect(row.queryByText(m.plan_streak())).toBeNull());
        expect(row.queryByRole("button", { name: m.plan_undo() })).toBeNull();
        expect(plan.load()[0]!.sections.map((section) => section.to)).toEqual([4]);
        expect(plan.load()[1]?.sections).toEqual([]);
    });

    it("does not advance at midnight after a hard passage, keeping the other piece in place", async () => {
        vi.setSystemTime(new Date(2026, 11, 31, 23, 59));
        const scheduler = fakeScheduler();
        const { services } = renderWithServices(
            <MemoryRouter>
                <PracticePlan known={known} />
            </MemoryRouter>,
            { scheduler },
        );
        const plan = services.practicePlan;
        await act(async () => {
            await plan.add([{ ...first, handMap: "bbbbbbbbb" }, second]);
            await plan.change(plan.load()[0]!, todayKey(new Date()), {
                stage: 1,
                rating: "auto",
                hands,
                hand: "right",
                result: { ...result, wrong: 2 },
            });
        });
        expect(screen.getByText(m.plan_progress({ done: 1, total: 2 }))).toBeTruthy();
        vi.setSystemTime(new Date(2027, 0, 1));
        await advanceScheduler(scheduler, 60000);
        expect(screen.getByText(m.plan_progress({ done: 0, total: 2 }))).toBeTruthy();
        expect(screen.queryByText(m.plan_review_due())).toBeNull();
        expect(screen.getByText(m.plan_keep())).toBeTruthy();
        const links = screen.getAllByRole("listitem").flatMap((row) =>
            within(row)
                .getAllByRole("link")
                .map((link) => link.getAttribute("href")),
        );
        expect(links).toEqual(
            ["a/?loop=1-4&plan=1&hands=right", "b/?loop=1-3"].map((part) =>
                expect.stringContaining(part),
            ),
        );
    });

    it("locks the next hand until two clean runs and shows the checkpoint on the home page", async () => {
        const renderPass = (hand: Hand) => (
            <MemoryRouter>
                <Session key={hand} activeHand={hand} sequence={hands} />
            </MemoryRouter>
        );
        const { services, rerender } = renderWithServices(renderPass("both"));
        await act(async () => {
            await services.practicePlan.add([{ ...first, handMap: "bbbbbbbbb" }]);
        });
        expect(screen.queryByText("Clean")).toBeNull();
        expect(
            screen.getByRole("link", { name: m.plan_hand_next({ hand: m.hand_right() }) }),
        ).toBeTruthy();
        rerender(renderPass("right"));
        fireEvent.click(screen.getByText("Clean"));
        await screen.findByText(m.plan_streak());
        fireEvent.click(screen.getByText("Clean"));
        const next = await screen.findByRole("link", {
            name: m.plan_hand_next({ hand: m.hand_left() }),
        });
        expect(next.getAttribute("href")).toContain("hands=left");
        expect(screen.queryByText("Clean")).toBeNull();
        expect(screen.queryByText(m.plan_done())).toBeNull();
        expect(services.practicePlan.load()[0]?.sections).toHaveLength(0);
        rerender(renderPass("left"));
        expect(screen.queryByText(m.plan_auto_title())).toBeNull();
        fireEvent.change(screen.getByLabelText(m.plan_length()), { target: { value: "2" } });
        expect(screen.getByText(m.plan_resize_hint())).toBeTruthy();
        rerender(
            <MemoryRouter>
                <PracticePlan known={known} />
            </MemoryRouter>,
        );
        expect(
            within(screen.getByRole("listitem")).getByRole("link").getAttribute("href"),
        ).toContain("hands=left");
        fireEvent.click(screen.getByRole("button", { name: m.plan_undo() }));
        expect(await screen.findByText(m.plan_streak())).toBeTruthy();
        expect(
            within(screen.getByRole("listitem")).getByRole("link").getAttribute("href"),
        ).toContain("hands=right");
        expect(services.practicePlan.load()[0]?.study?.step).toBe(0);
    });

    it("leaves a failed write retryable, and refuses a changed section or a missing score", async () => {
        const { services, rerender } = renderWithServices(<MemoryRouter>{passage}</MemoryRouter>);
        await act(async () => {
            await services.practicePlan.add([first]);
        });
        const set = services.store.set;
        services.store.set = () => false;
        fireEvent.click(screen.getByText("Clean"));
        expect((await screen.findByRole("alert")).textContent).toBe(m.storage_write_failed());
        expect(screen.queryByText(m.plan_done())).toBeNull();
        expect(screen.queryByText(m.plan_streak())).toBeNull();
        services.store.set = set;
        fireEvent.click(screen.getByRole("button", { name: m.play_retry() }));
        expect(await screen.findByText(m.plan_streak())).toBeTruthy();
        expect(services.practicePlan.load()[0]?.sections).toHaveLength(0);
        const plan = services.practicePlan;
        // Never show a previous green streak as the outcome of a failed save.
        services.store.set = () => false;
        fireEvent.click(screen.getByText("Miss"));
        await screen.findByRole("alert");
        expect(screen.queryByText(m.plan_streak())).toBeNull();
        expect(plan.load()[0]?.study?.rated?.streak).toBe(1);
        services.store.set = set;
        fireEvent.click(screen.getByRole("button", { name: m.play_retry() }));
        await waitFor(() => expect(plan.load()[0]?.study?.rated?.streak).toBeUndefined());
        await act(async () => {
            await plan.change(plan.load()[0]!, todayKey(new Date()), { length: 2 });
        });
        expect(screen.getByText(m.plan_changed())).toBeTruthy();
        expect(screen.queryByText(m.plan_auto_title())).toBeNull();
        rerender(
            <MemoryRouter>
                <PracticePlan known={{ ...known, isMissing: () => true }} />
            </MemoryRouter>,
        );
        expect(screen.getByText(m.play_not_found())).toBeTruthy();
        expect(within(screen.getByRole("listitem")).queryByRole("link")).toBeNull();
    });
});
