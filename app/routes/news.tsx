// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from "react";
import { LocalizedLink } from "../components/ui/localizedLink";
import { PageHeader } from "../components/ui/pageHeader";
import { headingFor, type Release } from "../../core/changelog";
import { LATEST_RELEASES } from "../../core/newsLatest";
import { type Part, paragraphs } from "../../core/newsMarkup";
import { routeMeta } from "../../core/site";
import { INTER_LATIN, fontPreload, interSubsetFor } from "../lib/fontPreload";
import { useAsyncEffect } from "../hooks/useAsyncEffect";
import { useNewsSource } from "../contexts/services";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import type { Route } from "./+types/news";

// What changed, on the site rather than in a file on a code-hosting service.
//
// Klimpi has no versions and no releases, so the changelog is the only record of what
// happened and when — and it lived in NEWS.md, which a player has to leave the site to
// read. The page ships with the newest releases in its own document and fetches the rest.

export function meta(_args: Route.MetaArgs) {
    return routeMeta(m.news_title(), m.meta_news_description());
}

// The archive and entries without a translation use English in every locale, so
// this page always needs the Latin subset.
//
// Without it the subset is discovered from the stylesheet, and the page repaints in a
// fallback first: on a Greek run that was a single shift of 0.157 against a budget of 0.1,
// because a page of dense prose has a whole viewport of it to move.
export const links: Route.LinksFunction = () =>
    interSubsetFor(getLocale()) === INTER_LATIN ? [] : [fontPreload(INTER_LATIN)];

function Inline({ parts }: { parts: Part[] }) {
    return (
        <>
            {parts.map((part, index) => {
                // The parts of one paragraph, which has no id of its own to key on: the
                // list is rebuilt from the same string every render, so the index is the
                // identity here rather than a stand-in for one.
                const key = `${part.kind}:${index}:${part.text}`;
                if (part.kind === "bold") {
                    return <strong key={key}>{part.text}</strong>;
                }
                if (part.kind === "code") {
                    return (
                        <code key={key} className="rounded bg-subtle px-1 text-[0.9em]">
                            {part.text}
                        </code>
                    );
                }
                if (part.kind === "link") {
                    const className = "font-medium text-accent-strong underline";
                    return part.href.startsWith("/") && !part.href.startsWith("//") ? (
                        <LocalizedLink key={key} to={part.href} className={className}>
                            {part.text}
                        </LocalizedLink>
                    ) : (
                        <a key={key} href={part.href} className={className}>
                            {part.text}
                        </a>
                    );
                }
                return <span key={key}>{part.text}</span>;
            })}
        </>
    );
}

export default function NewsRoute() {
    const news = useNewsSource();
    const chinese = getLocale() === "zh";
    const [archive, setArchive] = useState<Release[]>([]);

    useAsyncEffect(
        (alive) => {
            news.releases().then((all) => {
                const last = LATEST_RELEASES.at(-1);
                if (!alive() || !all || !last) {
                    return;
                }
                // /news.json may be cached by an older worker, or already describe a
                // newer build. Only append history after the last bundled release.
                const index = all.findIndex(
                    (release) => release.date === last.date && release.label === last.label,
                );
                setArchive(index < 0 ? [] : all.slice(index + 1));
            });
        },
        [news.releases],
    );

    return (
        <main className="mx-auto max-w-3xl space-y-8 p-6 font-sans">
            <PageHeader title={m.news_title()} hint={m.news_intro()} />

            {/* The archive is English unless an entry has a translation. */}
            <div lang="en" className="space-y-10">
                {[...LATEST_RELEASES, ...archive].map((release) => (
                    <section key={`${release.date}:${release.label ?? ""}`} className="space-y-3">
                        <h2 className="font-semibold text-lg">
                            <time dateTime={release.date}>
                                {chinese
                                    ? [release.date, release.label].filter(Boolean).join(" — ")
                                    : headingFor(release)}
                            </time>
                        </h2>
                        <div className="space-y-4">
                            {release.entries.map((entry) => {
                                const zh = chinese && entry.zh;
                                return (
                                    <div
                                        key={entry.body.slice(0, 80)}
                                        lang={zh ? "zh" : "en"}
                                        className="space-y-2"
                                    >
                                        {paragraphs(zh || entry.body).map((parts) => (
                                            <p
                                                key={parts.map((part) => part.text).join("")}
                                                className="text-muted text-sm leading-relaxed"
                                            >
                                                <Inline parts={parts} />
                                            </p>
                                        ))}
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                ))}
            </div>
        </main>
    );
}
