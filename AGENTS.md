# AGENTS.md — Guitar-first composition editor

## Mission
Build a free, local-first browser application for composing, auditioning, analyzing, and exchanging guitar chord progressions. The guitar fretboard, tablature, and MIDI piano roll must be synchronized views of the same musical data. Prioritize physically playable voicings and expressive harmony over generic DAW functionality. No AI APIs, paid services, accounts, or backend required.

## Working conventions
- Inspect the existing repository before choosing or changing architecture. If empty, scaffold the stack below.
- Implement in small, testable increments. Run tests, type checking, and production builds before declaring a milestone complete.
- Keep musical calculations independent of UI and audio code. Never silently change a user's voicing to match a chord label.
- Prefer simple, accessible controls, keyboard shortcuts, undo/redo, and clear error messages. Avoid unnecessary dependencies.
- Document setup, architecture, file format, known limitations, and commands in README.md.

## Proposed stack
Vite + React + TypeScript, with a lightweight state store (Zustand or equivalent), SVG or Canvas for the piano roll, Web Audio / Tone.js for playback, and a MIDI library such as @tonejs/midi for import/export. Verify library capabilities and licenses before adoption. Vitest for domain tests and Playwright for key browser flows. Use IndexedDB or local storage for autosave; downloadable JSON is the portable source of truth. No server needed beyond static hosting. Do not require a network connection for core editing after assets load.

## Musical domain model
Use integer MIDI pitches, explicit string assignments, and integer ticks (default 480 PPQ). String indices run low to high. Default tuning is drop D: D2 A2 D3 G3 B3 E4, MIDI [38,45,50,55,59,64]. Support standard tuning, custom tunings, and configurable fret count. Represent muted strings as null, open strings as 0. Do not confuse the low D with the fourth string D.

A project contains schemaVersion, title, tuning, tempo, time signature, PPQ, fretboard constraints, tracks, ordered chord events, and optional fill events. A chord event contains a stable ID, start tick, duration, role (main/fill), velocity, notes, optional user label, and optional strum timing. Each note has MIDI pitch and, where assigned, string and fret. Unassigned imported notes are valid and must be visibly flagged. For assigned notes, pitch = tuning[string] + fret. Keep a single authoritative note representation; derive tab and piano roll from it. Enforce one simultaneous fretted pitch per string in guitar mode. Preserve imported timing and velocity where possible; report unsupported MIDI features rather than silently claiming lossless round trips.

## Core interface
- Progression strip: editable chord cards with names, durations, bass notes, and optional fills between main chords. Add, duplicate, reorder, delete, loop, and audition cards. Support arbitrary length; start with eight main slots.
- Guitar tab: six rows high-to-low, click/type fret values, mute/open controls, copyable plain-text tab, and editable fretboard visualization.
- Piano roll: pitch and time axes, drag/move/resize notes, snap grid, multiselect, velocity editing. Editing a pitch should attempt a playable assignment; if none exists, preserve the note and show a warning. Never silently discard notes.
- Inspector: chord candidates, pitch names, intervals, bass, common tones, fret span, and ergonomic warnings. Distinguish inferred labels from user labels.
- Transport: play/pause/stop, loop selection, tempo, metronome, volume, chord audition, strum direction and spread. Start audio on user gesture. Provide a built-in synthesized pluck; optional licensed guitar samples can come later.
- Global undo/redo for meaningful edits, autosave, project import/export, MIDI import/export, and keyboard shortcuts. Keep all views synchronized through domain commands.

## Guitar ergonomics — non-negotiable
Default maximum fretted span is 3 (max positive fret minus min positive fret <= 3). Ignore muted and open strings in span calculations. Permit a 4-fret span when exactly two strings are fretted, e.g. G-string fret 6 and B-string fret 10 with open bass strings. Make this exception configurable. Allow manual overrides with warnings. Never treat a span check as proof of playability: account for number of fingers, possible barres, string separation, awkward finger crossings, and muted strings. Label ergonomic scores as estimates.

Voicing search: enumerate valid string/fret candidates for requested pitches or pitch classes, prune by string occupancy, fret span and required bass, then rank by retained common tones, bass movement, voice-leading distance, fret movement, finger count, and ergonomics. Distinguish exact-pitch re-fingering from octave-changing revoicing. Allow locks on bass, individual notes, strings, frets, and top voice. Preserve locks or report no solution. Return a diverse shortlist, not just near-identical candidates. Use deterministic tie-breaking and bounded search to keep UI responsive.

## Harmony tools
Implement pitch-class and interval analysis with multiple plausible chord names, inversions, omitted tones, extensions, and slash chords. Avoid inventing thirds or sevenths that are not sounded. Contextual key suggestions should be ranked hypotheses, not declarations. Support major/minor, modal mixture, borrowed chords, chromatic bass motion, pedal tones, common-tone harmony, and nonfunctional progressions.

Add a deterministic suggestion engine after core editing works. Generate candidates using chord templates and voice-leading search. User controls: brightness, melancholy, tension, harmonic novelty, bass direction, common-tone retention, and playability. These mood labels are heuristic, subjective preferences, not objective measurements. Allow replacing one chord, generating a continuation, or inserting optional fills. Show the actual pitches, tab, rationale, and preview before applying. Favor smooth individual voices and interesting color tones over automatic functional cadences. Do not force conventional major/minor resolution. Never overwrite existing work without an explicit apply action.

## Seed project and regression fixture
Use these exact user-specified drop D voicings, low to high (null = muted):
1. [5,5,null,6,null,null] — G2 D3 C#4; G5(add#11).
2. [0,0,4,6,null,null] — D2 A2 F#3 C#4; Dmaj7.
Optional fill after 2: [0,0,0,6,10,null] — D2 A2 D3 C#4 A4; Dmaj7(no3).
3. [4,5,null,6,null,null] — F#2 D3 C#4; Dmaj7/F#(no5).
4. [2,2,null,0,3,null] — E2 B2 G3 D4; Em7.
5–8. Empty main slots, ready for composition.
Default audition tempo 90 BPM, one bar per main chord, optional fill disabled initially. Tempo and duration are provisional defaults, not user requirements. When enabling a fill, let the user choose whether it subdivides the preceding chord or adds time. The aesthetic target is bright but sad, with ambiguous harmony and gentle voice leading. Keep this fixture unchanged in automated tests; users can freely edit a copy.

## Interoperability and collaboration
JSON must be human-readable, versioned, validated, and documented with examples and migrations. Export exact guitar octaves, string assignments, locks, timing, and optional fills. Include a compact plain-text tab export. MIDI exports contain actual sounding pitches, timing, tempo, velocity and optional strumming; MIDI alone cannot reliably preserve guitar fingering or fill semantics. On MIDI import, offer a guitar assignment pass and preserve unmatched notes. Provide a project summary export suitable for pasting into an AI conversation, and import revised JSON as a preview or separate copy. Never require AI integration. Use a safe file size limit, validate imported data, and do not execute imported content.

## Implementation milestones
1. Scaffold and domain: tuning, fret/pitch conversion, project schema, seed fixture, chord analysis, constraint tests.
2. Usable editor: progression cards, tab/fretboard, synchronized piano roll, undo/redo, basic playback. Deliver a working vertical slice before advanced features.
3. Persistence and interchange: autosave, JSON, tab, MIDI import/export, error handling and round-trip tests.
4. Voicing engine: constrained assignment, locked notes, ranking, alternative shapes, ergonomic inspector.
5. Composition assistance: harmonic suggestions, optional fills, continuation generation, audition/apply workflow.
6. Polish: keyboard accessibility, responsive desktop layout, performance profiling, offline asset handling, documentation and static deployment instructions.

## Acceptance tests
- Seed chord pitches match [43,50,61], [38,45,54,61], [42,50,61], [40,47,55,62]; fill matches [38,45,50,61,69].
- Seed shapes and special two-finger 6–10 fill pass default constraints; a three-fretted-note shape spanning four frets fails the default check.
- Editing tab updates piano roll and playback; editing piano roll updates tab or flags unassigned notes. Undo restores both views.
- Chord analysis correctly identifies the seed harmony without asserting absent notes.
- JSON round trip preserves all musical and guitar-specific data; MIDI round trip preserves supported pitches, timing, velocity and tempo within documented tolerances.
- Optional fills can be enabled/disabled without losing their notes. Reordering and duration edits maintain coherent timing.
- Locked pitches and strings are respected in suggestions. Impossible assignments are reported without data loss.
- Core workflow works without accounts, API keys or external AI services.
- Production build, type checks, unit tests and browser smoke tests pass.

## Scope boundaries
Do not build a full DAW, audio recording, cloud collaboration, plugin hosting, AI chatbot, or notation engraving in the initial release. Avoid premature microservices or custom audio engines. Real-time collaboration is a future option; exchanging JSON/MIDI files is sufficient for the first release.

## First task for Codex
Inspect the repository, write a short implementation checklist, then implement milestones 1 and 2 as a runnable vertical slice. Start with the seed progression and prove that editing tab, editing the piano roll, and auditioning chords use the same musical state. Add tests and a README. Continue through later milestones incrementally, preserving the working editor. Make reasonable reversible decisions independently; ask only when a genuinely consequential ambiguity blocks progress.
