# Midial

A local guitar composition editor with a file workspace for any assistant that can read and write local files. No account, API key, external AI service or separate database. Browser edits, auditioning, the piano roll and MIDI export use one score.

## Run

Install Node.js (tested on 26.15), run **npm ci** once, then **npm start** from this folder. On Windows you can also double-click **Start Midial.cmd**. Keep the terminal open while working. If the app is already running, use the address it printed. Stop with Ctrl+C.

Local editing works offline after installation. Vite serves the app on loopback and handles file synchronization in the same process. Keep it local, never expose the development server to a network.

## Give a harness access

Point a filesystem-enabled assistant at **live/**. A useful starting prompt is:

> Read live/README.md, session.json, summary.txt and project.json. Follow my current chord. Use the revision-checked edit.json workflow for changes I request. Check the receipt, describe the pitches you changed, and preserve my other work.

[Full harness protocol and examples](live/README.md) · The first local launch creates `live/project.json` from the seed. The score, backups and session files stay out of Git.

No build or export step is required between edits. An ordinary web chat needs a harness with local file access. Midial does not start an AI, send music anywhere, or grant file permissions. For a client without file access use Export → Summary or JSON and Import to preview a revision. Use JSON as the portable master. One live score is active per workspace. Export copies before switching projects.

## Compose

Choose **Sound** in the transport to try eight synthesized voices. While stopped, selecting a sound plays a short example. The same voice is used for playback, auditions and editing. Click a piano key to preview that pitch alone without editing the score. Click a piano roll note to hear it, then drag vertically to hear each new pitch before release. Turn on **Preview full chord** in the piano roll toolbar to hear the edited pitches together with the other notes ringing at the same onset. Previews also work on note creation, keyboard pitch changes and fret entry. Both preferences stay in this browser and leave the score and MIDI unchanged.

- Select any card. The seed has four chords and four empty slots. Double-click a card or open Inspector settings for duration, strum, label, velocity and optional fill. Slot 2 has the disabled 6–10 fill. Arrows, duplicate and delete move or remove a main together with its fill. Add inserts after the selected group.
- Type frets in the left Tab column and press Enter or blur. Use x for mute and 0 for open. Click a fret to toggle it. Use the tuning menu for standard, Drop D, six custom pitches, fret count or span constraints. Retuning preserves fret positions. Shapes offers exact-pitch alternatives when available. Finger counts and warnings are estimates.
- Double-click empty piano roll space to add, drag notes to move within an event, drag the right edge to resize, Shift-click to select several notes within a chord, or use arrow keys, Shift+left/right and Delete. Select notes to edit velocity or lock pitch and fingering. Stripes flag unassigned notes. Pitch edits try available strings and retain unplayable pitches.
- Space plays or pauses, Escape stops, Ctrl/Cmd+Z undoes and Ctrl/Cmd+Shift+Z redoes. Play skips trailing empty slots. Use the headphones or card triangle to audition. Loop the progression or a single selected chord. A score edit stops playback. The synth starts on a user gesture.
- Import previews JSON or metrical type 0/1 MIDI up to 2 MB. Apply explicitly replaces the live score and is undoable. MIDI notes are grouped by onset bar with per-note offsets and lengths. Guitar assignment is optional. The original imported file is untouched.

## Persistence and recovery

The browser queues edits against a revision. A conflicting file change pauses writes and lets you download the draft, use disk, or keep the browser version. Invalid intermediate JSON leaves the last valid music playing or visible. Correct the file and sync resumes. Unsent edits use local storage, and the current tab keeps up to 80 undo snapshots. The live folder holds a single rolling backup. This is not version control. Use one editing tab and one harness writer. Simultaneous direct filesystem writes are inherently racy. Prefer edit.json for changes during a session.

## Implementation

React + TypeScript, Vite, DOM/CSS roll, Web Audio, midi-file (MIT) and Lucide icons (ISC). See src/music.ts for the version 1 schema, constraints, chord analysis and shared performance events. src/voicings.ts searches exact-pitch permutations. src/store.ts handles history and synchronization. vite.config.ts watches fixed local files, validates changes, writes via temporary files, and exchanges state with the browser using Vite's existing local connection. src/patch.ts validates scoped edits. MIDI parsing runs in a time-limited browser worker. No imported content is evaluated.

Schema 1 has one Guitar track, ordered events and six-string tuning. The initial score generated in live/project.json and format examples in live/README.md show note and fill semantics. The immutable regression fixture is seed() in src/music.ts. No earlier schema exists. Unknown versions are rejected rather than migrated implicitly. Limits include 20–400 BPM, 2048 events, 256 notes per event, 8192 bars and 2 MB formatted JSON. Time signature and PPQ can be set through JSON.

## Checks and deployment

- npm run dev starts locally without opening a browser.
- npm run typecheck checks TypeScript. npm test runs Vitest.
- npx playwright install chromium installs the test browser. npm run smoke launches an isolated loopback server using .smoke-live and runs the browser flows.
- npm run build type-checks and bundles dist/. Serve it at a static site root for browser-local storage and manual file exchange. Live folder access requires the local npm start workflow.

## Current limits

MIDI export uses actual integer pitches, ticks, velocities, initial tempo and meter, including strum offsets. Tempo import rounds to the nearest BPM. Export rounds to the nearest microsecond per quarter. MIDI flattens tracks and channels, omits guitar metadata, controllers, program changes, later meter/tempo changes and trailing empty slots. Overlapping equal pitches can be ambiguous. The roll displays underlying note positions before strum. A string can be reused as soon as its previous note ends. Simultaneous pitches that cannot be assigned remain in the score. Analysis uses a finite template set. The exact-pitch search respects individual note locks. Independent bass/top/fret locks, octave-changing search, contextual key ranking and mood-based continuations remain future work. The current focus is direct editing and live file interchange.

## Timeline and editor views

Drag a main card onto another slot to take its position. The other cards shift to make room. Each fill travels with its main slot, even when disabled. The move buttons work with the same groups. Undo restores the prior order.

**Split** opens both editors. Use the chevrons beside their headings to collapse or expand them independently. **Fretboard** and **Piano roll** give each editor more room. Use the left and right arrows while a view tab has focus to switch views.

**Tablature** shows up to eight active slots and fills at once. Select a progression card to jump to its group. Choose a grid from quarter to 32nd notes. Each column is labeled in quarter-note beats relative to its slot. Existing off-grid attacks keep their own columns. Grid changes never quantize the score.

- For a riff, click the low D row of an empty slot and enter **0 → 2 → 3 → 5**. Enter also advances. Up and down move between strings. Type x or clear a cell to delete just that attack. Escape cancels the pending edit.
- For an arpeggio, enable **Let ring** and enter frets on different strings in successive columns. Colored lines show sustains. New notes normally last one grid step. Let ring extends new notes to the next attack on that string or the end of the slot. Inserting a note into a sustain shortens the earlier note. Locked sustains block insertion. Changing an existing fret keeps its timing.
- In the fretboard, choose a beat to inspect or edit the notes ringing at that attack. Span and finger estimates use that moment. Chord names summarize the slot. Shapes is available for single attacks. Use the roll to resize individual notes. Strum offsets apply within each simultaneous group. Compact text tab lists successive attacks without rhythmic spacing. JSON preserves exact timing.

**Sheet music** displays eight measures per page in guitar treble clef, written one octave above sounding pitch. Double-click a staff line or space to add a note. Choose a duration or let it ring to the end of its slot. Drag a notehead vertically to change pitch or horizontally to change its onset, including across slots. Use ↑ and ↓ for semitones. Press Delete or Backspace or click the trash button to remove the selected note. Repeated clicks cycle through unisons. Locked notes must be unlocked in the piano roll. Orange noteheads have unassigned pitches. Staff entry snaps to sixteenths and displays subdivisions down to 32nd notes and omits strum spread. Vertical edits preserve precise onset ticks. Editing a tied note changes its source throughout the score. Very short events can merge, and ties across page breaks are omitted. Use the roll for exact timing. The notation converter in src/notation.ts reads the same project as the other views. The local abcjs renderer loads when opening the score. Its MIT license is included in public/abcjs-LICENSE.txt.
