# Midial

A local MIDI arrangement editor. Each channel plays its own instrument. Clips live at absolute positions on one timeline and contain MIDI notes timed from the start of the clip. The piano roll is the channel itself. All clips use the same ruler, horizontal zoom and playhead. Keep the piano roll open on one channel and tablature on another to see both play at once.

![Keys & Guitar playing together in two channel rows](studio-preview.png)

## Run

Install Node.js (tested on 26.15), run **npm ci** once, then **npm start** from this folder. On Windows you can also double-click **Start Midial.cmd**. Keep the terminal open while working. If the app is already running, use the address it printed. Stop with Ctrl+C.

Local editing works offline after installation. Vite serves the app on loopback and handles file synchronization in the same process. Keep it local, never expose the development server to a network.

## Start a song

New installations open **Night Drive**, a five-channel example. Existing projects reopen automatically. Choose **New → Keys & Guitar** for a playable two-row example or **New → Blank project** for one empty channel. Download a JSON copy to keep an independent version of your music.

1. Choose **Add channel**, click its name to rename it, and choose the sound and editor in the row. Mute, solo and level control what you hear. The channel menu also has pan, MIDI input, duplication and deletion.
2. Drag across empty time to draw a clip of any snapped length. Double-click for a one-bar clip. **New clip** finds open time starting at the playhead. The timeline grows when you scroll right. Use the Bar field to jump directly to distant time without creating empty clips.
3. Edit any visible clip directly. Click its colored title to select it, or double-click the title to zoom every row to its time range. Rename it in the instrument header. The sliders button opens start, length and velocity. Use the chevron beside an instrument to fold its editor, or **Channels** to fold or expand all rows.
4. Double-click inside a piano roll clip to draw a note, or select the pencil for one-click entry. Drag a note to move it or its right edge to resize. Shift-click and box selection work on multiple notes in a clip. Scroll the keyboard vertically to change the pitch range for the whole row. The note list edits exact values in ticks. The velocity lane adjusts dynamics.
5. Drag clip titles horizontally or between instruments. Hold Alt while dragging to copy. Drag either end of the title to resize. Existing clips stay at their absolute positions. Overlaps in one channel are rejected. Use another channel to layer parts. Resizing keeps attacks in place and shortens releases at the right edge. Splitting leaves a crossing sustain with its original attack.
6. Click the ruler to seek all rows together. Use **− / +**, Ctrl or Cmd + wheel, or **Fit song** to zoom the arrangement. Pause holds the playhead. Stop returns to the beginning. Use the main transport to loop the song or the selected clip range.

Drag the bottom of any row to resize its height. The divider beside **Channels** resizes the instrument column for every row, keeping the timeline aligned. Arrow keys also move a focused divider. Double-click or press Home to reset it. Sizes and fold states stay in this browser, separate from the song and undo history.

In **Tablature**, type a fret number at the chosen time and string. Use **0** for an open string and **x** to remove a note. The grid follows the arrangement's zoom and playhead.

A channel remembers **Piano roll**, **Tablature**, **Sheet music** or **Note list** across all its clips. Assign strings in tablature to map unassigned MIDI pitches to available frets. Pitches outside the tuning or without a free string stay in the clip. String indices run low to high. The default is drop D. The tuning applies to the whole song. Changing it retains frets and changes assigned pitches.

In **Channel settings**, a destination can listen to one other channel in addition to its own clips. A source can feed several channels. Delay uses ticks, transpose uses semitones, and velocity uses a percent. Routing happens before mute and solo. Feedback loops and out-of-range pitches are rejected.

## Shortcuts

| Action | Shortcut |
| --- | --- |
| Play or pause when outside a field or button | Space |
| Stop | Escape |
| Undo or redo | Ctrl/Cmd + Z or Ctrl/Cmd + Shift + Z |
| Duplicate a focused clip at the next available position | Ctrl/Cmd + D |
| Split at the playhead or midpoint | Ctrl/Cmd + E |
| Move a focused clip or note | Left or right |
| Resize a focused clip or note | Shift + left or right |
| Transpose selected notes | Up or down |
| Remove selected notes or a focused clip | Delete or Backspace |

## ChatGPT and optional GPT API

For plan access, run **npm start** and choose **ChatGPT → Sign in with ChatGPT**. This requires a locally installed [Codex CLI](https://developers.openai.com/codex/cli/) with app-server support. If it is unavailable on PATH, set MIDIAL_CODEX_BIN to the absolute native executable path before starting Midial. Complete sign-in in the OpenAI browser tab. Use **Continue sign-in** if a popup was blocked. [Codex authentication](https://learn.chatgpt.com/docs/auth) uses your ChatGPT plan subject to its eligibility, workspace permissions and usage limits. Sign out in the chat panel.

After sign-in, click the **model and thinking level** beside Send. Choose a model above the slider, then drag the slider or use the arrow keys to adjust thinking. **Default** follows the default model reported by Codex. The slider shows that model’s supported levels. Speed appears when the model offers other speeds. Higher levels and Fast can consume more of your allowance. The available choices can differ from the [ChatGPT picker](https://help.openai.com/en/articles/20001354-choosing-a-model-in-chatgpt).

Choices stay in this browser until you reset them or sign out. Changing models restores the new model’s recommended settings. If a saved choice is unavailable, the picker displays a warning and uses the default. **Stop** interrupts a running plan reply. Requests time out after 15 minutes. Model settings apply only to ChatGPT plan messages.

The local helper starts [Codex App Server](https://learn.chatgpt.com/docs/app-server) over private standard I/O when chat opens. It uses a separate Codex home in ~/.midial/codex and an isolated working folder in ~/.midial/session. The login callback and credentials are managed by Codex. Midial requests an ephemeral, read-only thread for each turn with shell and web search disabled. Only the structured answer and edit proposal enter the score workflow.

**Send** shares the song, question, selection and up to eight recent exchanges with the same provider. Chat history can span project changes. Context is limited to 120 KB. Responses can propose changes to channels, clips, MIDI notes and tempo. Compare Original and Preview, inspect the changes and choose **Apply changes**. Stale proposals are rejected. Undo includes applied changes.

The optional paid API mode uses OPENAI_API_KEY in the local server environment and requires selecting Automatic replies. The Responses API uses store disabled. MIDIAL_GPT_MODEL can override the API model. Keep keys out of browser code. Manual mode copies the prompt for a separate ChatGPT session and accepts a pasted JSON reply.

## Project format and recovery

Version 3 JSON is the editable source of truth. Each clip has a unique ID, absolute start tick, duration in ticks, name, default velocity and notes. Each note has an integer pitch. Offset defaults to zero, length to the remainder of the clip and velocity to the clip default. String and fret are optional together. Assigned pitches equal tuning[string] + fret. Locks, channel sound, view, level, pan and MIDI routes survive JSON export. There are no placeholder events for gaps.

```json
{
  "schemaVersion": 3, "title": "Pulse", "tempo": 110, "ppq": 480,
  "timeSignature": [4, 4], "tuning": [38, 45, 50, 55, 59, 64],
  "frets": 24, "maxSpan": 3, "stretch": true,
  "channels": [{
    "id": "bass", "name": "Bass", "sound": "Round bass", "view": "Piano roll",
    "clips": [{
      "id": "pulse", "name": "Pulse", "start": 3840, "duration": 1920,
      "velocity": 90, "notes": [{"pitch": 38, "offset": 120, "length": 360}]
    }]
  }]
}
```

Version 1 and 2 imports preserve active musical events. Adjacent unlabeled events become phrases. Inactive fills are omitted and blank time becomes gaps. Opening a legacy file leaves the original JSON alone. Before the first local conversion save, the bridge creates live/project.json.pre-v3.bak if absent. The ordinary live/project.json.bak holds the previous saved version. Restore older material by importing a JSON copy.

The local editor autosaves to live/project.json and updates project.mid and summary.txt. If the file changes during editing, review the conflict before choosing which version to keep. A pending draft stays in browser storage. The local file interface and chat proposal format are documented in [live/README.md](live/README.md).

## MIDI and practical limits

MIDI import accepts metrical type 0 and 1 files. Each distinct track and MIDI channel pair becomes an instrument row. Channel 10 defaults to Studio kit. Note timing, length, velocity, initial meter and tempo are supported. Tempo rounds to the nearest BPM. MIDI export renders routes and includes muted channels. MIDI does not preserve clip boundaries, views, string assignments, mix controls or source routing. Later tempo and meter changes, controllers and program changes are ignored. Overlapping unisons can be ambiguous. The built-in instruments are synthesized. Sheet display rounds to 32nd notes.

Projects are limited to 15 channels, 8,192 bars and 2 MB of JSON. The MIDI importer also has a 2 MB input limit. Large projects can exceed the separate chat context limit.

## Implementation and checks

- src/session.ts owns channels, clips, timing, migration and validation. Each note retains its offset from its owning clip. The arrangement, MIDI and Web Audio use the clip start and that offset to place each note in song time.
- src/Timeline.tsx handles drawing, snapping, positioning and channel controls. src/ChannelEditor.tsx positions visible clips on the shared grid and maps the transport into each clip. src/Roll.tsx provides one pitch axis and shared note tools per row. src/ClipEditor.tsx hosts the linked views. src/session.ts keeps file compatibility separate from the available editor views. src/store.ts owns transactions, undo, drafts and live synchronization.
- src/music.ts holds pitch, string, timing and legacy conversion utilities. src/midi.ts and src/audio.ts handle interchange and playback. The lazy abcjs sheet renderer has a license in public/abcjs-LICENSE.txt.
- vite.config.ts provides the loopback file bridge. codex.ts handles local plan authentication and turns. src/sessionPatch.ts validates proposals against the current revision.

Run **npm run typecheck**, **npm test**, **npm run smoke** and **npm run build**. Browser tests use Chromium and isolated files under .smoke-live. Install the browser once with **npx playwright install chromium**. For static hosting, serve dist over HTTP at the site root. Static hosting stores edits in this browser and supports the manual chat workflow. Local file sync and plan sign-in require the local launcher.
