import { useSyncExternalStore } from "react";
import {
  switchTrack,
  read,
  check,
  emptyProject,
  type Project,
} from "./music.ts";
const hot = import.meta.hot;
const cache = hot ? "midial-live-draft" : "midial-local";
let p = emptyProject(),
  base = "",
  pending = "",
  dirty = false,
  ready = !hot,
  issue = "",
  remote: Project | undefined;
try {
  const saved = localStorage.getItem(cache);
  if (saved) {
    const d = JSON.parse(saved);
    p = read(d.body);
    base = d.base;
    dirty = !!hot;
  }
} catch {
  issue = "Could not restore local draft";
}
const past: Project[] = [],
  future: Project[] = [];
const listeners = new Set<() => void>();
function snapshot() {
  return {
    p,
    revision: base,
    issue,
    remote,
    ready,
    undo: past.length > 0,
    redo: future.length > 0,
    status: !hot
      ? "Local only"
      : issue
        ? "Sync paused"
        : remote
          ? "Conflict"
          : !ready
            ? "Connecting"
            : dirty
              ? "Saving…"
              : "Live files",
  };
}
let state = snapshot();
function emit() {
  state = snapshot();
  listeners.forEach((f) => f());
}
export function useScore() {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => {
        listeners.delete(f);
      };
    },
    () => state,
  );
}
function remember() {
  try {
    if (!dirty && hot) localStorage.removeItem(cache);
    else
      localStorage.setItem(
        cache,
        JSON.stringify({
          body: JSON.stringify(p),
          base: remote ? "conflict" : base,
        }),
      );
  } catch {
    issue = "Browser storage unavailable";
  }
}
function flush() {
  if (hot && ready && dirty && !pending && !remote && !issue) {
    pending = crypto.randomUUID();
    sent = p;
    hot.send("score:write", { base, id: pending, body: JSON.stringify(p) });
  }
  emit();
}
let sent: Project | undefined;
function push() {
  past.push(p);
  if (past.length > 80) past.shift();
  future.length = 0;
}
function changed(next: Project) {
  p = next;
  dirty = true;
  remember();
  flush();
}
export function edit(fn: (q: Project) => void, recordHistory = true) {
  const q = structuredClone(p);
  fn(q);
  check(q);
  if (JSON.stringify(q) === JSON.stringify(p)) return p;
  if (recordHistory) push();
  changed(q);
  return q;
}
export function selectTrack(index: number) {
  if (index === (p.selectedTrack ?? 0)) return p;
  const next = trackProject(p, index);
  changed(next);
  return next;
}
export function trackProject(project: Project, index: number) {
  if ((project.selectedTrack ?? 0) === index) return project;
  const next = { ...project, tracks: structuredCloneMetadata(project) };
  switchTrack(next, index);
  return next;
}
function structuredCloneMetadata(project: Project): Project["tracks"] {
  return project.tracks.map((t) =>
    typeof t === "string" ? t : { ...t },
  ) as Project["tracks"];
}
export function editTrack(index: number, fn: (q: Project) => void) {
  return trackProject(
    edit((q) => {
      const old = q.selectedTrack ?? 0;
      switchTrack(q, index);
      fn(q);
      switchTrack(q, old);
    }),
    index,
  );
}
export function historyStep(redo = false) {
  const next = (redo ? future : past).pop();
  if (next) {
    (redo ? past : future).push(p);
    changed(next);
  }
}
export function resolveConflict(disk: boolean) {
  if (remote && disk) {
    push();
    p = remote;
    dirty = false;
  }
  remote = undefined;
  remember();
  flush();
}
export function retry() {
  issue = "";
  pending = "";
  if (hot) hot.send("score:read");
  else remember();
  emit();
}
if (hot) {
  hot.on("score:state", (msg) => {
    if (msg.error) {
      issue = msg.error;
      emit();
      return;
    }
    if (msg.rejected) pending = "";
    issue = "";
    if (msg.version !== base) {
      if (dirty && JSON.stringify(msg.project) !== JSON.stringify(p))
        remote = msg.project;
      else {
        if (ready && JSON.stringify(msg.project) !== JSON.stringify(p)) push();
        p = msg.project;
        dirty = false;
        remote = undefined;
      }
      base = msg.version;
    }
    ready = true;
    if (!remote) remember();
    flush();
  });
  hot.on("score:saved", (msg) => {
    if (msg.id !== pending) return;
    base = msg.version;
    pending = "";
    dirty = p !== sent;
    remember();
    flush();
  });
  hot.on("score:failed", (msg) => {
    pending = "";
    issue = msg.error;
    emit();
  });
  hot.on("vite:ws:disconnect", () => {
    ready = false;
    issue = "Disconnected. Draft kept in browser.";
    emit();
  });
  hot.send("score:read");
}
