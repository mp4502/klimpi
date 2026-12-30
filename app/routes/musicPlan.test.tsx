// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import {
    createMemoryRouter,
    MemoryRouter,
    Route,
    RouterProvider,
    Routes,
    useLocation,
} from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Score } from "../../core/score";
import { memoryStore } from "../adapters/memoryStore";
import { localizedHref } from "../components/ui/href";
import { saveUserScore } from "../lib/catalog";
import { m } from "../paraglide/messages.js";
import type { SongSource } from "../stores/songSource";
import { fakeScheduler } from "../testing/fakeScheduler";
import { renderWithServices } from "../testing/renderWithServices";
import Music from "./music";

afterEach(cleanup);

const song = {
    id: "waltz",
    title: "Evening Waltz",
    composer: "A. Tune",
    tempo: 90,
    beatsPerBar: 3,
    license: "CC0-1.0",
    grade: 2,
    cost: 1,
    bars: 99,
};
const study = { ...song, id: "study", title: "Sunrise Study", kind: "study" as const };
const local = { ...song, id: "local", title: "Midday March" };
const score = (row: typeof song, bars: number): Score => ({
    ...row,
    bundled: false,
    description: "",
    xml: `<score-partwise><part id="P1">${"<measure/>".repeat(bars)}</part></score-partwise>`,
});

function Destination() {
    const { pathname, hash } = useLocation();
    return <p>{pathname + hash}</p>;
}

function mount(
    resolve: SongSource["resolve"] = async () => score(song, 7),
    initial = "/music?plan=1",
) {
    const store = memoryStore();
    saveUserScore(store, score(local, 2));
    return renderWithServices(
        <MemoryRouter initialEntries={[initial]}>
            <Routes>
                <Route path="/music" element={<Music />} />
                <Route path="*" element={<Destination />} />
            </Routes>
        </MemoryRouter>,
        {
            store,
            exercises: {
                manifest: async () => [study],
                resolve: async (id) => (id === study.id ? score(study, 8) : null),
            },
            songs: {
                manifest: async () => [song, study],
                builtins: async () => [],
                fetchXml: async () => null,
                resolve,
            },
        },
    );
}

const choose = async (name: RegExp) =>
    fireEvent.click(await screen.findByRole("checkbox", { name }));
const add = (count: number) =>
    fireEvent.click(screen.getByRole("button", { name: m.plan_add({ count }) }));
const reachedPlan = () => screen.findByText(localizedHref("/#practice-plan"));

describe("choosing music for a practice plan", () => {
    it("reaches the plan when a quick search settles during a slow home navigation", async () => {
        const scheduler = fakeScheduler();
        const store = memoryStore();
        saveUserScore(store, score(local, 2));
        const started = Promise.withResolvers<void>();
        const home = Promise.withResolvers<null>();
        const router = createMemoryRouter(
            [
                { path: "/music", element: <Music /> },
                {
                    path: "*",
                    element: <Destination />,
                    loader: () => {
                        started.resolve();
                        return home.promise;
                    },
                },
            ],
            { initialEntries: ["/music?plan=1"] },
        );
        const { services } = renderWithServices(<RouterProvider router={router} />, {
            store,
            scheduler,
            fetcher: async () => Response.json([]),
        });
        fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "midday" } });
        await choose(/Midday March/);
        await act(async () => {
            add(1);
            await started.promise;
        });
        expect(services.practicePlan.load()).toMatchObject([{ id: local.id }]);

        // Let the search's delayed address update fall due while the old shelf
        // is still mounted, then allow the destination to render.
        await act(async () => scheduler.advance(1000));
        await act(async () => home.resolve(null));
        expect(screen.getByText(localizedHref("/#practice-plan"))).toBeTruthy();
    });

    it("keeps selections across searches and adds actual score lengths in selection order", async () => {
        const resolve = vi.fn(async () => ({
            ...score(song, 7),
            xml: `<score-partwise><part id="P1">
                <measure><attributes><staves>2</staves></attributes>
                    <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><staff>1</staff></note>
                </measure>
                <measure>
                    <note><pitch><step>C</step><octave>3</octave></pitch><duration>1</duration><staff>2</staff></note>
                </measure>
                ${"<measure/>".repeat(5)}
            </part></score-partwise>`,
        }));
        const { services } = mount(resolve, "/music");
        fireEvent.click(await screen.findByRole("button", { name: m.plan_choose() }));
        await choose(/Sunrise Study/);
        fireEvent.change(screen.getByRole("searchbox"), { target: { value: "midday" } });
        await choose(/Midday March/);
        fireEvent.change(screen.getByRole("searchbox"), { target: { value: "evening" } });
        await choose(/Evening Waltz/);
        expect(resolve).not.toHaveBeenCalled();
        add(3);
        await reachedPlan();
        expect(resolve).toHaveBeenCalledExactlyOnceWith(song.id);
        expect(services.practicePlan.load()).toMatchObject([
            { id: study.id, bars: 8, length: 4 },
            { id: local.id, bars: 2, length: 2 },
            { id: song.id, bars: 7, length: 4, handMap: "rl-----" },
        ]);
    });

    it("saves nothing when one score is unavailable and can retry the batch", async () => {
        let offline = true;
        const { services } = mount(async () => (offline ? "unavailable" : score(song, 5)));
        await choose(/Sunrise Study/);
        await choose(/Evening Waltz/);
        add(2);
        expect((await screen.findByRole("alert")).textContent).toContain(song.title);
        expect(services.practicePlan.load()).toEqual([]);
        offline = false;
        add(2);
        await reachedPlan();
        expect(services.practicePlan.load()).toHaveLength(2);
    });

    it("lets the player drop an unreadable score even when a new filter hides it", async () => {
        const { services } = mount(async () => score(song, 0));
        await choose(/Evening Waltz/);
        fireEvent.change(screen.getByRole("searchbox"), { target: { value: "midday" } });
        await choose(/Midday March/);
        add(2);
        fireEvent.click(await screen.findByRole("button", { name: /Evening Waltz/ }));
        add(1);
        await reachedPlan();
        expect(services.practicePlan.load()).toMatchObject([{ id: local.id }]);
    });

    it("disables existing entries and keeps the picker open on a refused save", async () => {
        const { services } = mount();
        await act(async () => {
            await services.practicePlan.add([study]);
        });
        const added = await screen.findByRole<HTMLInputElement>("checkbox", {
            name: /Sunrise Study/,
        });
        expect(added.disabled).toBe(true);
        expect(added.checked).toBe(true);
        services.store.set = () => false;
        await choose(/Midday March/);
        add(1);
        expect((await screen.findByRole("alert")).textContent).toBe(m.storage_write_failed());
        expect(services.practicePlan.load()).toMatchObject([{ id: study.id }]);
    });

    it("discards a delayed score if picking was cancelled during the fetch", async () => {
        const late = Promise.withResolvers<Score>();
        const { services } = mount(() => late.promise);
        await choose(/Evening Waltz/);
        add(1);
        fireEvent.click(screen.getByRole("button", { name: m.action_cancel() }));
        await act(async () => late.resolve(score(song, 9)));
        expect(await screen.findByRole("button", { name: m.plan_choose() })).toBeTruthy();
        expect(services.practicePlan.load()).toEqual([]);
    });
});
