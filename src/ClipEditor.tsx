import { useMemo, lazy, Suspense } from "react";
import { Fretboard } from "./Fretboard";
import {
  active,
  timedNotes,
  assign,
  attacks,
  ringing,
  fretEdit,
  onset,
  summary,
  type Note,
  type Project,
} from "./music";
import { NoteList } from "./NoteList";
import { Tablature } from "./Views";
import type { View } from "./session";
import { useSelection } from "./selection";
import { editClip } from "./store";
import { previewNotes } from "./audio";
import { Roll, type Piano } from "./Roll";
const Sheet = lazy(() => import("./Sheet"));
export const selectedTab = (p: Project) =>
  summary({
    ...p,
    schemaVersion: 1,
    selectedTrack: undefined,
    tracks: ["Guitar"],
  })
    .split("\n")
    .slice(-6)
    .join("\n");

export function ClipEditor({
  monitor,
  widgetId,
  toolbar,
  p,
  index,
  view,
  cursor,
  locate,
  choose,
  tick,
  liveNotes,
  following,
  run,
  tuning,
  show,
  message,
  axis,
  windowTicks,
}: {
  monitor: boolean;
  toolbar: HTMLDivElement | null;
  widgetId: string;
  p: Project;
  index: number;
  view: View;
  cursor?: { id: string; t: number };
  locate: (id: string, t: number) => void;
  choose: (id: string) => void;
  tick: number | null;
  liveNotes?: Note[];
  following: boolean;
  run: (fn: () => void) => void;
  tuning: string;
  show: (v: string) => void;
  message: (v: string) => void;
  axis: Piano;
  windowTicks?: [number, number];
}) {
  const selection = useSelection(p, run, locate);
  const showNeck = view === "Fretboard",
    cards = active(p),
    c = cards.find((v) => v.id === cursor?.id) ?? cards[0],
    i = p.events.indexOf(c),
    m = index;
  const timings = useMemo(
    () =>
      view === "Piano roll" || view === "Note list" ? timedNotes(p, c) : [],
    [p, c, view],
  );
  const playingNotes = new Set(
    tick === null
      ? []
      : timings
          .filter((n) => n.start <= tick && tick < n.start + n.length)
          .map((n) => n.note),
  );
  const times = useMemo(() => attacks(c), [c]),
    manualPosition =
      cursor?.id === c.id && cursor.t >= 0 && cursor.t < c.duration
        ? cursor.t
        : (times[0] ?? 0),
    position =
      tick === null ? manualPosition : (times.findLast((t) => t <= tick) ?? 0),
    currentNotes = liveNotes ?? c.notes.filter((n) => ringing(n, position));
  const edit = (fn: (q: Project) => void) => editClip(p, fn);
  function fret(
    s: number,
    f: number | null,
    index = i,
    offset?: number,
    step?: number,
  ) {
    const t =
      offset ??
      (f === null
        ? (c.notes.find((n) => n.string === s && ringing(n, position))
            ?.offset ?? position)
        : position);
    run(() => {
      const next = edit((q) =>
        fretEdit(
          q,
          q.events[index],
          s,
          f,
          t,
          step ?? (showNeck ? p.ppq : undefined),
        ),
      ).events[index];
      if (f !== null)
        previewNotes(
          next,
          next.notes.findIndex((n) => n.string === s && onset(n) === t),
        );
    });
  }

  const remaining = c.notes.filter((n) => n.string === undefined);
  const assignStrings = () =>
    run(() => {
      const next = edit((q) => {
        const v = q.events[0];
        for (const n of [...v.notes].sort((a, b) => onset(a) - onset(b)))
          if (n.string === undefined && !n.locked) assign(q, v, n, n.pitch);
      });
      const count = next.events[0].notes.filter(
        (n) => n.string === undefined,
      ).length;
      message(
        count
          ? count +
              " notes could not be assigned. Their MIDI pitches are preserved."
          : "Guitar strings assigned.",
      );
    });
  const copyTab = () =>
    navigator.clipboard
      .writeText(selectedTab(p))
      .then(() => message("Tab copied"))
      .catch(() => show("Export"));

  if (view === "Note list")
    return (
      <NoteList
        p={p}
        clip={c}
        at={tick ?? position}
        playingNotes={following ? playingNotes : undefined}
        run={run}
        locate={locate}
      />
    );
  return (
    <div
      id={"workspace-" + widgetId}
      role="group"
      aria-label={view}
      className="single"
    >
      {!monitor && view === "Tablature" && remaining.length > 0 && (
        <div className="assign-strings">
          {remaining.length + " notes without strings"}
          <button onClick={assignStrings}>Assign strings</button>
        </div>
      )}
      <div className={"middle color" + (m % 6)}>
        {view === "Tablature" ? (
          <Tablature
            windowTicks={windowTicks}
            toolbar={toolbar}
            axis={axis}
            selection={selection}
            p={p}
            current={c}
            choose={choose}
            locate={locate}
            fret={fret}
            copy={copyTab}
            tick={tick}
          />
        ) : view === "Sheet music" ? (
          <Suspense fallback={<p>Loading sheet music…</p>}>
            <Sheet
              windowTicks={windowTicks}
              toolbar={toolbar}
              selection={selection}
              run={run}
              p={p}
              current={c}
              choose={choose}
              tick={tick}
            />
          </Suspense>
        ) : !showNeck ? null : (
          <Fretboard
            {...{
              p,
              c,
              position,
              selection,
              toolbar,
              monitor,
              fret,
              copyTab,
              tuning,
              show,
              assignStrings,
              times,
              locate,
            }}
            notes={currentNotes}
            unassigned={remaining.length}
            following={!!liveNotes}
            live={tick !== null}
          />
        )}
      </div>
      {view === "Piano roll" && (
        <>
          <Roll
            playingNotes={playingNotes}
            color={index % 6}
            selection={selection}
            axis={axis}
            locate={locate}
            toolbar={toolbar}
            p={p}
            current={c}
            choose={choose}
            run={run}
          />
        </>
      )}
    </div>
  );
}
