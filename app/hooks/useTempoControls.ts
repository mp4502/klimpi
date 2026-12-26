// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useRef, useState } from "react";
import { usePref } from "./usePref";
import { type RunCapture, liveTempo as nextLiveTempo } from "../../core/runCapture";
import { type TempoTrainer, type TrainerEvent, trainTempo } from "../../core/tempo";

// The play surface's tempo settings, held as one unit: the slider tempo, the adaptive
// "live" tempo that eases toward the player's own pace, the metronome's own toggles
// (on/off, subdivision, adaptive), and the two-pass tempo trainer.
// The metronome *effect* itself stays at the call site — it reads
// the keep-up transport's running flag, which is created after this hook — so this owns
// the state the metronome (and the drawer) read, not the audio loop.
export type TempoControls = {
    // The slider tempo: the reference Listen, the count and the matcher run at.
    tempo: number;
    setTempo: (value: number | ((current: number) => number)) => void;
    // The adaptive metronome's current pace, eased toward the player's note timing.
    liveTempo: number;
    // A stable reader of the live slider tempo, for transports that read it mid-play
    // without restarting (so moving the slider retimes the next step, not the loop).
    readTempo: () => number;
    // Reset the adaptive live tempo back to the slider tempo — a run starts from there.
    resyncLive: () => void;
    // Ease the adaptive tempo toward the pace read from the last two captured notes.
    easeToward: (capture: RunCapture, runTempo: number) => void;
    metronomeOn: boolean;
    setMetronomeOn: (on: boolean) => void;
    subdivision: number;
    setSubdivision: (value: number) => void;
    adaptive: boolean;
    setAdaptive: (on: boolean) => void;
    trainerOn: boolean;
    setTrainerOn: (on: boolean) => void;
    trainerTarget: number;
    setTrainerTarget: (value: number) => void;
    cleanExercise: string | null;
    train: (event: TrainerEvent) => void;
};

export function useTempoControls({
    initialTempo,
}: {
    // The piece's own tempo, the starting point for the slider, the live pace and the count.
    initialTempo: number;
}): TempoControls {
    const [dial, setDial] = useState<TempoTrainer>({
        tempo: initialTempo,
        on: false,
        target: 140,
        clean: null,
        pass: null,
    });
    const [liveTempo, setLiveTempo] = useState(initialTempo);
    const [metronomeOn, setMetronomeOn] = useState(false);
    // The metronome's voice — how finely each beat divides (1 = beats, 2 =
    // eighths, 3 = triplets, 4 = sixteenths) and whether it follows the player's
    // own pace — is set once in Settings and persists across pieces.
    const [subdivision, setSubdivision] = usePref("metronomeSubdivision");
    const [adaptive, setAdaptive] = usePref("metronomeAdaptive");
    // MIDI events can finish a lap and start another before React commits.
    // Advance one synchronous snapshot, then publish that same state to the UI.
    const dialRef = useRef(dial);
    const train = useCallback((event: Parameters<typeof trainTempo>[1]) => {
        const prior = dialRef.current;
        const next = trainTempo(prior, event);
        if (next === prior) return;
        dialRef.current = next;
        setDial(next);
        if (event.type === "finish" && next.tempo !== prior.tempo) setLiveTempo(next.tempo);
    }, []);
    const readTempo = useCallback(() => dialRef.current.tempo, []);
    const setTempo = useCallback<TempoControls["setTempo"]>(
        (value) => {
            train({
                type: "adjust",
                tempo: typeof value === "function" ? value(readTempo()) : value,
            });
        },
        [readTempo, train],
    );
    const setTrainerOn = useCallback((on: boolean) => train({ type: "adjust", on }), [train]);
    const setTrainerTarget = useCallback(
        (target: number) => train({ type: "adjust", target }),
        [train],
    );
    const resyncLive = useCallback(() => setLiveTempo(readTempo()), [readTempo]);
    const easeToward = useCallback((capture: RunCapture, runTempo: number) => {
        setLiveTempo((prev) => nextLiveTempo(capture, runTempo, prev));
    }, []);
    return {
        tempo: dial.tempo,
        setTempo,
        liveTempo,
        readTempo,
        resyncLive,
        easeToward,
        metronomeOn,
        setMetronomeOn,
        subdivision,
        setSubdivision,
        adaptive,
        setAdaptive,
        trainerOn: dial.on,
        setTrainerOn,
        trainerTarget: dial.target,
        setTrainerTarget,
        cleanExercise: dial.clean,
        train,
    };
}
