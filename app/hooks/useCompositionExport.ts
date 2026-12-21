// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useState } from "react";
import { midiFileFor, shareCodeFor, toMusicXml, type Composition } from "../../core/composition";
import { downloadMidi as saveMidi, downloadMusicXml as saveMusicXml } from "../lib/download";
import { fileStem } from "../lib/printScore";
import { useCopied } from "./useCopied";
import { localizedHref } from "../components/ui/href";
import { copyText } from "../lib/clipboard";

// The three ways a take leaves the page: a share link on the clipboard (with the
// transient "copied" flash), a Standard MIDI File, and MusicXML. Each reports a
// compose_export naming the format and the take's shape — instrumented here, at the
// one hook all three buttons drive, so the export bar stays presentational.
export function useCompositionExport(composition: Composition, title: string) {
    const [copied, flashCopied] = useCopied();
    // The take a share was refused for, being too long for a link. Holding the take
    // rather than a flag clears the notice by itself once the take changes.
    const [refused, setRefused] = useState<Composition | null>(null);

    const share = useCallback(() => {
        const code = shareCodeFor(composition);
        if (code === null) {
            setRefused(composition);
            return;
        }
        setRefused(null);
        const url = `${window.location.origin}${localizedHref("/compose")}?c=${code}`;
        // Only a landed clipboard write counts as a share.
        void copyText(url).then((landed) => {
            if (landed) {
                flashCopied();
            }
        });
    }, [composition, flashCopied]);

    const downloadMidi = useCallback(() => {
        saveMidi(midiFileFor(composition), fileStem(title));
    }, [composition, title]);

    const downloadMusicXml = useCallback(() => {
        saveMusicXml(toMusicXml(composition, { title }), fileStem(title));
    }, [composition, title]);

    return {
        copied: copied !== null,
        tooLong: refused === composition,
        share,
        downloadMidi,
        downloadMusicXml,
    };
}
