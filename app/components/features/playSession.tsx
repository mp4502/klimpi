// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
    createContext,
    type ReactNode,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import { beamsVisible } from "../../../core/beams";
import { handStages, planEngraving, readPlanScore } from "../../../core/planHands";
import type { PlanTask } from "../../../core/practicePlan";
import type { PlayOptions } from "../../../core/playOptions";
import { type PracticeBars, practiceBars } from "../../../core/practiceHeat";
import { type PracticeSuggestion, suggestPractice } from "../../../core/practiceSuggestion";
import { gradedTally } from "../../../core/matcher";
import type { MidiNoteEvent } from "../../../core/midi";
import { runSettled, settleFinishedRun } from "../../../core/runEnd";
import { tempoScale } from "../../../core/runOutcome";
import { gradeOf } from "../../../core/scoreDifficulty";
import { DEFAULT_KEY_RANGE, songKeyRange } from "../../../core/keyboardRange";
import { type InstrumentRange, pitchRange } from "../../../core/instrumentRange";
import { useInstrumentFit } from "../../hooks/useInstrumentFit";
import { useInstrumentRange } from "../../hooks/useInstrumentRange";
import type { Grade } from "../../../core/grade";
import type { DailyResult } from "../../../core/daily";
import type { Take } from "../../../core/takes";
import { useTakes } from "../../hooks/useTakes";
import { readParts } from "../../lib/scoreExpression";
import { pageMarks } from "../../lib/scoreSource";
import { transposeMusicXml } from "../../../core/transpose";
import { useMilestoneChannel } from "../../contexts/milestone";
import { useMidiConnection, useMidiInput } from "../../contexts/midi";
import {
    useHintsStore,
    usePrefsStore,
    useScheduler,
    useServices,
    useXmlCodec,
} from "../../contexts/services";
import { useFullscreen } from "../../hooks/useFullscreen";
import { useDuet } from "../../hooks/useDuet";
import { useGhostRace } from "../../hooks/useGhostRace";
import { useKeyLights } from "../../hooks/useKeyLights";
import { useHoldIndicator } from "../../hooks/useHoldIndicator";
import { useKeepUp } from "../../hooks/useKeepUp";
import { useListenPlayback } from "../../hooks/useListenPlayback";
import { useLoopSelection } from "../../hooks/useLoopSelection";
import { useLoopPractice } from "../../hooks/useLoopPractice";
import { usePlanPerformance } from "../../hooks/usePlanPerformance";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useMetronome } from "../../hooks/useMetronome";
import { useOsmdScore } from "../../hooks/useOsmdScore";
import { type PitchHint, useScoreComparison } from "../../hooks/useScoreComparison";
import { useScoreTiming } from "../../hooks/useScoreTiming";
import { usePref } from "../../hooks/usePref";
import { usePrefs } from "../../hooks/usePrefs";
import { useReadingMode } from "../../hooks/useReadingMode";
import { useEndRun } from "../../hooks/useEndRun";
import { useHeldPedals } from "../../hooks/useHeldPedals";
import { useVoiceCommitment } from "../../hooks/useVoiceCommitment";
import { useLatest } from "../../hooks/useLatest";
import { useLatestPress } from "../../hooks/useLatestPress";
import { useNoteFunnel } from "../../hooks/useNoteFunnel";
import { useRunGrading } from "../../hooks/useRunGrading";
import { useRunRecorder } from "../../hooks/useRunRecorder";
import { useTakeAutosave } from "../../hooks/useTakeAutosave";
import { useRunResult } from "../../hooks/useRunResult";
import {
    collectMatchSteps,
    type CorrectInfo,
    type Hand,
    useScoreMatcher,
} from "../../hooks/useScoreMatcher";
import { useSamplePrefetch } from "../../hooks/useSamplePrefetch";
import { useHiddenNotes } from "../../hooks/useHiddenNotes";
import { useNoteLabels } from "../../hooks/useNoteLabels";
import { useSightRead } from "../../hooks/useSightRead";
import { useVanishingBars } from "../../hooks/useVanishingBars";
import { useSynth } from "../../hooks/useSynth";
import { useTempoControls } from "../../hooks/useTempoControls";
import {
    cursorOrdinal,
    cursorWhole,
    seekToBar,
    seekToOrdinal,
    withCursorKept,
} from "../../lib/scoreCursor";
import { foundColor } from "../../../core/scoreCanvas";
import { paintPlayedNotes } from "../../lib/scoreColor";
import { followRedraw } from "./followRedraw";
import { FullscreenProvider, useMidiConnected } from "./conditional";
import { useTranspose } from "./transposeContext";
import { TEMPO_MIN } from "../../../core/playback";
import { useSeededState } from "../../hooks/useSeededState";

// The one-time hint nudging a touch phone sideways for a wider keyboard.
const ROTATE_HINT_ID = "rotate";

// Everything a piece needs to be played: the OSMD render surface, the transports (Listen,
// self-paced Practice, tempo-locked keep-up), the ghost race, the loop, the tempo and
// reading settings, the finished-run result, and the actions that drive them. ScoreViewer
// only produces the run; the play surface reacts to this shared session.
export type PlaySessionProps = {
    id: string;
    xml: string;
    title: string;
    // The provenance line burnt into an exported take video; empty means the
    // piece carries no credit beyond its title (a generated exercise).
    credit?: string;
    // The licence, spelled out on its own line under that. Absent for a piece with no
    // licence to name — a generated exercise is ours and carries none.
    license?: string;
    onRunComplete?: () => void;
    // Every graded run, ephemeral ones included — the placement test needs the score
    // of a drill it deliberately does not keep, which onRunComplete (skipped for an
    // ephemeral piece) cannot report.
    onGraded?: (grade: Grade) => void;
    // What a link asked for. Starting values only: everything here is a control the player
    // can move the moment the page is open, and nothing writes back to the address.
    options?: PlayOptions;
    // A passage opened from today's practice plan.
    plan?: boolean;
    onPlanPassage?: (task: PlanTask) => void;
    initialTempo?: number;
    beatsPerBar?: number;
    lockTempo?: boolean;
    daily?: number;
    ephemeral?: boolean;
    // A run the placement test scores to find the player's level. It climbs past that
    // level on purpose, so its reading times are kept out of the per-note record.
    assessment?: boolean;
    canShareGhost?: boolean;
    seededResult?: DailyResult | null;
    // The resting page's Runs tab: true renders the saved-runs page instead of the
    // resting play column (fullscreen is unaffected), and the callback hops back to
    // the score — the session can't own the tab, the route does.
    runsView?: boolean;
    onShowScore?: () => void;
    // An action belonging to the piece rather than to playing it, shown to the LEFT of
    // Practice on the resting page — so the front door keeps Listen on its right, where it
    // has always been.
    //
    // The warm-up's "another one" is the case this exists for: the phrase is generated, so
    // asking for a different one is a thing you do TO the piece, and a button that sits two
    // panels above the score it replaces reads as broken because the replacement happens
    // off screen. Beside the score, the change is the next thing you look at.
    leadAction?: ReactNode;
};

// Assembles the whole play session: all the hooks, the effects that coordinate them, and
// the actions the surface calls. Held apart from the JSX so the surface reads it through
// context — the transport bar, the score canvas and the practice stage become siblings
// that react to one source of truth rather than one component owning it all.
function usePlaySessionValue({
    id,
    xml,
    title,
    credit,
    license,
    onRunComplete,
    onGraded,
    options,
    plan = false,
    onPlanPassage,
    initialTempo,
    beatsPerBar,
    lockTempo,
    daily,
    ephemeral,
    assessment,
    canShareGhost,
    seededResult,
    leadAction,
    runsView = false,
    onShowScore,
}: PlaySessionProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const rootRef = useRef<HTMLDivElement>(null);
    const gradePanelRef = useRef<HTMLDivElement>(null);
    // Filled in once the score hook has returned; onRendered reaches the prefetch
    // through it, which is what lets the announcement flow from the render rather than
    // from an effect trying to notice one.
    const prefetchSamplesRef = useRef<() => void>(() => {});
    // Claims the current attempt to start a run: a sight-read's study countdown lets
    // the player act again before the run begins, and only the newest press may start.
    const startPress = useLatestPress();
    // Step indices where a wrong key was played before the right one. A note cleared
    // from here reads amber rather than green: the score then shows where the run
    // actually hesitated, which a uniform green cannot.
    const stumbledRef = useRef<Set<number>>(new Set());
    const synth = useSynth();
    const scheduler = useScheduler();
    // The shrinking hold-duration fill on the on-screen keys — armed per correct
    // note below, cleared whenever a run stops.
    const holdIndicator = useHoldIndicator();
    // Tempo-enforced "keep up" mode: Practice runs at a fixed tempo, the cursor advancing
    // on the clock rather than waiting for you, so a note not cleared before it passes is a
    // miss. `guideNotes` sounds the notes as they pass for a follow-along; off, it's a
    // read-at-tempo test. Kept across visits, like the hand and the reading aids: a player
    // who always practises one way should not have to say so at every piece.
    const [keepUpPreferred, setEnforceTempo] = usePref("keepUp");
    // Keep-up always plays the entire score. A planned passage uses the section
    // matcher for this session without changing the player's preferred pace.
    const enforceTempo = !plan && keepUpPreferred;
    const [guideNotes, setGuideNotes] = usePref("guideNotes");
    // Duet: sound the other hand while you play yours in a hands-separate run.
    const [duet, setDuet] = usePref("duet");
    // Focus mode: draw only the looped bars, re-engraved on their own. A session
    // toggle, and only ever meaningful with a loop set — there is no "just these
    // bars" without bars to mean.
    const [focusLoop, setFocusLoop] = useState(false);
    // A new passage can replace the engraving without leaving full screen.
    const [plannedRange, setPlannedRange] = useState(plan ? options?.loop : undefined);
    const [passageHands, setPassageHands] = useState<readonly Hand[] | null>(null);
    // The range OSMD is actually drawing. Held as state rather than derived inline
    // because the loop is built from the rendered bar boxes and so cannot exist until
    // after the score does — the reader of this value comes first in the file, and the
    // source of it comes later. Synced below, once both exist.
    const [focusRange, setFocusRange] = useState<{ from: number; to: number } | null>(null);
    // A link asks for a SPEED, not a tempo: "slowly" has to mean the same thing on a piece
    // marked 60 and one marked 160, so it scales the piece's own marking rather than
    // replacing it. The floor is the slowest the tempo control itself goes.
    const openingTempo = Math.max(
        TEMPO_MIN,
        Math.round((initialTempo ?? 100) * (options?.speed ?? 1)),
    );
    // The tempo settings — the slider, the adaptive live pace, the metronome toggles and
    // the tempo trainer — held together. The metronome *effect* stays at its call site
    // below: it reads keepUp.running, which is created after this.
    const {
        tempo,
        setTempo,
        liveTempo,
        readTempo,
        resyncLive,
        easeToward,
        metronomeOn,
        setMetronomeOn,
        subdivision,
        adaptive,
        trainerOn,
        setTrainerOn,
        trainerTarget,
        setTrainerTarget,
        cleanExercise,
        train,
    } = useTempoControls({ initialTempo: openingTempo });
    // Transposition shifts the whole piece into a more comfortable key, ±12
    // semitones. It rewrites the MusicXML before OSMD loads it, so playback, the
    // printed key and the matcher all follow — the reload effect depends on it.
    // Transpose comes from the page when one provides it (so the title-line Print /
    // Export buttons share the key), otherwise from local state (daily, review).
    const transposeContext = useTranspose();
    const localTranspose = useState(0);
    const [transpose, setTranspose] = transposeContext
        ? [transposeContext.transpose, transposeContext.setTranspose]
        : localTranspose;
    const services = useServices();
    // This score's saved takes, live over the store; how the finished run's save
    // went lives with the run result.
    const takesList = useTakes(services.takes, id);
    // This piece's first cold read, if it has ever had one. Subscribed rather than
    // read once, so a run that records one updates the panel without a re-mount; the
    // keyed store caches by stored string, so the snapshot is stable between writes.
    const sightReadRecord = useSyncExternalStore(
        services.sightReads.subscribe,
        () => services.sightReads.load(id),
        () => null,
    );
    // The fingering the player worked out for this piece (Fingering mode). When they
    // have some, the staff can show theirs instead of the app's suggestion — defaulting
    // to theirs, since they chose it on purpose.
    // Re-read on every fingering write (the strip saves through the same store), so
    // fingering worked out this session reaches the score without a remount.
    const [fingeringTick, setFingeringTick] = useState(0);
    useEffect(
        () => services.fingering.subscribe(() => setFingeringTick((tick) => tick + 1)),
        [services.fingering],
    );
    // biome-ignore lint/correctness/useExhaustiveDependencies: fingeringTick is the re-read trigger when the strip saves through the same store
    const saved = useMemo(
        () => services.fingering.load(id),
        [id, services.fingering, fingeringTick],
    );
    const hasSaved = Object.keys(saved).length > 0;
    // Once a fingering exists, default to showing theirs — the moment it's first worked
    // out this session, not only on a fresh mount — while a choice made since holds.
    const [showMine, setShowMine] = useSeededState(hasSaved ? "saved" : "none", () => hasSaved);
    const xmlCodec = useXmlCodec();
    // How the score is laid out and read — bars per row, bar numbers, treadmill, on-staff
    // fingering and follow-the-note scrolling — the toggles that feed the OSMD render.
    const reading = useReadingMode();
    // A melody-only reading could remove the left-hand assignment entirely.
    // Use the written score for a plan without changing the saved preference.
    const reduction = plan ? "" : reading.reduction;
    const { barsPerRow, barNumbers, treadmill, scrollFollow } = reading;
    // Keep-going mode, remembered across pieces; captured by the matcher at run start.
    const [forgiving, setForgiving] = usePref("forgiving");
    const savedNoteLabels = useNoteLabels();
    // Reveal the next note by colour per the player's hint setting — always, only once
    // they've slipped at this position, or never. A wrong key flashes red regardless.
    // Writable from the Practice-tools drawer too, so the hint behaviour can change
    // without leaving the music; usePref persists it as the global setting.
    const [noteHints, setNoteHints] = usePref("noteHints");
    const [keyLightsOn] = usePref("keyLights");
    // Sight-read mode: one cold read of a piece with nothing to lean on. It owns the
    // aids for as long as it is on — turning it on strips them there and then, so what
    // you are about to attempt is visible before you commit to it, and no aid can flip
    // mid-run and re-render the score under the player.
    const sightRead = useSightRead({
        noteLabels: savedNoteLabels,
        noteHints,
        colorNotes: reading.colorNotes,
        showFingerings: reading.showFingerings,
        forgiving,
        highway: reading.highway,
    });

    // The run's recording, and the run-scoped tempo/partial bookkeeping that travels with
    // it. Six callers that never meet share this one capture — the matcher's cleared
    // callback, the MIDI release and pedal handlers, the run starter, the grader and the
    // take save — so it is owned in one place with a named method per reason.
    const recorder = useRunRecorder(openingTempo, easeToward);
    const aids = sightRead.aids;
    // The piece's 1–8 difficulty grade, so "auto" beam mode can hide beam groups on the
    // easy grades a beginner reads note-by-note. gradeOf is memoised by the content id, so
    // this is a map lookup after the first render.
    const grade = useMemo(() => gradeOf(xmlCodec, id, xml), [xmlCodec, id, xml]);
    // A phone-sized viewport — narrow (portrait) OR short (landscape, where the width
    // alone would read as desktop). Drives the focus strip and a shorter staff box so the
    // keyboard never buries the notes, in either orientation.
    const narrowOrShort = useMediaQuery("(max-width: 639px), (max-height: 600px)");
    const portrait = useMediaQuery("(orientation: portrait)");
    const coarsePointer = useMediaQuery("(pointer: coarse)");
    // A "play full screen" mode that strips everything down to one score and the keys.
    const { fullscreen, enter: enterFullscreen, exit: exitFullscreen } = useFullscreen(rootRef);
    const compact = narrowOrShort || fullscreen;
    // A landscape phone needs both staves visible under the hand progress.
    const short = useMediaQuery("(max-height: 480px)");
    const shortPlan = plan && fullscreen && short;
    // In full screen the keyboard can be folded away, handing all the height to the
    // score — what a player on a real MIDI piano wants.
    const [folded, setFolded] = useState(false);
    const [hiddenNotes, setHiddenNotes] = usePref("hiddenNotes");
    // Read the guides together. A challenge can suspend them without
    // replacing the saved layout or the player's ordinary keyboard fold.
    const { prefs, update } = usePrefs();
    const canCompare = !assessment && !sightRead.on && (!hiddenNotes || enforceTempo);
    const comparison = canCompare ? prefs.scoreComparison : "off";
    const comparing = comparison !== "off";
    const beatDots = canCompare && prefs.beatDots;
    const holdBars = canCompare && prefs.holdBars;
    const needsStaff = comparing || beatDots || holdBars;
    const hideKeyboard = comparing ? comparison === "staff" : folded;
    const setComparing = useCallback(
        (on: boolean) => update({ scoreComparison: on ? "staff" : "off" }),
        [update],
    );
    const toggleKeyboard = useCallback(() => {
        if (comparison !== "off") {
            update({ scoreComparison: comparison === "staff" ? "keys" : "staff" });
        } else {
            setFolded((on) => !on);
        }
    }, [comparison, update]);
    // The fullscreen fingering editor: swaps the on-screen keyboard for the
    // fingering strip and washes the score with the difficulty heat-map.
    const [fingerStrip, setFingerStrip] = useState(false);
    // Whether the Runs drawer (your saved performances of this piece) is open.

    const [raceGhost, setRaceGhost] = usePref("raceGhost");
    // A once-dismissible nudge to turn a touch phone sideways for a wider keyboard, only
    // when it would actually help (portrait, no MIDI). The server snapshot treats it as
    // dismissed so the prerendered HTML never flashes it; the portrait layout stays
    // fully usable, so this never forces an orientation (WCAG 1.3.4).
    const hints = useHintsStore();
    const prefsStore = usePrefsStore();
    const rotateDismissed = useSyncExternalStore(
        hints.subscribe,
        () => hints.seen(ROTATE_HINT_ID),
        () => true,
    );
    // The notation the mobile focus strip and the fingering strip read — transposed to
    // match what's played, so the strip names the notes the keys ask for and suggests
    // fingers for that key's black-and-white pattern, but un-annotated (the printed
    // fingering is the score's business).
    const focusXml = useMemo(
        () => (transpose === 0 ? xml : transposeMusicXml(xmlCodec, xml, transpose)),
        [xml, transpose, xmlCodec],
    );
    // What the score writes, read from the file rather than off the engraver, for the page
    // the engraver draws. Parsed once per piece — the parse is the cost, and every surface
    // asking separately would pay it again.
    const showAccompaniment = reading.showAccompaniment;
    const marks = useMemo(
        () => pageMarks(xmlCodec, { xml, transpose, showAccompaniment }),
        [xml, transpose, xmlCodec, showAccompaniment],
    );

    // Which hand to practice — the hands-separate selector only appears for the
    // grand-staff (two-staff) scores it applies to (the staff count comes from the score).
    // A link may open the piece with one hand already switched off — the "one hand at a
    // time" suggestion hands you the control rather than describing it. A single-staff
    // piece ignores it below, where activeHand is settled.
    const openingHand = options?.hands ?? (plan ? "right" : "both");
    const [hand, setHand] = useState<Hand>(openingHand);

    // The finished self-paced run's result — the grade and every surface derived from
    // it (per-note strip, share grid, tempo curve) plus the save verdict — owned as one
    // unit that records, marks and clears together. Seeded when a saved daily re-opens.
    const runResult = useRunResult(seededResult);
    const [suggestion, setSuggestion] = useState<PracticeSuggestion | null>(null);
    const loopPractice = useLoopPractice(services, runResult.markProgress);
    const finishPass = (bars: PracticeBars) => {
        train({
            type: "finish",
            clean: bars.size > 0 && !Array.from(bars.values()).includes(false),
        });
        if (!canCompare || ephemeral || reading.reduction !== "" || !bars.size) return;
        runResult.markProgress(services.practiceHeat.record(id, bars));
    };
    // An earned moment (first S, grade-up, flawless run) is published to the app-wide
    // channel once the run's mastery is folded in, for the shell banner to celebrate. At
    // most one per run; cleared at the next run's start.
    const { publish: publishMilestone, dismiss: dismissMilestone } = useMilestoneChannel();

    // The score-rendering surface: OSMD loads and re-renders the piece, and reports what
    // the rest of the play surface reads off it. The transports and the matcher drive the
    // cursor through getOsmd(); it is created before them so they can read it. Its own
    // coordination callbacks run through refs inside the hook, so referencing those
    // later-created transports from here is safe — they are called only after render.
    // Read each printed bar once, including a section inside a written repeat.
    // Both transports walk this same engraving. Leave the original score intact.
    const engravedXml = useMemo(
        () => (plan ? planEngraving(xmlCodec, xml) : xml),
        [plan, xml, xmlCodec],
    );
    const handMap = useMemo(
        () => (plan ? readPlanScore(xmlCodec, xml).handMap : undefined),
        [plan, xmlCodec, xml],
    );
    const score = useOsmdScore(containerRef, {
        xml: engravedXml,
        transpose,
        showMine,
        saved,
        barsPerRow,
        noteScale: reading.noteScale,
        barNumbers,
        treadmill,
        showBeams: beamsVisible(reading.beams, grade),
        // An aid like the colours: off for a sight-read, which reads the page cold.
        chordSymbols: reading.chordSymbols && !sightRead.on,
        showAccompaniment: reading.showAccompaniment,
        // "" means the piece as written; the hook takes the absence rather than an empty
        // string, so there is one way of saying "no reduction" downstream.
        ...(reduction ? { reduction } : {}),
        colorNotes: aids.colorNotes,
        beatDots,
        holdBars,
        focus: plannedRange ?? focusRange,
        showFingerings: aids.showFingerings,
        scrollFollow,
        onReload: () => {
            // During a planned turn the old matcher has already ended. Keep
            // its completion and the queued inputs until the new bars load.
            const turning = planPerformance.turning();
            if (plan) {
                setPassageHands(null);
                if (!turning) {
                    planPerformance.clear();
                    matcher.reset();
                }
            }
            clearFeedback();
            setSuggestion(null);
            listenPlayback.stop();
            keepUp.stop();
            if (turning) accompaniment.stop();
            else stopSelfPaced();
            // The engraving the lookahead was read from is gone.
            matcher.resetPreview();
            // A run already on its way — a sight-read counting down before it begins —
            // must not arrive after the player has stopped. Dropping the claim stops the
            // start; cancelling the countdown stops the timer and clears it off screen,
            // which it would otherwise keep ticking on a surface nobody is looking at.
            startPress.cancel();
            sightRead.cancel();
        },
        onRendered: ({ bars, freshPiece }) => {
            // The recordings this engraving asks for. A transposed passage needs the notes
            // it now sounds, and being told a render finished cannot miss the way watching
            // for one can.
            prefetchSamplesRef.current();
            // A fresh render carries no in-progress click selection.
            loop.cancelSelection();
            // The hand selection and the bar range belong to the piece, not the layout: a
            // relayout keeps the same staves and bars, so a chosen hand and loop survive it,
            // reseeding only when the piece itself changes. A fresh piece seeds the hand and
            // the loop to whatever the link asked for, and to both hands and the whole song
            // when it asked for nothing — this runs after mount, so seeding the state alone
            // would be undone here the moment the score finished rendering.
            if (freshPiece) {
                const resume = plannedRange && planPerformance.savedHand(id, bars, plannedRange);
                setHand(resume ?? openingHand);
                loop.reseedWholeSong(bars);
                const asked = plannedRange ?? options?.loop;
                if (asked && asked.from <= bars) {
                    // Switch the loop on FIRST: turning it on reseeds the range to the whole
                    // song, so setting the bars before that would be overwritten by the very
                    // call meant to reveal them. Held to the bars the piece actually has, so
                    // a link written against a longer arrangement loops what exists rather
                    // than nothing.
                    loop.toggle(true);
                    loop.setFrom(asked.from);
                    loop.setTo(Math.min(asked.to, bars));
                }
            }
        },
        onFingeringRedraw: (remap) =>
            followRedraw({ hidden, vanishing, listenPlayback, keepUp }, remap),
    });
    const {
        getOsmd,
        ready,
        renderVersion,
        staffCount,
        measureCount,
        measureBoxes,
        centerCursor,
        markPainted,
        clearPaint,
    } = score;
    // A plan follows the assigned hand. Old links without a hand and passages
    // where that hand rests start on the first playable stage. Everyone,
    // including the matcher and duet, reads the same effective hand.
    const activeHand: Hand = plan
        ? passageHands?.includes(hand)
            ? hand
            : (passageHands?.[0] ?? "both")
        : staffCount < 2
          ? "both"
          : hand;
    const [pitchHint, setPitchHint] = useState<PitchHint | null>(null);
    const played = useScoreComparison(getOsmd, renderVersion, comparing, marks.keys, setPitchHint);
    // A brief tap deserves a readable hint even after the extra note lifts.
    // The next strike replaces it immediately, including a correction.
    useEffect(() => {
        if (!pitchHint) return;
        const timer = scheduler.after(2000, () => {
            setPitchHint((current) => (current === pitchHint ? null : current));
        });
        return () => scheduler.cancel(timer);
    }, [pitchHint, scheduler]);
    const timing = useScoreTiming(getOsmd, renderVersion, activeHand, {
        beatDots,
        holdBars,
        fixedTempo: metronomeOn && !adaptive,
        slurs: marks.slurs,
    });
    const clearFeedback = useCallback(() => {
        played.clear();
        timing.clear();
    }, [played.clear, timing]);
    // A different hand or clock starts a different exercise on the same SVG.
    // biome-ignore lint/correctness/useExhaustiveDependencies: hand and pace identify the exercise.
    useEffect(() => {
        clearFeedback();
        setSuggestion(null);
    }, [activeHand, enforceTempo, clearFeedback]);

    // Frame the on-screen keyboard around the notes THIS piece uses, so a narrow
    // tune shows a short keyboard instead of a fixed two octaves. Recomputed only
    // when the sounding pitches can have changed — a new piece (xml) or a
    // transposition — never on a layout relayout or a mid-run repaint, so reading
    // the steps (which walks and resets the cursor) can't disturb a live run.
    const [keyRange, setKeyRange] = useState<{ from: number; to: number }>(DEFAULT_KEY_RANGE);
    // The raw span of what the engraving sounds, before any padding — the keyboard framing
    // above rounds outward to whole keys, and fitting the piece to an instrument needs the
    // notes themselves. Read in the same pass, so the cursor is walked once.
    const [sounding, setSounding] = useState<InstrumentRange | null>(null);
    // renderVersion is a trigger even though it isn't read in the body, and
    // gating on it keeps collectMatchSteps (which walks the cursor) off the mid-run repaint
    // path. The osmd is read imperatively through the stable getOsmd.
    //
    // The trigger is the counter the score hook raises when a render completes, rather
    // than the inputs that asked for one. Those inputs change in the commit that STARTS a
    // reload, when the sheet on screen is still the old one — and `ready` cannot stand in
    // for the finish, because a reload quick enough to set it false and true again inside
    // one commit leaves the dependency list unchanged and the stale reading in place. That
    // is not hypothetical: it is what happens on Firefox when a piece is transposed to fit
    // a small keyboard, and it left the keybed framed around the notes the piece used to
    // have.
    // biome-ignore lint/correctness/useExhaustiveDependencies: renderVersion is a render-completed trigger
    useEffect(() => {
        const osmd = getOsmd();
        if (!ready || !osmd) {
            return;
        }
        // Both hands, so switching the practised hand never resizes the keyboard.
        const steps = withCursorKept(osmd.cursor, () => collectMatchSteps(osmd, "both"));
        // Keep the keys and input availability in sync with this engraving, even
        // for a passage consisting of rests or notes for just the other hand.
        const selected = plannedRange
            ? steps.filter(
                  (step) => step.bar >= plannedRange.from - 1 && step.bar < plannedRange.to,
              )
            : steps;
        if (plannedRange) {
            const hands = new Set(selected.flatMap((step) => step.pitchHands));
            const single = readParts(osmd).left >= staffCount;
            setPassageHands(handStages(hands.has("right"), hands.has("left"), single));
        }
        const pitches = selected.flatMap((step) => step.pitches);
        setKeyRange(songKeyRange(pitches));
        setSounding(pitchRange(pitches));
    }, [ready, renderVersion, staffCount, getOsmd, plannedRange]);

    // Move the piece into the octave the player's instrument can reach, when it does not
    // already sit there. Nothing happens on a full piano, which is what the scores are
    // written for and what every player without a connected controller is assumed to have.
    const instrument = useInstrumentRange();
    const instrumentFit = useInstrumentFit({
        sounding,
        xml,
        instrument,
        transpose,
        setTranspose,
    });

    // The cursor's current position in whole notes — the shared place Listen and Practice
    // hand off at, so switching between them (or leaving and re-entering the play surface)
    // continues here rather than rewinding.
    const resumePoint = () => cursorWhole(getOsmd()?.cursor);
    // The same place as a cursor position counted from the top, which is the one that
    // tells the two passes of a repeat apart. Measuring it walks the cursor, so it is
    // put back where it stood. -1 past the end, where there is nothing to resume.
    const resumeOrdinal = () => {
        const cursor = getOsmd()?.cursor;
        if (!cursor || cursor.iterator.EndReached) {
            return -1;
        }
        const at = cursorOrdinal(cursor);
        seekToOrdinal(cursor, at);
        return at;
    };

    // Tempo-locked play-along ("keep up"): the clock advances the cursor and scores each
    // beat; finishing drops out of full screen so the result comes into view.
    // Filled in once the matcher exists; see the play-along's onPosition below.
    const previewRef = useRef<(whole: number) => void>(() => {});

    const keepUp = useKeepUp({
        getOsmd,
        onAttack: timing.attack,
        onPulse: timing.pulse,
        onStrike: played.strike,
        onPartial: played.partial,
        synth,
        tempo: readTempo,
        beatsPerBar: beatsPerBar ?? 4,
        centerCursor,
        // So the notes highway follows a tempo-locked run too. It reads the matcher's
        // lookahead, and a play-along stands the matcher down — which left the highway with
        // nothing to draw and no reason to appear.
        //
        // Through a ref because the matcher is built below this: the call only ever happens
        // while a run is under way, which is long after both exist.
        onPosition: (whole: number) => previewRef.current(whole),
        // The same wipe the graded run and Listen do at a repeat barline: keep-up paints a
        // green and red trail as it goes, and a repeat sends it back over bars already
        // carrying one.
        onRewind: (span) => {
            clearPaint(span);
            timing.clear(span);
        },
        markPainted,
        onInterrupt: () => train({ type: "stop" }),
        onMistake: () => train({ type: "mistake" }),
        onFinish: (bars) => {
            finishPass(bars);
            exitFullscreen();
        },
    });

    // A metronome on demand: fixed at the chosen tempo, or following the player's own pace
    // when adaptive. Keep-up mode always ticks (a count-in then the beat you're racing),
    // whatever the metronome toggle; a self-paced run honours the toggle.
    const [metronomeAccent] = usePref("metronomeAccent");
    useMetronome(
        metronomeOn || keepUp.running,
        keepUp.running ? tempo : adaptive ? liveTempo : tempo,
        beatsPerBar ?? 4,
        keepUp.running ? 1 : subdivision,
        metronomeAccent,
    );

    // Hidden-notes (ear) practice: noteheads start blank and reveal green as they are
    // found, red once the tries budget is spent. Persisted like the other play prefs.
    const [revealTries, setRevealTries] = usePref("revealTries");
    // The read-ahead drill: bars vanish behind the run so the eyes cannot go back.
    // Armed only while sight-read mode asks for it.
    // Self-paced only: the drill hides the bar you have moved past, which it learns
    // from the matcher's cleared-step index. A tempo-locked run walks its own step
    // list on the clock (core/keepUp collects every cursor position, not just the
    // playable ones), so its indices address different notes and would take away
    // the wrong bars.
    const vanishing = useVanishingBars(getOsmd, {
        enabled: sightRead.on && sightRead.vanish && !enforceTempo,
        hand: activeHand,
    });
    const hidden = useHiddenNotes(getOsmd, {
        enabled: hiddenNotes,
        tries: revealTries,
        hand: activeHand,
    });
    // Turning the mode off mid-piece must bring the music back immediately.
    useEffect(() => {
        if (!hiddenNotes) {
            hidden.restore();
        }
    }, [hiddenNotes, hidden.restore]);
    useEffect(() => {
        if (!sightRead.on || !sightRead.vanish || enforceTempo) {
            vanishing.restore();
        }
    }, [sightRead.on, sightRead.vanish, enforceTempo, vanishing.restore]);
    // The microphone as an input: while it listens, the player already hears
    // their real piano, so echoing the note back through the synth only doubles
    // the sound and feeds the app's own output into the mic. (The session already
    // subscribes to this context via useMidiConnected, so reading it is free.)
    const { micStatus, pedalHeld, echoNote, silenceEcho, keyLights } = useMidiConnection();
    const micListening = micStatus === "listening";

    // The self-paced duet: sound the sitting-out hand as you play. Off in keep-up,
    // where the tempo-locked run plays the other hand on its own clock instead.
    const accompaniment = useDuet({
        getOsmd,
        synth,
        scheduler,
        enabled: duet && !enforceTempo && staffCount >= 2 && activeHand !== "both",
        hand: activeHand,
    });

    // The recordings this piece will ask for, fetched while it is being read. Nothing
    // waits on them: a note whose recording has not landed is played by the synth.
    // Called from onRendered above, through a ref because the callback is written before
    // the score hook has handed back the getter it needs. Not an effect: see the hook.
    const prefetchSamples = useSamplePrefetch({ getOsmd, marks });
    prefetchSamplesRef.current = prefetchSamples;

    const timedKeyHints = holdBars && !micListening;
    // Give each pass a fresh clock and clear the previous ink in place.
    // Rebuilding the engraving would move the keyboard under the player.
    const rewindPass = () => {
        stumbledRef.current.clear();
        recorder.begin({
            tempo: readTempo(),
            partial: recorder.partial.current,
            pedalDown: pedalHeld("sustain"),
            at: scheduler.now(),
        });
        clearPaint();
        played.clear();
        timing.rewind();
    };
    const matcher = useScoreMatcher(getOsmd, {
        passage: plannedRange,
        onAttack: (hit) => {
            const target = timing.attack(hit);
            // Start each finger's countdown with its bar, even before the
            // rest of a chord lands. A late start leaves less time to hold.
            if (timedKeyHints && aids.noteHints === "always" && target) {
                holdIndicator.begin([
                    { note: hit.pitch, startMs: target.dueMs, durationMs: target.lengthMs },
                ]);
            }
        },
        onStrike: played.strike,
        onPartial: played.partial,
        tempo: readTempo,
        hand: activeHand,
        marks,
        forgiving: aids.forgiving,
        onPass: () => {
            if (plannedRange) {
                planPerformance.lastStrike();
                loopPractice.stop();
            }
            if (!recorder.partial.current) finishPass(practiceBars(recorder.capture.current.notes));
        },
        // A loop coming round again clears what the last pass drew. Without it the second
        // time through the same bars is already green from the first, so the colour stops
        // showing where you are and the loop — the one place a reader most needs that —
        // is where it helps least.
        //
        // The halos are lifted straight off the SVG rather than through wipePaint, which
        // re-renders: a fresh render mid-run would replace the very note elements the run
        // is holding on to. Anything else that paints — a ghost, a keep-up window — draws
        // again on its own next tick.
        //
        // The bars a lap returns to may also have vanished behind a sight-reader, and they
        // are the next thing to read, so the drill gives them back.
        onLap: ({ index }) => {
            loopPractice.lap();
            rewindPass();
            vanishing.rewind(index);
        },
        // A written repeat sends the reader back over bars they have already played, and
        // those bars are still green from the first pass — so the colour stops saying where
        // they are at the exact moment the score asks them to read the same music twice.
        // Same wipe, different cause: the lap is the player drilling a range, this is the
        // page telling them to go round. And the same return of vanished bars.
        onRewind: (span) => {
            clearPaint(span);
            timing.rewind(span);
            vanishing.rewind(span.index);
        },
        onCorrect: (info: CorrectInfo) => {
            if (info.skipped) train({ type: "mistake" });
            // Skip the note-echo under mic input — you hear your own piano.
            if (!micListening) {
                // Press a live voice per cleared pitch — it rings until the key lifts (or
                // the pedal does), so the guide tone follows the player's own articulation:
                // a quick release sounds staccato, a long hold sustains, and it strikes as
                // hard as the note was played.
                //
                // Only for a pitch whose key is STILL down. A position clears when its last
                // pitch is played, but the matcher never sees note-offs, so a chord rolled
                // (or the forgiving skip crediting an earlier hit) can clear while an earlier
                // pitch's key is already up. Pressing a voice for that pitch would open one
                // with no key-up left to release it — it would ring on forever.
                for (const pitch of info.pitches) {
                    const device = funnel.deviceOf(pitch);
                    if (device !== null) {
                        // The device that pressed the key, not the one that pressed the
                        // last key: a chord can be rolled across two inputs, and only the
                        // instrument's own notes are the ones it is already sounding.
                        synth.pressNote(pitch, { velocity: info.velocity, device });
                    }
                }
            }
            // A hidden note earned its reveal — lift the blank before the green
            // paint below, so the note appears already coloured.
            // Green for a clean read, amber for one that took a wrong key first or that the
            // forgiving advance moved past before it was played in full.
            const color = foundColor({
                stumbled: stumbledRef.current.has(info.index),
                wrongBefore: info.wrongBefore,
            });
            hidden.revealCorrect(info.index, color);
            // Take away whatever bar the run has now left behind (inert unless the
            // read-ahead drill is armed).
            vanishing.advance(info.index);
            // Colour the notes just cleared — the cursor is still on them, as it
            // only advances after this callback — so the score shows progress.
            const osmd = getOsmd();
            if (osmd) {
                paintPlayedNotes(osmd, info.pitches, color);
                markPainted();
            }
            // Show how long to keep holding, but only in the full-guidance hint mode
            // — the same beginner crutch the pre-highlight belongs to. A sight-reader
            // who dialled hints down gets no afterglow.
            if (aids.noteHints === "always" && !timedKeyHints) {
                holdIndicator.begin(
                    info.pitches.map((note, index) => ({
                        note,
                        // Its own written length, falling back to the position's when
                        // the step had no expectation for this key.
                        durationMs: info.writtenHoldsMs[index] ?? info.holdMs,
                    })),
                );
            }
            // Record the cleared note — its timing, a hold per pitch for the release
            // to close — and ease the adaptive metronome toward the player's own pace.
            recorder.cleared(info);
            loopPractice.cleared(info);
            // Sound the sitting-out hand across the gap up to your next note, laid
            // out at the pace you're playing at right now (a no-op unless the duet is
            // on). Uses the live tempo captured for this render, so it tracks the same
            // adaptive pace the metronome eases toward.
            accompaniment.onCleared(info.index, liveTempo);
        },
        onWrong: ({ index, misses }) => {
            train({ type: "mistake" });
            stumbledRef.current.add(index);
            // The tries budget spent on a hidden note reveals it red — the lesson
            // arrives, and (keep-going aside) the run still waits for the right key.
            hidden.revealMissed(index, misses);
            markPainted();
        },
    });
    // Stop the self-paced run, and the duet with it. The duet schedules the other hand
    // across the whole gap up to your next note on timers of its own, so stopping the
    // matcher alone would leave those notes arriving one by one after the run has ended,
    // and under Listen when Listen is what took over. A run that reached its end rings
    // out instead: the other hand's closing notes are the end of the piece.
    const stopSelfPaced = ({ ringOut = false }: { ringOut?: boolean } = {}) => {
        planPerformance.stop();
        if (!keepUp.active()) train({ type: "stop" });
        loopPractice.stop();
        if (!ringOut) {
            accompaniment.stop();
        }
        matcher.stop();
    };

    // Keys the player is holding down right now. A finished run defers leaving full
    // screen while any of these ring, so the last note plays out for as long as it is
    // held instead of being cut off the instant the run completes.
    const funnel = useNoteFunnel({
        keepUpActive: keepUp.active,
        registerKeepUp: keepUp.registerNote,
        registerNote: matcher.registerNote,
        markImprecise: recorder.markImprecise,
        recordRelease: recorder.released,
        recordPedal: recorder.pedal,
        releaseVoice: synth.releaseNote,
        setPedal: synth.setPedal,
    });
    const holdingNote = funnel.holding;
    const planPerformance = usePlanPerformance(
        matcher.sectionResult,
        holdingNote,
        setHand,
        handMap,
        (task) => {
            setPassageHands(null);
            setPlannedRange({ from: task.from, to: task.to });
            loop.setFrom(task.from);
            loop.setTo(task.to);
            onPlanPassage?.(task);
        },
    );
    const { progress: planProgress, stop: stopPlan } = planPerformance;
    function playKey(event: MidiNoteEvent) {
        // The previous chord's releases still belong to the original hand.
        // A burst can finish another short passage, so replay buffered keys
        // through this same boundary.
        if (plannedRange && planPerformance.defer(event, funnel.isHeld(event.note))) return;
        if (event.kind === "noteon") {
            funnel.listener.onNoteOn(event);
        } else {
            played.release(event.note);
            timing.release(event);
            funnel.listener.onNoteOff(event);
        }
    }
    // The play surface: the computer keyboard is one of the three ways to play here,
    // so it takes the keys it needs while this is mounted.
    useMidiInput({
        ...funnel.listener,
        keys: true,
        onNoteOn: playKey,
        onNoteOff: playKey,
    });
    // The funnel moves the engine's pedals as they change; a pedal already held when the
    // surface opens has no change left to send.
    useHeldPedals();
    const connected = useMidiConnected();

    // The ghost race — a previous run replayed against the clock on the staff and the
    // race track. Armed at run start; the run clock's zero is the capture's startedAt.
    const runStartedAt = useCallback(() => recorder.startedAt(), [recorder]);
    const ghostRace = useGhostRace({
        id,
        canShareGhost,
        getOsmd,
        practicing: matcher.practicing,
        complete: matcher.complete,
        runStartedAt,
    });

    // Section looping: the loop range, the click-to-select, and the red overlay that OSMD's
    // fresh SVG drops on each render (repainted off renderVersion). A click builds the range
    // only when the score is idle — not mid-run or mid-playback (canSelect), read at click
    // time so it can see the transports created below.
    const loop = useLoopSelection({
        containerRef,
        measureBoxes,
        measureCount,
        renderVersion: score.renderVersion,
        fixed: plan,
        canSelect: () => !matcher.practicing && !listenPlayback.active() && measureCount > 1,
        // A tap with the loop off puts the cursor at that bar, so Practice and Listen
        // pick up from the tapped spot instead of the top or the last handoff.
        onBareClick: (bar) => {
            const osmd = getOsmd();
            if (!osmd) {
                return;
            }
            seekToBar(osmd.cursor, bar);
            clearFeedback();
            osmd.cursor.show();
            centerCursor();
        },
    });

    // A loop turned off (or never set) leaves the whole piece drawn, so the mode can be
    // left on without stranding the reader on a range that no longer applies. Keyed on
    // the numbers rather than an object, so this settles rather than re-firing.
    const focusOn = focusLoop && loop.on;
    useEffect(() => {
        setFocusRange(focusOn ? { from: loop.from, to: loop.to } : null);
    }, [focusOn, loop.from, loop.to]);

    // A practice run in progress holds the app-wide activity signal, so a
    // service-worker reload arriving mid-run waits until the run ends. The
    // effect cleanup ends it on finish, abort or unmount alike.
    const practicing = matcher.practicing || !!planProgress;
    useEffect(() => {
        if (practicing) return services.activity.begin();
    }, [practicing, services.activity]);

    // The listening transport — Listen and take-replay share one cursor walk, one clock,
    // one stop. It reads the loop range and tempo live, marks the score as painted when its
    // trail lands, and leaves the cursor shown if the matcher owns it.
    // Read live, like every other reader Listen is handed: Listen started from a run
    // captures this in the closure it ends with, and by then the run it stopped has long
    // since committed as stopped — a value snapshot would still say practising and leave
    // the cursor parked on the last note.
    const practicingRef = useLatest(matcher.practicing);
    const isPracticing = useCallback(() => practicingRef.current, []);
    const listenPlayback = useListenPlayback({
        getOsmd,
        synth,
        tempo: readTempo,
        shaped: () => prefsStore.load().listenShaping,
        loop: loop.read,
        singlePass: plan,
        passageHand: plan ? activeHand : undefined,
        onPassEnd: fullscreen ? exitFullscreen : undefined,
        // The same wipe the run does at a repeat barline. Listen colours the bars it has
        // played with a blue trail, and a written repeat sends it back over them — so
        // without this the trail stops saying where the music has reached at exactly the
        // moment the score asks for those bars again.
        onRewind: clearPaint,
        centerCursor,
        marks,
        // The notes highway follows Listen too, so choosing that reading mode does not
        // mean losing it the moment the computer takes over the music.
        onPosition: matcher.preview,
        onPulse: timing.pulse,
        markPainted,
        isPracticing,
        // Light the notes on a connected instrument as Listen plays them, and let
        // them go the moment playback stops.
        echoNote,
        silenceEcho,
    });

    // The play-along above reports its position through this; the matcher it feeds is only
    // built here.
    previewRef.current = matcher.preview;

    // Leaving the playing surface stops what the surface was playing.
    //
    // Closing full screen used only to close full screen: Listen and the play-along carried
    // on underneath, sounding the piece with nothing on screen to stop them, and re-opening
    // full screen dropped you back into a performance already in progress. A self-paced run
    // is left alone — it makes no sound of its own and waits indefinitely, so there is
    // nothing to interrupt.
    const leavePlaySurface = useCallback(() => {
        stopPlan();
        listenPlayback.stop();
        keepUp.stop();
        exitFullscreen();
    }, [listenPlayback, keepUp, exitFullscreen, stopPlan]);

    // Re-centre the treadmill as the matcher advances through the piece — the cursor
    // position isn't a value centerCursor reads, so depend on done/practicing to fire it.
    // biome-ignore lint/correctness/useExhaustiveDependencies: done/practicing are the advance signal, not centerCursor inputs
    useEffect(() => {
        centerCursor();
    }, [centerCursor, matcher.done, matcher.practicing]);

    // Grade a run once it completes. The whole decision lives in useRunGrading, which
    // needs none of the surface — only the matcher's counters and the capture — so a
    // finished run can be driven through it in a test without a rendered staff.
    const grading = useRunGrading({
        complete: matcher.complete,
        holdingNote,
        cleared: matcher.done,
        ...gradedTally({
            positions: matcher.total,
            wrong: matcher.wrong,
            missed: matcher.missed,
        }),
        capture: recorder.capture,
        runTempo: recorder.tempo,
        intendedTempo: initialTempo,
        partial: recorder.partial,
        id,
        title,
        // The daily is one piece for everyone and a grid people compare, so it can only be
        // answered by playing the notes everyone else is playing. Withheld rather than
        // recorded-and-ignored, because the daily is marked done before a run's credit is
        // weighed at all.
        daily: reduction === "" ? daily : undefined,
        // A run played on a thinned reading is not a run of the piece that was written, so
        // it earns nothing that belongs to the piece: it never marks it learned, never takes
        // its star, never becomes its ghost or its section best, and never answers the
        // daily. It still counts as practice — the notes were read and played — which is
        // exactly what an ephemeral run already means here.
        //
        // What it does NOT do is refuse the reading credit outright. The reduction has a
        // grade of its own, measured off the notes actually played by the same model that
        // grades everything else, so playing the melody of a hard piece is worth what
        // playing an easy piece is worth, because by that measure it is one. Withholding it
        // would be the inconsistent choice, and there is nothing to farm: the catalogue is
        // full of genuinely easy pieces that cost the same effort.
        ephemeral: ephemeral || reduction !== "",
        assessment,
        looped: loop.on,
        sightReading: sightRead.on,
        atTempo: enforceTempo,
        services,
        playNote: synth.playNote,
        publishMilestone,
        recordResult: (outcome) => {
            runResult.record(outcome);
            // Only the just-finished exercise supplies a reliable bar map.
            // A daily, assessment or sight-read has its own completion flow.
            setSuggestion(
                assessment || daily !== undefined || sightRead.on || loop.on || enforceTempo
                    ? null
                    : suggestPractice(
                          outcome.notes,
                          outcome.tempoCurve?.hotspots ?? [],
                          measureCount,
                      ),
            );
        },
        reportProgressSaved: runResult.markProgress,
        adoptOwnRun: ghostRace.adoptOwnRun,
        onGraded,
        onRunComplete,
    });

    // Keeping the finished run without a Save press. The hook owns the one-per-run latch
    // and every way out of a run that still owes a take — see useTakeAutosave for why the
    // save waits on the last key coming up.
    const takes = useTakeAutosave({
        complete: matcher.complete,
        holdingNote,
        ephemeral,
        capture: recorder.capture,
        // A clean finish may already have advanced the dial for the next run.
        tempo: recorder.tempo.current,
        beatsPerBar,
        // The hand the run was graded on, which a single-staff piece holds at both whatever
        // the link seeded the selector with: a take stamped with a hand the score does not
        // have finds none of its notes when the video export looks for them.
        hand: activeHand,
        finishedGrade: grading.finishedGrade,
        save: takesList.save,
        onSaved: runResult.markSaved,
        now: scheduler.now,
    });

    // When a run finishes, bring the result into view: the player's eyes are on the
    // keyboard, and the grade renders below it (and below the whole score on the way
    // out of full screen), so it can otherwise land off-screen unnoticed. Honour
    // reduced-motion, and wait a frame so the post-run layout has settled first.
    // Re-opening a finished daily seeds the grade on mount; that must not yank the
    // page down, so scroll only for a run completed in this session.
    useEffect(() => {
        if (!runResult.grade || !grading.fromRun()) {
            return;
        }
        const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const frame = scheduler.frame(() => {
            gradePanelRef.current?.scrollIntoView({
                behavior: smooth ? "smooth" : "auto",
                block: "center",
            });
        });
        return () => scheduler.cancelFrame(frame);
    }, [runResult.grade, scheduler, grading]);

    // Finishing a run leaves full-screen play, so the grade, share card and per-note
    // strip — all hidden while full screen to keep the play surface clean — come into
    // view. Without this a completed full-screen run looks stuck: the score just ends
    // with nothing shown. The hook's fullscreenchange sync keeps state honest if the
    // player has already left on their own. The exit waits while the player still holds
    // a key so the final note rings out for as long as it is held rather than being cut
    // off the instant the last note lands; releasing it drops out of full screen.
    //
    // Only for the run that is on the surface. Anything that takes the stage after a
    // finished run forgets its completion (endFinishedRun below); left standing, it would
    // close the full screen the next run had just opened.
    // The plan owns the surface through the last key-up and the save between passes.
    const finished = matcher.complete || matcher.sectionResult !== null;
    useEffect(() => {
        if (fullscreen && !planProgress && runSettled({ complete: finished, holdingNote })) {
            exitFullscreen();
        }
    }, [finished, fullscreen, holdingNote, exitFullscreen, planProgress]);

    // Ending a run when the surface goes quiet. The order is the logic — see useEndRun,
    // which also silences the module-singleton audio engine on unmount.
    useEndRun({
        active: fullscreen,
        stillPlaying: () => listenPlayback.active() || keepUp.active() || matcher.practicing,
        stopListen: listenPlayback.stop,
        gradeOwedRun: grading.gradeIfOwed,
        saveOwedTake: takes.saveIfOwed,
        stopKeepUp: keepUp.stop,
        stopSelfPaced,
        cancelPendingStart: () => {
            startPress.cancel();
            sightRead.cancel();
        },
        restoreScore: () => {
            hidden.restore();
            vanishing.restore();
        },
        silence: ({ ringOut }) => {
            synth.silenceAll({ letStrikesRing: ringOut });
            silenceEcho();
            // Everything else going out stops here, and a lit key is going out too —
            // left alone it would still be glowing on an instrument nobody is playing.
            keyLights.clear();
        },
    });

    // Each run commits to an instrument as it starts; the commitment is let go of once
    // nothing is playing, so between runs a note is the recorded piano whenever its
    // recording is there.
    const running = listenPlayback.playing || keepUp.running || practicing;
    useVoiceCommitment(running);
    useEffect(() => {
        if (!running) {
            // A run can finish while the last chord is still ringing. Its
            // actual key-ups still belong to this pass until the next start.
            timing.stop((finished && holdingNote) || keepUp.result !== null);
        }
    }, [running, timing, finished, holdingNote, keepUp.result]);

    // A keyboard that lights its own keys shows the position the run is on, from the
    // same look-ahead the notes highway draws. `aids.noteHints` is the policy already
    // resolved for this run, so a sight-read arrives here as "never" and needs no
    // second check.
    useKeyLights({
        lights: keyLights,
        enabled: keyLightsOn,
        practicing: matcher.practicing,
        hints: aids.noteHints,
        missedHere: matcher.missedHere,
        upcoming: matcher.upcoming,
    });

    // Playing goes full screen on every device. The play surface holds controls that live
    // only there — Listen, the finger-number and follow-the-note toggles, the on-staff
    // exit — so the run needs the room whatever the screen size. On a phone it also
    // reclaims the browser chrome (the URL bar) that the keyboard would otherwise crowd out.
    const enterPlayFullscreen = () => {
        if (!fullscreen) {
            enterFullscreen();
        }
    };

    // A finished run is over once something else takes the stage. Its grade and take are
    // settled first, because both wait on the keys coming up and a key may still be down;
    // then its completion goes. Kept, it would read as the new run's: the full screen just
    // opened would close again, stopping a play-along in its count-in or a sight-read in
    // its study, and the grading latch the new run clears would face a finished run whose
    // capture has already been replaced.
    const endFinishedRun = () =>
        settleFinishedRun({
            grade: grading.gradeIfOwed,
            save: takes.saveIfOwed,
            forget: matcher.reset,
        });

    // Start Listen: the play surface goes full screen, any self-paced run stops, and the
    // transport walks the cursor from wherever it sits — the note Practice was on when
    // handing over, or where a paused run left off — instead of rewinding, so play can pass
    // back and forth without losing the place.
    // `onStage` says whether this came from the full-screen transport or from the resting
    // page. Listening from the page is "what does this sound like?" — a question asked
    // BEFORE committing to the playing surface, so answering it by throwing the reader into
    // full screen would be answering a different question.
    const listen = (onStage = true) => {
        if (listenPlayback.active() || keepUp.active()) {
            return;
        }
        const from = resumePoint();
        const at = resumeOrdinal();
        if (onStage) {
            // On stage after a finished run means its final note is still held; Listen
            // takes the surface from it.
            endFinishedRun();
            enterPlayFullscreen();
        }
        stopSelfPaced();
        clearFeedback();
        // Before Listen touches the cursor: collecting the lookahead walks it, and a walk
        // afterwards would drag Listen's own position back to the top of the piece.
        matcher.preview(from);
        // With hidden notes on, Listen is the "hear it first" half of ear practice: the
        // phrase sounds over a blanked staff, ready to be played back. Only on the playing
        // surface, though — blanking the staff on the reading page would take the music
        // away from somebody who came to read it.
        if (onStage) {
            hidden.conceal();
        }
        synth.commitVoice();
        listenPlayback.start(from, at);
    };

    // Restart Listen from the top (or the loop's start bar). The trail wipes like a
    // fresh practice run, so the blue tells the story of this pass only.
    const restartListen = () => {
        if (!listenPlayback.playing) {
            return;
        }
        listenPlayback.stop();
        timing.clear();
        if (score.painted()) {
            score.wipePaint();
        }
        synth.commitVoice();
        listenPlayback.start(0);
    };

    // Wipe the self-paced run's result and the earned milestone. A fresh self-paced run
    // and a keep-up run both clear them, so a finished self-paced result can't linger
    // beneath the next run, and its Save prompt can't save a stale take (a keep-up run
    // never rewrites the capture the prompt would save).
    const clearSelfPacedResult = () => {
        runResult.clear();
        setSuggestion(null);
        dismissMilestone();
    };

    // Credit only consecutive passes over the same notes with the same hand
    // and clock. A result button can supply a new range before loop renders it.
    const exercise = (range: { from: number; to: number } | null) =>
        JSON.stringify([
            id,
            activeHand,
            transpose,
            reading.reduction,
            enforceTempo,
            aids.forgiving,
            sightRead.on,
            hiddenNotes,
            range?.from,
            range?.to,
        ]);
    const trainerStreak =
        cleanExercise && cleanExercise === exercise(loop.on && !enforceTempo ? loop : null) ? 1 : 0;

    // Start a tempo-locked play-along: the play surface goes full screen, any self-paced
    // run stops, last run's result and colours wipe, and the keep-up clock takes over —
    // scoring only the practised hand, exactly as self-paced practice does.
    const playAlong = () => {
        const osmd = getOsmd();
        if (!osmd || keepUp.active()) {
            return;
        }
        // Take over from Listen rather than refusing while it plays, exactly as the
        // self-paced run does. Refusing made the button dead: press Listen, press Practice,
        // and nothing at all happened — no run, no full screen, no reason given.
        listenPlayback.stop();
        endFinishedRun();
        enterPlayFullscreen();
        stopSelfPaced();
        // Before the play-along takes the cursor over: collecting the lookahead walks it,
        // and a walk afterwards would drag the run's own position back to the top.
        matcher.preview(0);
        // Keep-up is read-at-tempo: a blanked staff would be unreadable, so the
        // hidden-notes game stays a self-paced feature, and the read-ahead drill
        // likewise gives the whole score back for the run.
        hidden.restore();
        vanishing.restore();
        clearSelfPacedResult();
        clearFeedback();
        if (score.painted()) {
            score.wipePaint();
        }
        const accompany = duet && activeHand !== "both";
        synth.commitVoice();
        train({ type: "start", exercise: lockTempo ? null : exercise(null), loop: false });
        keepUp.start({ hand: activeHand, guideNotes, accompany });
    };

    const saveCurrentTake = () => takes.saveNow(runResult.grade);

    // Replay a saved take: any Listen in progress hands the transport over, and the
    // self-paced matcher stops so the replay owns the cursor.
    const replayTake = (take: Take) => {
        stopSelfPaced();
        clearFeedback();
        synth.commitVoice();
        listenPlayback.replay(take);
    };

    const deleteTake = (takeId: string) => {
        if (listenPlayback.activeReplayId === takeId) {
            listenPlayback.stop();
        }
        takesList.remove(takeId);
    };

    const practice = (resume = true, suggestedRange?: { from: number; to: number }) => {
        // A result button starts the loop in the same gesture that selects
        // it. The panel state will be committed on the next render. All
        // parts of this run must already agree on the new range.
        const section =
            plannedRange ?? suggestedRange ?? (loop.on ? { from: loop.from, to: loop.to } : null);
        const isMine = startPress.press();
        loopPractice.stop();
        // A completed run whose auto-take-save is still pending — the player pressed Practice
        // or Restart while still holding the final note, before its release fired the deferred
        // save — would be lost once the capture and completion latch are replaced below. Save
        // it first, closing its hold at this instant, exactly as leaving the surface does —
        // and grade it first, since the grade waits for the keys to come up and the take
        // reads the grade at the moment it is saved.
        endFinishedRun();
        // Take over at the cursor's current position when resuming (handing over from
        // Listen, or continuing a run stopped partway); Restart passes resume=false to
        // begin at the top. The top of a fresh piece reads as 0 either way.
        const from = resume && !plan ? resumePoint() : 0;
        // Which pass through a repeat that onset is on, read off the same cursor before
        // anything below walks it back to the top. Read at onset 0 too: a repeat that
        // opens at bar one prints its second pass there, and only the cursor position
        // tells it from the top of the piece.
        const fromOrdinal = resume && !plan ? resumeOrdinal() : null;
        // A selected range always starts at its own beginning, even after Listen.
        const partial = !section && fromOrdinal !== null && fromOrdinal > 0;
        enterPlayFullscreen();
        listenPlayback.stop();
        clearSelfPacedResult();
        // A Restart mid-run replaces a run that is still matching. Off sight-read the new
        // run takes over at once below, but a sight-read starts it only after the study
        // countdown, and a run left matching through that gap would take the keys pressed
        // while studying, finish on them, and spend the grade and the take on itself. The
        // cursor has been read for the resume point already, so stopping here loses nothing.
        stopSelfPaced();
        recorder.begin({
            tempo: readTempo(),
            partial,
            pedalDown: pedalHeld("sustain"),
            at: scheduler.now(),
        });
        grading.reset();
        stumbledRef.current.clear();
        takes.reset();
        keepUp.clearResult();
        resyncLive();
        clearFeedback();
        // The hand the matcher and the ghost step through: the whole grand staff
        // when there's a single staff, otherwise the hand being drilled. (Fingering
        // is printed on the staff at load time, not computed per run.)
        // A fresh run from the top wipes the previous run's colours for a clean slate; a
        // resumed run (taking over from Listen) keeps them, so the blue Listen trail and
        // any earlier green survive and the score shows how the whole piece was played.
        if (!partial && score.painted()) {
            score.wipePaint();
            // A fresh render rebuilt the SVG, so any previous blanks are gone with it;
            // forget them and blank the new elements below.
            hidden.restore();
            vanishing.restore();
        }
        // Blank the noteheads (a no-op unless hidden-notes is on, or when a resumed
        // run is already concealed). Runs before the matcher seeks the cursor — the
        // collection walk resets it.
        hidden.conceal();
        // Same for the read-ahead drill, which walks the cursor the same way.
        vanishing.arm();
        // Arm the ghost race post-render, so its marker moves along the freshly drawn notes.
        ghostRace.arm({ partial, loop: section !== null, ephemeral, raceGhost, hand: activeHand });
        // Read both hands off the freshly drawn score so the duet can sound the one
        // you're not practising (inert unless the duet is on).
        accompaniment.prime(plannedRange);
        // Everything above prepares the run; this starts it. Held apart because a
        // sight-read waits out its study countdown first, and in that gap the player
        // can press Listen, Stop or Practice again — so the start is claimed by a
        // token and dropped if anything since has taken the surface. Without that, a
        // countdown resolving late would start a run over whatever is now playing.
        const begin = () => {
            if (!isMine() || listenPlayback.active() || keepUp.active()) {
                return;
            }
            // With the section loop on, Practice drills the selected bars on repeat, the
            // same range Listen laps, instead of running the whole piece once.
            // One piano for the whole run, whatever arrives while it plays.
            synth.commitVoice();
            loopPractice.begin({ looped: section !== null, pieceId: ephemeral ? undefined : id });
            if (plannedRange && passageHands) {
                planPerformance.begin(id, measureCount, plannedRange, activeHand, passageHands);
            }
            train({
                type: "start",
                exercise: partial || lockTempo ? null : exercise(section),
                loop: section !== null,
            });
            matcher.start(
                from,
                section,
                // Which PASS to resume on. A printed onset names two places on a repeated
                // piece; the cursor position it was read at names one, so a handoff from
                // Listen mid-repeat carries on over the pass that was playing.
                fromOrdinal,
            );
            if (plannedRange && !matcher.active()) stopSelfPaced();
        };
        // A sight-read gets its moment to take the piece in first — key, metre, shape —
        // exactly as a real sight-reading test does. Off the mode, the run starts now:
        // deferring every run by even a microtask would let a Listen pressed straight
        // after Practice be overtaken by the run it just replaced.
        if (sightRead.on) {
            // A cancelled countdown never resolves, so the run it belonged to is
            // simply never started. Should the countdown ever fail instead, the run
            // stays unstarted rather than surfacing as an unhandled rejection.
            void sightRead.study().then(begin, () => {});
            return;
        }
        begin();
    };

    const suggestedPractice =
        suggestion && ready && !running && !enforceTempo && !loop.on && !sightRead.on
            ? {
                  ...suggestion,
                  start: () => {
                      // Keep the current full score visible. Reviving an old
                      // focused loop here would reload it and cancel this start.
                      setFocusLoop(false);
                      loop.toggle(true);
                      loop.setFrom(suggestion.from);
                      loop.setTo(suggestion.to);
                      practice(false, suggestion);
                  },
              }
            : null;

    // Which keys the on-screen keyboard lights as "play now". A keep-up run owns the
    // input on its own clock, so the keys follow its current beat (the matcher is
    // stopped, its `expected` frozen); self-paced follows the matcher, gated by the
    // reveal-hint setting. Either way "never" keeps the keyboard dark.
    const hintNotes = ((): number[] => {
        if (aids.noteHints === "never") {
            return [];
        }
        // A keep-up run owns the input on its own clock, so the keys follow its beat.
        if (keepUp.running) {
            return keepUp.expected;
        }
        const helping =
            aids.noteHints === "always" || (aids.noteHints === "miss" && matcher.missedHere);
        return helping ? matcher.expected : [];
    })();
    // A planned pass waits for the last finger to lift. Let its duration
    // guide finish with the key, then drain any fills before the next pass.
    const showHolds = matcher.practicing || (!!planProgress && holdingNote);
    useEffect(() => {
        if (!showHolds) holdIndicator.clear();
    }, [showHolds, holdIndicator.clear]);

    // Apply the new hand to the score, duet and matcher before starting it.
    // A completed write can continue an open session, never re-open one.
    const continuePlan = useLatest(() => {
        if (
            !plannedRange ||
            !passageHands ||
            listenPlayback.active() ||
            keepUp.active() ||
            matcher.active()
        )
            return;
        const keys = planPerformance.advance(plannedRange, passageHands, activeHand);
        if (!keys) return;
        rewindPass();
        hidden.restore();
        vanishing.restore();
        hidden.conceal();
        vanishing.arm();
        accompaniment.prime(plannedRange);
        loopPractice.begin({ looped: true, pieceId: ephemeral ? undefined : id });
        matcher.start(0, plannedRange);
        if (!matcher.active()) {
            stopSelfPaced();
            return;
        }
        for (const event of keys) playKey(event);
    });
    useEffect(() => {
        if (!fullscreen || !planProgress) return;
        if (score.loadError) stopPlan();
        else if (ready && passageHands) continuePlan.current();
    }, [fullscreen, ready, planProgress, passageHands, score.loadError, stopPlan]);

    // The run's tempo re-referenced to the piece's own, so the results panel reads the
    // lagging hand at the same scale the share grid was built with.
    const runTempoScale = tempoScale(
        recorder.tempo.current,
        initialTempo ?? recorder.tempo.current,
    );

    // Dismiss the rotate-your-phone nudge, and remember the choice.
    const dismissRotate = useCallback(() => {
        hints.markSeen(ROTATE_HINT_ID);
    }, [hints]);

    // The prop is read through a ref so this stays one function for the life of the
    // session: it sits in the shell's value, and a new identity each render would stop
    // that value ever holding.
    const onShowScoreRef = useLatest(onShowScore);
    const showScore = useCallback(() => onShowScoreRef.current?.(), []);

    // Piece — what is being played. Changes when a score loads or is transposed,
    // and not otherwise.
    const piece = useMemo(
        () => ({
            // Piece identity and framing.
            id,
            title,
            // The key signature the piece opens in, so a surface can say which black keys it
            // will ask for. Read from the score on the way in and moved with any transposition,
            // so it is what the player will actually be reading rather than what the file says.
            fifths: marks.fifths,
            credit: credit ?? "",
            license,
            daily,
            plan,
            passageHands,
            ephemeral,
            assessment,
            // The piece's own MusicXML, for consumers that render their own staff
            // (the exported video's recognizable score).
            xml,
            // The render surface.
            score,
            // Expose the new passage and its transports in the same render, once
            // this engraving has also reported which hands have notes to play.
            ready: ready && (!plan || passageHands !== null),
            loadError: score.loadError,
            staffCount,
            measureCount,
            focusXml,
            keyRange,
            // The same reading unrounded: the notes the engraving sounds, which is what
            // deciding whether they fit an instrument needs.
            sounding,
            // Whether the piece had to be moved to fit the instrument in the room, so the
            // transpose control can say why it is not on zero.
            instrumentFit,
        }),
        [
            id,
            title,
            marks.fifths,
            credit,
            license,
            daily,
            plan,
            passageHands,
            ephemeral,
            assessment,
            xml,
            score,
            ready,
            score.loadError,
            staffCount,
            measureCount,
            focusXml,
            keyRange,
            sounding,
            instrumentFit,
        ],
    );

    // Shell — the frame around the surface: full screen, orientation, which
    // panels are folded away. Changes when the reader rearranges their view.
    const shell = useMemo(
        () => ({
            // The layout shell + full-screen state.
            containerRef,
            rootRef,
            gradePanelRef,
            fullscreen,
            compact,
            shortPlan,
            leavePlaySurface,
            hideKeyboard,
            toggleKeyboard,
            comparing,
            needsStaff,
            canCompare,
            setComparing,
            fingerStrip,
            setFingerStrip,
            runsView,
            showScore,
            portrait,
            coarsePointer,
            rotateDismissed,
            dismissRotate,
            leadAction,
        }),
        [
            fullscreen,
            compact,
            shortPlan,
            leavePlaySurface,
            hideKeyboard,
            toggleKeyboard,
            comparing,
            needsStaff,
            canCompare,
            setComparing,
            fingerStrip,
            runsView,
            showScore,
            portrait,
            coarsePointer,
            rotateDismissed,
            dismissRotate,
            leadAction,
        ],
    );

    // Options — everything the setup panel and the quick controls edit. The
    // largest group by far, and the one that used to repaint the whole surface: a change
    // of trainer target has nothing to say to the keyboard or the result panel.
    const setup = useMemo(
        () => ({
            // Reading + keyboard framing.
            reading,
            // The aids a run actually reads with — the player's own settings, or the
            // sight-reader rung while the mode is on. Every surface reads these rather
            // than the stored preferences, so the override cannot be half-applied.
            aids,
            setNoteHints,
            // Tempo settings.
            tempo,
            setTempo,
            lockTempo,
            trainerOn,
            trainerStreak,
            setTrainerOn,
            trainerTarget,
            setTrainerTarget,
            metronomeOn,
            setMetronomeOn,
            // Play options.
            enforceTempo,
            setEnforceTempo,
            guideNotes,
            setGuideNotes,
            duet,
            setDuet,
            setForgiving,
            raceGhost,
            setRaceGhost,
            focusLoop,
            setFocusLoop,
            // Sight-read mode and its study countdown.
            sightRead,
            // What this piece scored the first time it was ever read cold, or null when it
            // has never been sight-read here.
            sightReadRecord,
            hiddenNotes,
            setHiddenNotes,
            revealTries,
            setRevealTries,
            transpose,
            setTranspose,
            showMine,
            setShowMine,
            hasSaved,
            // What the selector shows, and the hand the run actually plays — both on a
            // single-staff piece whatever the selector holds.
            hand,
            activeHand,
            setHand,
        }),
        [
            reading,
            aids,
            setNoteHints,
            tempo,
            setTempo,
            lockTempo,
            trainerOn,
            trainerStreak,
            setTrainerOn,
            trainerTarget,
            setTrainerTarget,
            metronomeOn,
            setMetronomeOn,
            enforceTempo,
            guideNotes,
            duet,
            setForgiving,
            raceGhost,
            setRaceGhost,
            focusLoop,
            sightRead,
            sightReadRecord,
            hiddenNotes,
            setHiddenNotes,
            revealTries,
            setRevealTries,
            transpose,
            setTranspose,
            showMine,
            hasSaved,
            hand,
            activeHand,
            setShowMine,
            setGuideNotes,
            setEnforceTempo,
            setDuet,
        ],
    );

    // Run — the live performance and what comes of it. The only group that
    // changes while somebody is playing, so it is the only one the surface follows at
    // that rate.
    //
    // Deliberately not memoised, unlike the three above it. Its contents change on very
    // nearly every render of this hook — the matcher and the playback do — so a memo
    // could hold only if the transport actions it also carries were each wrapped in a
    // dependency array of their own. Those are the longest functions in the file, and a
    // dependency missed in one is a stale closure in the middle of a run: a worse bug
    // than the re-renders it would save, and one the tests would not reliably catch.
    // What the split buys is above: a tweak in the setup panel no longer touches the
    // score, the keyboard or the result panel, because those three values do hold.
    const run = {
        // Transports and the run.
        matcher,
        planProgress,
        planFeedback: planPerformance.feedback,
        clearPlanFeedback: () => {
            planPerformance.clear();
            matcher.reset();
            const restored =
                plannedRange && planPerformance.savedHand(id, measureCount, plannedRange);
            if (restored) setHand(restored);
        },
        keepUp,
        listenPlayback,
        ghostRace,
        loop,
        // The feed rather than the fills: one stable object, so a hold no longer
        // rewrites this value sixty times a second and repaints every panel that
        // reads it. The keyboard subscribes for itself.
        holds: holdIndicator.holds,
        hintNotes,
        pitchHint,
        // MIDI connection.
        connected,
        runResult,
        suggestedPractice,
        runTempoScale,
        // Saved takes.
        takes: takesList.takes,
        // Actions the surface drives.
        listen,
        restartListen,
        practice,
        stopPractice: stopSelfPaced,
        playAlong,
        saveCurrentTake,
        replayTake,
        deleteTake,
    };

    return { piece, shell, setup, run };
}

type PlaySession = ReturnType<typeof usePlaySessionValue>;

export type PlayPiece = PlaySession["piece"];
export type PlayShell = PlaySession["shell"];
export type PlaySetup = PlaySession["setup"];
export type PlayRun = PlaySession["run"];

// Four contexts rather than one.
//
// A single value carrying everything meant every consumer heard about every change: a
// nudged trainer target repainted the keyboard, the score and the result panel, none of
// which have any use for it. Reading the surface's own consumers shows why that was so
// wasteful — of the fields they read between them, roughly three quarters are read by
// exactly one component, and the setup panel alone owns half of those.
//
// The split is by how fast a thing changes rather than by what it is about, because that
// is what decides who has to re-render. Piece changes when a score loads; shell when the
// reader rearranges their view; options when they tweak a control; run continuously,
// while somebody is playing. A component takes only the ones it needs and is left alone
// by the rest.
const PieceContext = createContext<PlayPiece | null>(null);
const ShellContext = createContext<PlayShell | null>(null);
const SetupContext = createContext<PlaySetup | null>(null);
const RunContext = createContext<PlayRun | null>(null);

function read<T>(value: T | null, what: string): T {
    if (!value) {
        throw new Error(`use${what} must be used within a PlaySessionProvider`);
    }
    return value;
}

// Each throws outside a provider, so a wrongly mounted surface fails loud rather than
// silently rendering an empty score.
export function usePlayPiece(): PlayPiece {
    return read(useContext(PieceContext), "PlayPiece");
}

export function usePlayShell(): PlayShell {
    return read(useContext(ShellContext), "PlayShell");
}

export function usePlaySetup(): PlaySetup {
    return read(useContext(SetupContext), "PlaySetup");
}

export function usePlayRun(): PlayRun {
    return read(useContext(RunContext), "PlayRun");
}

// Runs the whole play session and renders the full-screen shell around the surface. The
// shell owns rootRef (the full-screen target) and the full-screen background, so the
// surface inside reads everything else through context.
export function PlaySessionProvider({
    children,
    ...props
}: PlaySessionProps & { children: ReactNode }) {
    const { piece, shell, setup, run } = usePlaySessionValue(props);
    // Nested rather than composed into one wrapper: each provider re-renders its own
    // subtree when its value changes, and nesting is what keeps those four decisions
    // separate. Run is innermost because it changes most often, so the least sits
    // beneath it.
    return (
        <PieceContext.Provider value={piece}>
            <ShellContext.Provider value={shell}>
                <SetupContext.Provider value={setup}>
                    <RunContext.Provider value={run}>
                        <FullscreenProvider active={shell.fullscreen}>
                            <div
                                ref={shell.rootRef}
                                className={
                                    shell.fullscreen
                                        ? `fixed inset-0 z-50 flex flex-col bg-surface ${shell.shortPlan ? "gap-1 p-1" : "gap-2 p-3"}`
                                        : "space-y-3"
                                }
                            >
                                {children}
                            </div>
                        </FullscreenProvider>
                    </RunContext.Provider>
                </SetupContext.Provider>
            </ShellContext.Provider>
        </PieceContext.Provider>
    );
}
