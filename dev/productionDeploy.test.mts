// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

type Job = { if?: string; needs?: string | string[] };
type Workflow = { on?: Record<string, unknown>; jobs?: Record<string, Job> };

const read = (file: string) =>
    parse(
        readFileSync(new URL(`../.github/workflows/${file}`, import.meta.url), "utf8"),
    ) as Workflow;

// `workflow_dispatch` lets anyone with write access start a run from any branch, so a
// workflow that deploys to production must refuse every ref but main itself, or a branch
// nobody reviewed reaches klimpi.app.
const ON_MAIN = "github.ref == 'refs/heads/main'";

const jobsHolding = (workflow: Workflow, secret: string) =>
    Object.entries(workflow.jobs ?? {}).filter(([, job]) => JSON.stringify(job).includes(secret));

describe("the website deploy", () => {
    const workflow = read("website.yml");

    it("can still be started by hand", () => {
        expect(workflow.on).toHaveProperty("workflow_dispatch");
    });

    it("uploads to production only from main", () => {
        const deploying = jobsHolding(workflow, "secrets.CLOUDFLARE_API_TOKEN");
        expect(deploying.map(([name]) => name)).toEqual(["deploy"]);
        for (const [, job] of deploying) {
            expect(job.if).toBe(ON_MAIN);
        }
    });

    // Every build job hangs off this one, so a run from a branch builds nothing either.
    it("builds nothing from any other branch", () => {
        expect(workflow.jobs?.setup?.if).toBe(ON_MAIN);
    });
});

describe("the API deploy", () => {
    const workflow = read("api.yml");

    // Preview is a Worker of its own and may come from any branch; production may not.
    it("deploys the production Worker only from main", () => {
        const deploying = jobsHolding(workflow, "secrets.CLOUDFLARE_API_TOKEN");
        expect(deploying.map(([name]) => name)).toEqual(["deploy"]);
        for (const [, job] of deploying) {
            expect(job.if).toBe(`github.event.inputs.environment != 'production' || ${ON_MAIN}`);
        }
    });
});
