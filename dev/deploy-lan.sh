#!/usr/bin/env bash
# SPDX-FileCopyrightText: The Klimpi Authors
# SPDX-License-Identifier: AGPL-3.0-or-later

set -euo pipefail

site=$1
archive=$2
digest=$3
release=$4
url=$5
releases=$site/releases
current=$site/current
target=releases/$release
link=$site/.current-$release

[[ $release =~ ^lan-[0-9]{14}-[0-9a-f]{8}$ ]]
[[ $digest =~ ^[0-9a-f]{64}$ ]]
[[ -d $releases && -L $current ]]

# Keep the previous release, switch, verification and rollback under one lock.
exec 9>"$site/.deploy.lock"
flock -w 60 9
previous=$(readlink "$current")
[[ $previous =~ ^releases/[a-zA-Z0-9-]+$ && -d $site/$previous ]]
[[ ! -e $site/$target && ! -L $site/$target && ! -e $link && ! -L $link ]]

work=$(mktemp -d "$releases/.incoming-$release.XXXXXXXX")
switch_site() {
    ln -s -- "$1" "$link" && mv -Tf -- "$link" "$current"
}

cleanup() {
    local status=$?
    trap - EXIT
    trap '' INT TERM HUP
    if (( status != 0 )); then
        if [[ $(readlink "$current") == "$target" ]]; then
            if switch_site "$previous"; then
                printf 'Deployment failed. Restored %s.\n' "$previous" >&2
            else
                printf 'Could not restore %s. Check %s.\n' "$previous" "$current" >&2
            fi
        fi
        if [[ $(readlink "$current") == "$previous" ]]; then
            rm -rf -- "$site/$target"
        fi
    fi
    rm -f -- "$link"
    rm -rf -- "$work"
    exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

install -m 0600 -- "$archive" "$work/site.tar.gz"
printf '%s  %s\n' "$digest" "$work/site.tar.gz" | sha256sum -c -
next=$work/client
mkdir -m 0755 -- "$next"
tar --no-same-owner -xzf "$work/site.tar.gz" -C "$next"
chmod -R a+rX -- "$next"
test -s "$next/zh/index.html"
test -s "$next/__spa-fallback.html"
asset=$(grep -Eo '/assets/[a-zA-Z0-9_.-]+\.js' "$next/zh/index.html" | sed -n '1p')
test -s "$next$asset"

# Existing tabs may still request a lazy chunk from the previous release.
cp -aln -- "$site/$previous/assets/." "$next/assets/"
mv -T -- "$next" "$site/$target"
switch_site "$target"

check_response() {
    curl --noproxy '*' --fail --silent --show-error --max-time 10 "$url$1" -o "$work/response"
    if ! cmp -s -- "$work/response" "$site/$target/$2"; then
        printf 'Unexpected content at %s%s.\n' "$url" "$1" >&2
        return 1
    fi
}
check_response /zh/ zh/index.html
check_response "/zh/play/klimpi-deploy-check-$release/" __spa-fallback.html
check_response "$asset" "${asset#/}"
printf 'Published %s. Homepage, score fallback and JavaScript verified.\n' "$release"
