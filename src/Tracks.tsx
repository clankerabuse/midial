import {
  blank,
  bar,
  active,
  parts,
  switchTrack,
  enableTracks,
  type Project,
  type Track,
} from "./music";
import { edit } from "./store";
import { instruments, currentSound } from "./audio";
import { Copy, Plus, Trash2 } from "lucide-react";

export function Tracks({
  p,
  focus,
  onDelete,
  soundControl,
  run,
}: {
  p: Project;
  focus: (i: number) => void;
  onDelete: (index: number) => void;
  soundControl: React.ReactNode;
  run: (f: () => void) => void;
}) {
  const list = parts(p),
    selected = p.selectedTrack ?? 0;
  const change = (fn: (tracks: Track[], q: Project) => void) =>
    run(() => edit((q) => fn(enableTracks(q, currentSound()), q)));
  function add(copy: boolean) {
    change((tracks, q) => {
      const count = tracks.length;
      const last = active(q).at(-1)!;
      tracks.push({
        name: copy
          ? tracks[selected].name.slice(0, 75) + " copy"
          : "Track " + (count + 1),
        sound: copy ? tracks[selected].sound : "Electric piano",
        events: copy
          ? structuredClone(q.events)
          : [blank(undefined, Math.max(bar(p), last.start + last.duration))],
      });
      switchTrack(q, count);
    });
  }
  return (
    <div className="track-list">
      <div className="track-tools">
        <strong>Tracks</strong>
        <span className="spacer" />
        <button disabled={list.length >= 15} onClick={() => add(false)}>
          <Plus />
          Add track
        </button>
      </div>
      {list.map((t, i) => (
        <div
          className={
            "track color" + (i % 4) + (i === selected ? " selected" : "")
          }
          key={i}
        >
          <button
            aria-label={"Edit track " + (i + 1)}
            aria-pressed={selected === i}
            onClick={() => focus(i)}
          >
            {i + 1}
            {i !== selected && " · " + t.name}
          </button>
          {selected === i && (
            <input
              key={t.name}
              aria-label={"Track " + (i + 1) + " name"}
              defaultValue={t.name}
              maxLength={80}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (name && name !== t.name) change((a) => (a[i].name = name));
                else e.target.value = t.name;
              }}
            />
          )}
          {selected === i ? (
            soundControl
          ) : (
            <select
              aria-label={"Track " + (i + 1) + " sound"}
              value={t.sound ?? currentSound()}
              onChange={(e) => change((a) => (a[i].sound = e.target.value))}
            >
              {instruments.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          )}
          <button
            title="Mute"
            aria-label={"Mute track " + (i + 1)}
            aria-pressed={!!t.muted}
            onClick={() => change((a) => (a[i].muted = !t.muted))}
          >
            M
          </button>
          <button
            title="Solo"
            aria-label={"Solo track " + (i + 1)}
            aria-pressed={!!t.solo}
            onClick={() => change((a) => (a[i].solo = !t.solo))}
          >
            S
          </button>
          <button
            aria-label={"Delete track " + (i + 1)}
            disabled={list.length === 1}
            onClick={() =>
              change((a, q) => {
                if (selected === i) switchTrack(q, i ? i - 1 : 1);
                a.splice(i, 1);
                if (q.selectedTrack! > i) q.selectedTrack!--;
                onDelete(i);
              })
            }
          >
            <Trash2 />
          </button>
        </div>
      ))}
      <div className="track-tools">
        <button disabled={list.length >= 15} onClick={() => add(true)}>
          <Copy />
          Duplicate track
        </button>
      </div>
    </div>
  );
}
