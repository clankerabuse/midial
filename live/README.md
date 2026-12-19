# Midial live files

Run Midial locally with npm start. The live directory and chat history are local to this workspace. Keep the server on loopback.

## Read

- **project.json** holds version 3 JSON after the first save. Each channel contains named clips with absolute start ticks, durations and local notes. Use the IDs in this file. The main README describes the schema and migration from versions 1 and 2.
- **session.json** records the current revision, selectedClipId, any synchronization error and the last edit receipt. A missing selection means there is no focused clip. Selection changes leave the musical file untouched.
- **project.mid** and **summary.txt** are regenerated from the arrangement. Exported MIDI includes muted channels and rendered input layers.
- **project.json.bak** holds the previous valid saved score after a change. **project.json.pre-v3.bak** keeps the original legacy JSON at the first conversion save when no conversion backup already exists.
- **requests.json** and **replies.json** contain local chat history when chat has been used. Protect these files like the project itself.

## Apply a revision-checked edit

1. Read session.json and project.json. If the editor still has a legacy file, export the converted JSON from the app to inspect the new IDs. Confirm the revision is unchanged and there is no error.
2. Write edit.json atomically as UTF-8. Use a new request ID and the revision from session.json for base. Supply only the changes you want. The example uses sample IDs.
3. Wait for lastEdit.id in session.json to match your request. Check accepted and error. Reread project.json to verify. For stale revisions, reconcile the current song before preparing a new request.

```json
{
  "id": "example-001",
  "base": "replace-with-current-revision",
  "changes": { "tempo": 110 },
  "channels": { "bass": { "volume": 75, "pan": -8 } },
  "clips": { "pulse": { "name": "Verse", "start": 3840 } },
  "addChannels": [{
    "name": "Bells",
    "sound": "Glass bells",
    "addClips": [{
      "name": "Answer", "start": 5760, "duration": 1920,
      "notes": [{ "pitch": 72, "offset": 240, "length": 480, "velocity": 84 }]
    }]
  }]
}
```

Channel changes can include name, sound, view, muted, solo, volume, pan, input or addClips. The optional input uses a zero-based source index in from, semitones in transpose, ticks in delay and a velocity percentage. Set input to null to disconnect. Clip changes can include name, start, duration, velocity, strum or notes. Supplying notes replaces the entire array. The validator rejects locked-note replacement, overlapping clips in one channel, bad pitches, invalid routing and unplayable string assignments.

The file bridge applies valid requests directly. ChatGPT suggestions use a separate preview and require Apply changes in the editor. Manual chat accepts a JSON object with answer and proposal. The proposal is an edit like the example without id or base. An empty proposal leaves the song alone.
