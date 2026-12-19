import { useState } from "react";
import { active, name, onset, type Project } from "./music";
import { editClip } from "./store";

export function Velocity({
  p,
  total,
  run,
  choose,
}: {
  p: Project;
  total: number;
  run: (fn: () => void) => void;
  choose?: (id: string, t: number) => void;
}) {
  const [drag, setDrag] = useState<{
    index: number;
    j: number;
    value: number;
  }>();
  function commit(index: number, j: number, value: number) {
    run(() =>
      editClip(p, (q) => {
        const n = q.events[index].notes[j];
        if (n.locked) throw Error("Unlock this note first");
        n.velocity = Math.min(127, Math.max(1, value));
      }),
    );
  }
  return (
    <div className="velocity">
      {drag && <output>{drag.value}</output>}
      <div>
        <div className="velocity-grid">
          {active(p).map((c) => {
            const index = p.events.indexOf(c);
            return c.notes.map((n, j) => {
              const on = drag?.index === index && drag.j === j,
                v = on ? drag.value : (n.velocity ?? c.velocity);
              return (
                <button
                  key={index + "-" + j}
                  className={on ? "editing" : ""}
                  role="slider"
                  aria-label={"Velocity " + c.id + " " + name(n.pitch)}
                  aria-valuemin={1}
                  aria-valuemax={127}
                  aria-valuenow={v}
                  title={name(n.pitch) + " · " + v}
                  style={{
                    left: ((c.start + onset(n)) / total) * 100 + "%",
                    height: (v / 127) * 100 + "%",
                  }}
                  onKeyDown={(e) => {
                    if (/Arrow(Down|Up)/.test(e.key)) {
                      e.preventDefault();
                      commit(index, j, v + (e.key === "ArrowDown" ? -1 : 1));
                    }
                  }}
                  onPointerDown={(e) => {
                    const el = e.currentTarget,
                      rect = el.parentElement!.getBoundingClientRect();
                    choose?.(c.id, onset(n));
                    el.setPointerCapture(e.pointerId);
                    let value = v;
                    setDrag({ index, j, value });
                    el.onpointermove = (ev) => {
                      value = Math.max(
                        1,
                        Math.min(
                          127,
                          Math.round(
                            (127 * (rect.bottom - ev.clientY)) / rect.height,
                          ),
                        ),
                      );
                      setDrag({ index, j, value });
                    };
                    el.onpointercancel = () => (value = v);
                    el.onlostpointercapture = () => {
                      el.onpointermove = el.onlostpointercapture = null;
                      setDrag(undefined);
                      if (value !== v) commit(index, j, value);
                    };
                  }}
                />
              );
            });
          })}
        </div>
      </div>
    </div>
  );
}
