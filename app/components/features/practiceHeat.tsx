// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useServices } from "../../contexts/services";
import { usePref } from "../../hooks/usePref";
import { paintPracticeHeat, scoreSvg } from "../../lib/scoreColor";
import { m } from "../../paraglide/messages.js";
import { usePlayPiece, usePlayShell } from "./playSession";

export function PracticeHeat() {
    const { id, ephemeral, score } = usePlayPiece();
    const { containerRef, fullscreen } = usePlayShell();
    const [show] = usePref("practiceHeat");
    const store = useServices().practiceHeat;
    const heat = useSyncExternalStore(
        store.subscribe,
        () => (show && !ephemeral ? store.load(id) : null),
        () => null,
    );
    const { measureBoxes, renderVersion } = score;
    // A resize or a focused range can replace the entire page. Use its
    // already measured boxes; never walk the live practice cursor here.
    // biome-ignore lint/correctness/useExhaustiveDependencies: each engraving owns a different SVG and bar geometry.
    useEffect(() => {
        const svg = scoreSvg(containerRef.current);
        if (svg && heat) return paintPracticeHeat(svg, measureBoxes(), heat);
    }, [containerRef, heat, measureBoxes, renderVersion]);

    // The numbers also identify the strongest marks without relying on colour.
    // biome-ignore lint/correctness/useExhaustiveDependencies: a new engraving may show a different set of bars.
    const hardest = useMemo(
        () =>
            heat
                ? measureBoxes()
                      .map((box) => box.measure + 1)
                      .filter((bar) => heat[bar])
                      .sort((a, b) => heat[b]! - heat[a]! || a - b)
                      .slice(0, 5)
                : [],
        [heat, measureBoxes, renderVersion],
    );
    if (!hardest.length) return null;
    return (
        <p
            className={
                fullscreen
                    ? "sr-only"
                    : "flex flex-wrap items-center gap-2 px-2 py-1 text-sm text-(--score-ink)"
            }
        >
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-warn-solid" />
            <span>{m.practice_heat_toggle()}</span>
            <span className="font-semibold tabular-nums">{hardest.join(" · ")}</span>
        </p>
    );
}
