import { useEffect, useRef } from "react";
import { Lock, Unlock, Trash2, Play } from "lucide-react";
import {
  name,
  onset,
  duration,
  type Chord,
  type Note,
  type Project,
} from "./music";
import { entries, translate } from "./movement";
import { editClip } from "./store";
import { previewNotes } from "./audio";
import { Field } from "./Shell";

export function NoteList({
  p,
  clip,
  at,
  playingNotes,
  locate,
  run,
}: {
  p: Project;
  clip: Chord;
  at: number;
  playingNotes?: Set<Note>;
  locate: (id: string, t: number) => void;
  run: (fn: () => void) => void;
}) {
  const body = useRef<HTMLTableSectionElement>(null);
  const index = p.events.indexOf(clip),
    length = duration(p, index);
  const rows = clip.notes
    .map((n, j) => ({ n, j }))
    .sort((a, b) => onset(a.n) - onset(b.n) || b.n.pitch - a.n.pitch);
  useEffect(() => {
    const row = body.current?.querySelector<HTMLTableRowElement>(".active");
    const scroll = body.current?.closest<HTMLElement>(".tile-content");
    if (
      row &&
      scroll &&
      (row.offsetTop < scroll.scrollTop + 27 ||
        row.offsetTop + row.offsetHeight >
          scroll.scrollTop + scroll.clientHeight)
    )
      scroll.scrollTop = Math.max(0, row.offsetTop - 27);
  }, [at, clip.id]);
  if (!rows.length)
    return (
      <p className="note-empty">
        Draw a note in the piano roll to edit its values here.
      </p>
    );
  return (
    <table className="event-list">
      <thead>
        <tr>
          {[
            "Note",
            "MIDI",
            "Start (ticks)",
            "Length (ticks)",
            "Velocity",
            "String / fret",
            "",
          ].map((label) => (
            <th key={label}>{label}</th>
          ))}
        </tr>
      </thead>
      <tbody ref={body}>
        {rows.map(({ n, j }) => {
          const update = (fn: (q: Project, c: Chord) => void) =>
            run(() => editClip(p, (q) => fn(q, q.events[index])));
          function field(
            label: string,
            value: number,
            fn: (q: Project, c: Chord, value: number) => void,
          ) {
            return (
              <td data-field={label}>
                {n.locked ? (
                  value
                ) : (
                  <Field
                    label={label + " for note " + (j + 1)}
                    value={value}
                    save={(v) =>
                      update((q, c) => {
                        if (!v || !Number.isInteger(+v))
                          throw Error("Enter a whole number");
                        fn(q, c, +v);
                      })
                    }
                  />
                )}
              </td>
            );
          }
          return (
            <tr
              key={clip.id + j}
              className={
                (playingNotes ? playingNotes.has(n) : onset(n) === at)
                  ? "active"
                  : ""
              }
              onFocus={() => locate(clip.id, onset(n))}
            >
              <td>
                <button
                  title={"Hear " + name(n.pitch)}
                  onClick={() => {
                    locate(clip.id, onset(n));
                    previewNotes(clip, j);
                  }}
                >
                  <Play />
                  {name(n.pitch)}
                </button>
              </td>
              {field("Pitch", n.pitch, (q, c, v) => {
                if (v < 0 || v > 127) throw Error("MIDI pitch must be 0–127");
                translate(q, entries(q, [c.notes[j]]), 0, v - n.pitch);
              })}
              {field("Start", onset(n), (_, c, v) => {
                c.notes[j].offset = v;
              })}
              {field("Length", n.length ?? length - onset(n), (_, c, v) => {
                c.notes[j].length = v;
              })}
              {field("Velocity", n.velocity ?? clip.velocity, (_, c, v) => {
                c.notes[j].velocity = v;
              })}
              <td>
                {n.string === undefined
                  ? "Unassigned"
                  : 6 - n.string + " / " + n.fret}
              </td>
              <td>
                <div>
                  <button
                    aria-label={
                      (n.locked ? "Unlock" : "Lock") + " note " + (j + 1)
                    }
                    onClick={() =>
                      update((_, c) => (c.notes[j].locked = !n.locked))
                    }
                  >
                    {n.locked ? <Lock /> : <Unlock />}
                  </button>
                  <button
                    disabled={n.locked}
                    aria-label={"Remove note " + (j + 1)}
                    onClick={() => update((_, c) => c.notes.splice(j, 1))}
                  >
                    <Trash2 />
                  </button>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
