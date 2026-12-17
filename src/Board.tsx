import { useState, useRef, type ReactNode } from "react";
import {
  GripVertical,
  RotateCcw,
  MoveDiagonal2,
  ChevronDown,
  ChevronRight,
} from "lucide-react";

type Box = {
  collapsed?: boolean;
  label?: string;
  width?: number;
  height?: number;
};
type Positions = { order: string[]; boxes: Record<string, Box> };
function load(storage: string): Positions {
  try {
    const saved = JSON.parse(localStorage.getItem(storage) || "null");
    if (Array.isArray(saved?.order) && saved.boxes) return saved;
  } catch {}
  return { order: [], boxes: {} };
}
type LaneHeader = {
  title: string;
  selected: boolean;
  index: number;
  controls: ReactNode;
  focus: () => void;
};
export function Board({
  items,
  headers,
}: {
  items: Record<string, ReactNode>;
  headers?: Record<string, LaneHeader>;
}) {
  const storage = headers ? "midial-tracks-v1" : "midial-board-v1";
  const [positions, set] = useState(() => load(storage));
  const [target, highlight] = useState("");
  const drag = useRef("");
  const names = Object.keys(items);
  const order = [
    ...new Set([...positions.order.filter((n) => names.includes(n)), ...names]),
  ];
  const visible = order.filter((n) => items[n]);
  function save(next: Positions) {
    set(next);
    localStorage.setItem(storage, JSON.stringify(next));
  }
  function move(from: string, to: string) {
    if (!visible.includes(from) || !visible.includes(to) || from === to) return;
    const next = order.filter((n) => n !== from);
    next.splice(order.indexOf(to), 0, from);
    save({ ...positions, order: next });
  }
  return (
    <div className="board">
      {visible.map((name, i) => {
        const box = positions.boxes[name] || {};
        const header = headers?.[name];
        const label = header?.title ?? name;
        function patch(values: Box) {
          save({
            order,
            boxes: { ...positions.boxes, [name]: { ...box, ...values } },
          });
        }
        return (
          <div
            className={
              "tile" +
              (header
                ? " lane color" +
                  (header.index % 4) +
                  (header.selected ? " active" : "")
                : "") +
              (target === name ? " drop-target" : "") +
              (box.collapsed ? " minimized" : "")
            }
            role="region"
            aria-label={label}
            onPointerDownCapture={header?.focus}
            onFocusCapture={header?.focus}
            key={name}
            data-widget={name}
            style={{
              width: box.width
                ? "calc(" + box.width + "% - 6px)"
                : "var(--panel-width,100%)",
              height: box.collapsed ? undefined : box.height,
            }}
            onDragOver={(e) => {
              if (drag.current) {
                e.preventDefault();
                highlight(name);
              }
            }}
            onDrop={(e) => {
              if (drag.current) {
                e.preventDefault();
                move(drag.current, name);
                highlight("");
              }
            }}
          >
            <div className="tile-bar">
              <button
                draggable
                aria-label={"Move " + name}
                title="Drag to reorder or use arrow keys"
                onDragStart={(e) => {
                  drag.current = name;
                  e.dataTransfer.setData("text/plain", name);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => {
                  drag.current = "";
                  highlight("");
                }}
                onKeyDown={(e) => {
                  if (e.key.startsWith("Arrow")) {
                    e.preventDefault();
                    move(name, visible[i + (/Up|Left/.test(e.key) ? -1 : 1)]);
                  }
                }}
              >
                <GripVertical />
              </button>
              <button
                aria-label={
                  (box.collapsed ? "Expand " : "Collapse ") + label + " panel"
                }
                aria-expanded={!box.collapsed}
                onClick={() => patch({ collapsed: !box.collapsed })}
              >
                {box.collapsed ? <ChevronRight /> : <ChevronDown />}
              </button>
              {header ? (
                <>
                  <strong title={header.title}>{header.title}</strong>
                  <div
                    className="lane-controls"
                    onClick={() => {
                      if (box.collapsed) patch({ collapsed: false });
                    }}
                  >
                    {header.controls}
                  </div>
                </>
              ) : (
                <input
                  aria-label={"Rename " + name + " widget"}
                  maxLength={40}
                  value={box.label ?? name}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => patch({ label: e.target.value })}
                  onBlur={(e) =>
                    patch({ label: e.target.value.trim() || name })
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                />
              )}
              <div className="spacer" />
              {box.width || box.height || (box.label && box.label !== name) ? (
                <button
                  title={"Reset " + name}
                  onClick={() =>
                    patch({
                      width: undefined,
                      height: undefined,
                      label: undefined,
                    })
                  }
                >
                  <RotateCcw />
                </button>
              ) : null}
            </div>
            {!box.collapsed && (
              <>
                <div className="tile-content">{items[name]}</div>
                <button
                  className="size-handle"
                  aria-label={"Resize " + name}
                  title="Drag to resize or use arrow keys"
                  onKeyDown={(e) => {
                    if (!e.key.startsWith("Arrow")) return;
                    e.preventDefault();
                    const h = e.currentTarget.parentElement!.offsetHeight;
                    if (/Up|Down/.test(e.key))
                      patch({
                        height: Math.max(
                          96,
                          h + (e.key === "ArrowUp" ? -40 : 40),
                        ),
                      });
                    else
                      patch({
                        width: Math.min(
                          100,
                          Math.max(
                            25,
                            (box.width ?? 100) +
                              (e.key === "ArrowLeft" ? -5 : 5),
                          ),
                        ),
                      });
                  }}
                  onPointerDown={(e) => {
                    const handle = e.currentTarget,
                      tile = handle.parentElement!,
                      rect = tile.getBoundingClientRect(),
                      full = tile.parentElement!.clientWidth;
                    handle.setPointerCapture(e.pointerId);
                    const x = e.clientX,
                      y = e.clientY;
                    let size: Box = {};
                    handle.onpointermove = (ev) => {
                      const width = Math.min(
                        100,
                        Math.max(
                          25,
                          Math.round(
                            ((rect.width + ev.clientX - x + 6) / full) * 100,
                          ),
                        ),
                      );
                      const height = Math.max(
                        96,
                        Math.round(rect.height + ev.clientY - y),
                      );
                      size = { width, height };
                      tile.style.width = "calc(" + width + "% - 6px)";
                      tile.style.height = height + "px";
                    };
                    handle.onlostpointercapture = () => {
                      handle.onpointermove = null;
                      handle.onlostpointercapture = null;
                      patch(size);
                    };
                  }}
                >
                  <MoveDiagonal2 />
                </button>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
