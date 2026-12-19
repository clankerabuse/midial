import {
  validate,
  requireClip,
  channel,
  type Session,
  type Channel,
} from "./session.ts";
function fields(
  v: unknown,
  allowed?: string[],
): asserts v is Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw Error("Expected a JSON object.");
  if (allowed)
    for (const k of Object.keys(v))
      if (!allowed.includes(k)) throw Error("Unsupported field " + k);
}
const clipFields = ["start", "duration", "name", "notes", "velocity", "strum"];
const channelFields = [
  "name",
  "sound",
  "volume",
  "pan",
  "muted",
  "solo",
  "view",
  "input",
  "addClips",
];
function update(c: Channel, item: unknown, id: string) {
  fields(item, channelFields);
  const { addClips, input, ...metadata } = item;
  Object.assign(c, metadata);
  if (input === null) delete c.input;
  else if (input !== undefined) Object.assign(c, { input });
  if (addClips !== undefined) {
    if (!Array.isArray(addClips)) throw Error("Expected clips.");
    for (const [i, clip] of addClips.entries()) {
      fields(clip, clipFields);
      c.clips.push(
        Object.assign(
          {
            id: id + "-" + i,
            start: 0,
            duration: 0,
            name: c.name + " " + (c.clips.length + 1),
            velocity: 94,
            notes: [],
          },
          clip,
        ),
      );
    }
  }
}
export function patch(original: Session, base: string, raw: unknown) {
  const request = structuredClone(raw);
  fields(request, [
    "id",
    "base",
    "changes",
    "clips",
    "channels",
    "addChannels",
  ]);
  if (typeof request.id !== "string" || !request.id || request.id.length > 128)
    throw Error("Supply a unique edit ID.");
  if (request.base !== base)
    throw Error("Stale revision. Read the current project and try again.");
  const s = structuredClone(original);
  if (request.changes !== undefined) {
    fields(request.changes, ["title", "tempo", "frets", "stretch", "maxSpan"]);
    Object.assign(s, request.changes);
  }
  if (request.clips !== undefined) {
    fields(request.clips);
    for (const [id, v] of Object.entries(request.clips)) {
      fields(v, clipFields);
      const { clip } = requireClip(s, id);
      if ("notes" in v && clip.notes.some((n) => n.locked))
        throw Error("Unlock notes before replacing them.");
      Object.assign(clip, v);
    }
  }
  if (request.channels !== undefined) {
    fields(request.channels);
    for (const [id, v] of Object.entries(request.channels)) {
      const ch = s.channels.find((t) => t.id === id);
      if (!ch) throw Error("Unknown channel " + id);
      update(ch, v, request.id + "-clip" + s.channels.indexOf(ch));
    }
  }
  if (request.addChannels !== undefined) {
    if (!Array.isArray(request.addChannels)) throw Error("Expected channels.");
    for (const [i, ch] of request.addChannels.entries()) {
      const c = channel(s.channels.length);
      c.id = request.id + "-ch" + i;
      update(c, ch, c.id);
      s.channels.push(c);
    }
  }
  if (JSON.stringify(s) === JSON.stringify(original))
    throw Error("No changes in proposal.");
  return validate(s);
}
