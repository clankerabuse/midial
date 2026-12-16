import { check, type Project } from "./music.ts";

function fields(
  obj: unknown,
  allowed?: string[],
): asserts obj is Record<string, unknown> {
  if (
    !obj ||
    typeof obj !== "object" ||
    Array.isArray(obj) ||
    !Object.keys(obj).length
  )
    throw Error("Expected nonempty object");
  if (allowed)
    for (const k of Object.keys(obj))
      if (!allowed.includes(k)) throw Error("Unsupported field: " + k);
}
// This intentionally only merges one level. Notes are always replaced together.
export function patch(p: Project, base: string, request: unknown) {
  fields(request, ["id", "base", "changes", "events"]);
  if (typeof request.id !== "string" || !request.id || request.id.length > 128)
    throw Error("Supply a short unique edit id");
  if (request.base !== base)
    throw Error(
      "Stale revision. Read the latest score and retry with a new id.",
    );
  if (!request.changes && !request.events)
    throw Error("Supply changes or events");
  const q = structuredClone(p);
  if (request.changes !== undefined) {
    fields(request.changes, ["title", "tempo", "maxSpan", "stretch", "frets"]);
    Object.assign(q, request.changes);
  }
  if (request.events !== undefined) {
    fields(request.events);
    for (const [id, changes] of Object.entries(request.events)) {
      const c = q.events.find((v) => v.id === id);
      if (!c) throw Error("Unknown event " + id);
      fields(changes, [
        "duration",
        "velocity",
        "label",
        "strum",
        "mode",
        "notes",
      ]);
      if ("notes" in changes && c.notes.some((n) => n.locked))
        throw Error("Unlock notes in " + id + " before replacing its notes");
      Object.assign(c, changes);
    }
  }
  return check(q);
}
