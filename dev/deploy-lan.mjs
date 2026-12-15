// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { execFileSync, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
    copyFileSync,
    cpSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    realpathSync,
    rmSync,
    statSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { writeOfflineLists } from "./stamp-sw.mjs";

const local = ".local";
const configFile = `${local}/lan-deploy.json`;
const knownHosts = `${local}/lan-deploy.known_hosts`;

function readConfig() {
    if (!existsSync(configFile) || !existsSync(knownHosts)) {
        throw new Error(`Set up ${configFile} and ${knownHosts} first. See DEVELOPMENT.md.`);
    }
    const {
        target,
        identityFile = join(homedir(), ".ssh", "id_rsa"),
        helpLocales = [],
    } = JSON.parse(readFileSync(configFile, "utf8"));
    if (typeof target !== "string" || !/^[\w-]+@[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(target)) {
        throw new Error(`Expected an SSH target of the form user@host in ${configFile}.`);
    }
    if (typeof identityFile !== "string" || !existsSync(identityFile)) {
        throw new Error(`The SSH identity file set in ${configFile} is missing.`);
    }
    if (
        !Array.isArray(helpLocales) ||
        helpLocales.some((locale) => typeof locale !== "string" || !/^[a-z]{2}$/.test(locale))
    ) {
        throw new Error(`Expected helpLocales to be a list of locale codes in ${configFile}.`);
    }
    return { target, identityFile, helpLocales };
}

function snapshot(work) {
    const files = execFileSync(
        "git",
        ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
        {
            encoding: "utf8",
            maxBuffer: 32 * 1024 * 1024,
        },
    );
    for (const file of new Set(files.split("\0"))) {
        if (!file || file.startsWith(".local/") || !existsSync(file)) {
            continue;
        }
        const destination = join(work, file);
        mkdirSync(dirname(destination), { recursive: true });
        copyFileSync(file, destination);
    }
    const pluginCache = "project.inlang/cache";
    if (existsSync(pluginCache)) {
        cpSync(pluginCache, join(work, pluginCache), { recursive: true });
    }

    // The build writes both generated messages and dependency tooling caches.
    // Give it its own copies so the running dev server keeps its original tree.
    const copy = spawnSync(
        "robocopy.exe",
        [
            "node_modules",
            join(work, "node_modules"),
            "/E",
            "/XJ",
            "/MT:12",
            "/R:1",
            "/W:1",
            "/XD",
            ".vite",
            ".vite-temp",
            "/NFL",
            "/NDL",
            "/NJH",
            "/NJS",
            "/NP",
        ],
        { stdio: "inherit" },
    );
    if (copy.error || copy.status === null || copy.status >= 8) {
        throw copy.error ?? new Error(`Dependency copy failed (robocopy exit ${copy.status}).`);
    }
}

function buildSite(work, helpLocales) {
    const env = { ...process.env };
    delete env.KLIMPI_LOCALE;
    delete env.KLIMPI_ROOT_ONLY;
    delete env.KLIMPI_INLANG_PROJECT;
    if (env.PLAYWRIGHT_BROWSERS_PATH && env.PLAYWRIGHT_BROWSERS_PATH !== "0") {
        env.PLAYWRIGHT_BROWSERS_PATH = resolve(env.PLAYWRIGHT_BROWSERS_PATH);
    }
    const options = { cwd: work, env, stdio: "inherit" };
    execFileSync(process.execPath, ["dev/check-node-modules.mjs"], options);
    // The build's upstream postbuild hook uses POSIX environment assignments.
    execFileSync("cmd.exe", ["/d", "/c", "npm.cmd --ignore-scripts run build"], options);
    execFileSync(process.execPath, ["dev/spa-fallback.mjs"], options);
    const client = join(work, "build", "client");
    if (helpLocales.length > 0) {
        execFileSync(
            process.execPath,
            [
                "dev/help-screenshots.mjs",
                `--locales=${helpLocales.join(",")}`,
                "--out=build/client/help",
            ],
            options,
        );
        const { locales } = JSON.parse(
            readFileSync(join(work, "project.inlang/settings.json"), "utf8"),
        );
        writeOfflineLists(locales, client);
    }
    return client;
}

function deploy() {
    const { target, identityFile, helpLocales } = readConfig();
    const url = `http://${target.split("@")[1]}`;
    const release = `lan-${new Date().toISOString().slice(0, 19).replace(/\D/g, "")}-${randomBytes(4).toString("hex")}`;
    const sshOptions = [
        "-o",
        "BatchMode=yes",
        "-o",
        "StrictHostKeyChecking=yes",
        "-o",
        `UserKnownHostsFile="${realpathSync(knownHosts).replaceAll("\\", "/")}"`,
        "-o",
        "ConnectTimeout=8",
        "-o",
        "ServerAliveInterval=15",
        "-o",
        "ServerAliveCountMax=2",
        "-o",
        "IdentitiesOnly=yes",
        "-i",
        identityFile,
    ];
    const ssh = (command, options = {}) =>
        execFileSync("ssh.exe", [...sshOptions, target, command], {
            encoding: "utf8",
            stdio: ["pipe", "inherit", "inherit"],
            ...options,
        });
    console.log(`Checking SSH and Nginx on ${target}...`);
    ssh("sudo -n test -L /srv/klimpi/current && systemctl is-active nginx.service");

    const localDirectory = realpathSync(local);
    if (dirname(localDirectory) !== realpathSync(".")) {
        throw new Error("The deployment work directory must be inside this checkout.");
    }
    const work = mkdtempSync(join(localDirectory, "lan-build-"));
    try {
        console.log("Building a separate copy of the working tree...");
        snapshot(work);
        const client = buildSite(work, helpLocales);
        if (!statSync(join(client, "zh", "index.html")).isFile()) {
            throw new Error("The build did not produce the Chinese homepage.");
        }
        const archive = join(work, "site.tar.gz");
        execFileSync("tar.exe", ["-czf", archive, "-C", client, "."], { stdio: "inherit" });
        const hash = createHash("sha256").update(readFileSync(archive)).digest("hex");

        console.log(`Uploading ${release}...`);
        const incoming = ssh('umask 077; mktemp -d "$HOME/.klimpi-deploy.XXXXXXXX"', {
            stdio: ["ignore", "pipe", "inherit"],
        }).trim();
        if (!/^\/(?:[\w-]+\/)*\.klimpi-deploy\.[a-zA-Z0-9]{8}$/.test(incoming)) {
            throw new Error("Unexpected remote staging path.");
        }
        try {
            execFileSync(
                "scp.exe",
                [...sshOptions, "site.tar.gz", `${target}:${incoming}/site.tar.gz`],
                {
                    cwd: work,
                    stdio: "inherit",
                },
            );
            ssh(
                `sudo -n bash -s -- /srv/klimpi '${incoming}/site.tar.gz' ${hash} ${release} ${url}`,
                {
                    input: readFileSync(join(work, "dev", "deploy-lan.sh"), "utf8").replaceAll(
                        "\r\n",
                        "\n",
                    ),
                },
            );
        } finally {
            try {
                ssh(`rm -f -- '${incoming}/site.tar.gz' && rmdir -- '${incoming}'`);
            } catch {
                console.error(`Could not remove the temporary upload at ${incoming}.`);
            }
        }
        console.log(`Klimpi is ready at ${url}/zh/`);
    } finally {
        try {
            const resolved = realpathSync(work);
            if (
                dirname(resolved) === localDirectory &&
                basename(resolved).startsWith("lan-build-")
            ) {
                rmSync(resolved, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
            } else {
                console.error(`Skipped cleanup of unexpected local build path ${resolved}.`);
            }
        } catch (error) {
            console.error(`Could not remove the temporary build at ${work}. ${error.message}`);
        }
    }
}

try {
    deploy();
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
