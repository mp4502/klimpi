// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useId, useState } from "react";
import { spokenKeyIn } from "../../../core/noteNaming";
import { tempoTerm } from "../../../core/tempoTerm";
import { useDismissable } from "../../hooks/useDismissable";
import { useNoteNaming } from "../../hooks/useNoteNaming";
import { pitchName } from "../../lib/noteNames";
import { m } from "../../paraglide/messages.js";
import { Bpm } from "../ui/bpm";
import { noteWords } from "../ui/noteWords";
import { BumpValue } from "../ui/stepper";
import { ToggleIconButton } from "../ui/toggleIconButton";
import { Button, IconButton } from "../ui/button";
import {
    CloseIcon,
    FingersIcon,
    NotesIcon,
    PlayIcon,
    RotateIcon,
    SpeakerIcon,
    StopIcon,
} from "../ui/icons";
import { FullScreen, Show } from "./conditional";
import { planHandLabel, PlanRunProgress } from "./planSection";
import { usePlayPiece, usePlayShell, usePlaySetup, usePlayRun } from "./playSession";
import { PlayKeyboardControls } from "./scoreCanvas";
import { ScorePaperPicker } from "./scorePaperPicker";
import { TEMPO_MIN } from "../../../core/playback";

// Reserve room beside the play controls. A hint over the paper can hide
// the beat dots or a fingering, particularly on a phone in landscape.
function PitchFeedback() {
    const { pitchHint } = usePlayRun();
    const { aids } = usePlaySetup();
    const naming = useNoteNaming();
    const pair =
        pitchHint && aids.noteHints !== "never"
            ? {
                  played: pitchName(pitchHint.played, naming, pitchHint.playedSpelling),
                  target: pitchName(pitchHint.target, naming, pitchHint.targetSpelling),
                  spoken: m.pitch_hint_correction({
                      played: spokenKeyIn(
                          pitchHint.played,
                          naming,
                          noteWords(),
                          pitchHint.playedSpelling,
                      ),
                      target: spokenKeyIn(
                          pitchHint.target,
                          naming,
                          noteWords(),
                          pitchHint.targetSpelling,
                      ),
                  }),
              }
            : null;
    return (
        <div
            role="status"
            aria-atomic="true"
            className="pointer-events-none flex h-11 min-w-0 grow basis-24 items-center justify-center"
        >
            {pitchHint && (
                <span
                    key={pitchHint.seq}
                    data-pitch-hint={pitchHint.kind}
                    className="inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 rounded-lg border border-warn-line bg-warn-surface px-2 py-0.5 text-center text-xs leading-4 text-warn-ink sm:text-sm sm:leading-4"
                >
                    <strong>
                        {pitchHint.kind === "octave"
                            ? m.pitch_hint_octave()
                            : pitchHint.kind === "neighbour"
                              ? m.pitch_hint_neighbour()
                              : m.pitch_hint_other()}
                    </strong>
                    {pair && (
                        <>
                            <span
                                aria-hidden="true"
                                className="whitespace-nowrap font-medium tabular-nums"
                            >
                                {pair.played} → {pair.target}
                            </span>
                            <span className="sr-only"> {pair.spoken}</span>
                        </>
                    )}
                </span>
            )}
        </div>
    );
}

// The play controls. Full screen keeps only what you reach for WHILE playing — Listen,
// Practice/Stop, progress, restart, tempo, and the fingering-editor workspace. Settings
// belong to the run you set up before playing, not mid-flight, so the whole run-setup
// panel lives inline before play, folded behind a disclosure, and full screen carries no
// settings of its own. Every button drives a session action; the bar holds no state but
// the tempo popover's.
export function PlayTransport() {
    const { ready, plan, passageHands, measureCount } = usePlayPiece();
    const {
        comparing,
        fingerStrip,
        fullscreen,
        leadAction,
        leavePlaySurface,
        setFingerStrip,
        shortPlan,
    } = usePlayShell();
    const { activeHand, enforceTempo, lockTempo, setTempo, sightRead, tempo } = usePlaySetup();
    const {
        keepUp,
        listen,
        listenPlayback,
        loop,
        matcher,
        playAlong,
        practice,
        planProgress,
        planFeedback,
        restartListen,
        stopPractice,
    } = usePlayRun();

    // Listen appears twice, and means slightly different things in the two places. In the
    // full-screen bar it is the transport control beside Practice. On the resting page it
    // answers "what does this sound like?" — a question asked before committing to the
    // playing surface, so it sounds the piece where the reader already is rather than
    // throwing them into full screen to hear it.
    //
    // Both transport buttons keep a constant label and a single icon slot that flips
    // play ↔ stop, so starting or stopping never reflows the bar: the label is the
    // button's identity, the icon (plus aria-pressed) is its state. Listen wears the
    // speaker — playback you hear — leaving the play triangle to Practice, the mode
    // where you play.
    const available = ready && (!plan || (loop.on && passageHands?.includes(activeHand)));
    const saving = planFeedback?.status === "saving";
    const simpleButtons = plan && fullscreen;
    const spacing = !plan
        ? "gap-2"
        : shortPlan
          ? "gap-1"
          : "-mx-2 gap-0.5 sm:mx-0 sm:gap-1 lg:gap-2";
    const buttonClass = simpleButtons ? "max-lg:min-w-11 max-lg:px-0" : undefined;
    const captionClass = simpleButtons ? "max-lg:sr-only" : undefined;
    const listenButton = (onStage: boolean) => (
        <Button
            variant="secondary"
            className={buttonClass}
            disabled={!available || keepUp.running || saving}
            aria-pressed={listenPlayback.playing}
            onClick={() => (listenPlayback.playing ? listenPlayback.stop() : listen(onStage))}
        >
            {listenPlayback.playing ? <StopIcon /> : <SpeakerIcon />}
            <span className={captionClass}>{m.action_listen()}</span>
        </Button>
    );
    // Practice is the screen's primary action, so it carries the dominant filled variant.
    // It enters full screen first, then starts the run; with "keep up" on it starts a
    // tempo-locked play-along instead of the self-paced run.
    // A sight-read's study countdown is part of the run: the piece is up, the clock is
    // going, and the only thing the player can want from this button is out. So it reads
    // as running and cancels, rather than offering to start a run that is already coming.
    const studying = sightRead.countdown !== null;
    const practiceRunning = matcher.practicing || !!planProgress || keepUp.running || studying;
    const practiceButton = (
        <Button
            variant="primary"
            className={buttonClass}
            disabled={!available || (saving && !planProgress)}
            aria-pressed={practiceRunning}
            onClick={() => {
                if (studying) {
                    sightRead.cancel();
                } else if (matcher.practicing || planProgress) {
                    stopPractice();
                } else if (keepUp.running) {
                    keepUp.stop();
                } else if (enforceTempo) {
                    playAlong();
                } else {
                    practice();
                }
            }}
        >
            {practiceRunning ? <StopIcon /> : <PlayIcon />}
            <span className={captionClass}>{m.action_practice()}</span>
        </Button>
    );
    // Opens the Runs drawer: your saved performances of this piece. Kept out of the main
    // column so browsing them, sharing your last run, or replaying one never clutters the
    // resting play view. Not for an ephemeral piece, which can't be saved.
    return (
        <>
            <FullScreen>
                <div className={`flex shrink-0 flex-wrap items-center ${spacing}`}>
                    {listenButton(true)}
                    {practiceButton}
                    {plan && !planProgress && available && passageHands && (
                        <span className="text-sm font-medium text-accent-strong">
                            {planHandLabel(activeHand, passageHands)}
                        </span>
                    )}
                    <Show when={matcher.practicing && !planProgress}>
                        <span className="text-sm tabular-nums text-muted">
                            {matcher.done}/{matcher.total}
                        </span>
                    </Show>
                    <Show when={keepUp.running}>
                        <span className="text-sm tabular-nums text-muted">
                            {keepUp.progress.inTime}/{keepUp.progress.done}
                        </span>
                    </Show>
                    {/* Restart from the first note — a fresh practice run, or Listen
                    taken back to the top. */}
                    <Show when={matcher.practicing || !!planProgress || listenPlayback.playing}>
                        <IconButton
                            disabled={!!planProgress && !matcher.practicing}
                            onClick={() => (matcher.practicing ? practice(false) : restartListen())}
                            label={m.action_restart()}
                        >
                            <RotateIcon />
                        </IconButton>
                    </Show>
                    {/* The one shared tempo, adjustable mid-play: a BPM readout that
                    opens a small slider popover. Hidden for a locked challenge. */}
                    {!lockTempo && <TempoPopover tempo={tempo} setTempo={setTempo} />}
                    {/* Swap the keyboard area for the fingering editor: work out (or
                    fine-tune) the fingers for the piece with the difficulty heat-map
                    washed over the score. A workspace, not a setting, so it stays on
                    the bar. */}
                    <ToggleIconButton
                        onClick={() => setFingerStrip(!fingerStrip)}
                        pressed={fingerStrip}
                        label={m.action_fingering_editor()}
                    >
                        <FingersIcon />
                    </ToggleIconButton>
                    {shortPlan && !fingerStrip && <PlayKeyboardControls />}
                    {comparing && !fingerStrip && practiceRunning && <PitchFeedback />}
                    <IconButton
                        variant="primary"
                        onClick={leavePlaySurface}
                        label={m.action_exit_fullscreen()}
                        className="ml-auto"
                    >
                        <CloseIcon />
                    </IconButton>
                </div>
                {planProgress && (
                    <div className="flex w-full max-w-5xl shrink-0 items-center gap-2 self-center sm:gap-4">
                        <PlanRunProgress
                            task={planProgress}
                            bars={measureCount}
                            result={
                                planFeedback?.status === "saved" ? planFeedback.result : undefined
                            }
                        />
                        {/* Keep the note count outside the live region. */}
                        {available && matcher.total > 0 && (
                            <span
                                role="progressbar"
                                aria-label={m.practice_notes_played()}
                                aria-valuenow={matcher.done}
                                aria-valuemax={matcher.total}
                                className="inline-flex min-w-[6ch] items-center justify-center gap-1 text-xs tabular-nums text-muted sm:text-sm"
                            >
                                <NotesIcon className="h-3.5 w-3.5" />
                                {matcher.done}/{matcher.total}
                            </span>
                        )}
                    </div>
                )}
            </FullScreen>
            {/* Inline, a single primary action sits above the score so it's the first
            thing in reach — Practice enters full screen and starts the run. Listen and
            the rest of the transport live in the full-screen top bar (above), reachable
            once play begins, so the resting /play view stays uncluttered. */}
            <FullScreen off>
                {/* One primary action above the score, where it is first in reach. What
                    the piece can be played AS is named under the score (see PlaySurface):
                    the staff is what a reader came for, and two cards of controls between
                    the title and the music would push it off a phone. */}
                <div className="flex flex-wrap items-center gap-3">
                    {/* An action on the piece itself, where the warm-up puts "another
                        one". Left of the front door so Listen keeps its place on its
                        right. */}
                    {leadAction}
                    {practiceButton}
                    {/* Secondary beside the primary: the piece still has one front door,
                        and hearing it first is the ordinary thing to want before walking
                        through. */}
                    {listenButton(false)}
                    <ScorePaperPicker />
                </div>
                {plan && ready && passageHands?.length === 0 && (
                    <p role="status" className="text-sm text-muted">
                        {m.plan_no_notes()}
                    </p>
                )}
            </FullScreen>
        </>
    );
}

// The BPM readout that doubles as the mid-play tempo control: tapping it opens
// a small popover with the slider, so the transport carries one compact number
// instead of a full-width row.
function TempoPopover({ tempo, setTempo }: { tempo: number; setTempo: (value: number) => void }) {
    const [open, setOpen] = useState(false);
    const { trainerOn, trainerTarget, trainerStreak } = usePlaySetup();
    const training = trainerOn && tempo < trainerTarget;
    const progressId = useId();
    // Closes on a press elsewhere or on Escape, like the export menu — a popover opened
    // mid-play and then thought better of is one a player should be able to dismiss without
    // hunting for the control that opened it.
    const enclosing = useDismissable<HTMLSpanElement>(open, () => setOpen(false));
    return (
        <span className="relative" ref={enclosing}>
            <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                aria-expanded={open}
                aria-label={m.scores_tempo()}
                aria-describedby={training ? progressId : undefined}
                className="min-h-11 rounded-md px-2 text-sm font-semibold tabular-nums text-muted hover:bg-subtle"
            >
                <Bpm tempo={tempo} />
                {training && (
                    <span aria-hidden="true" className="block text-xs text-accent-strong">
                        ✓ {trainerStreak}/2
                    </span>
                )}
            </button>
            {training && (
                <span id={progressId} className="sr-only" role="status">
                    {m.tempo_trainer_progress({ count: trainerStreak })}
                </span>
            )}
            {open && (
                <span className="absolute left-0 top-full z-30 mt-1 flex flex-col gap-1 rounded-md border border-line bg-raised p-3 shadow-lg">
                    <span className="flex items-center gap-2">
                        <input
                            type="range"
                            min={TEMPO_MIN}
                            max={180}
                            value={tempo}
                            onChange={(event) => setTempo(Number(event.target.value))}
                            aria-label={m.scores_tempo()}
                        />
                        <BumpValue
                            value={tempo}
                            className="w-10 text-sm font-semibold text-ink-soft"
                        />
                    </span>
                    {/* The speed as music: the classical term for the current mark. */}
                    <span className="text-xs italic text-muted">{tempoTerm(tempo)}</span>
                </span>
            )}
        </span>
    );
}
