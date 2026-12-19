import {
  ChannelEditor,
  FoldButton,
  Resizer,
  loadRows,
  type RowActions,
  type RowLayout,
} from "./ChannelEditor";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  memo,
  type PointerEvent as PE,
} from "react";
import {
  Piano,
  Drum,
  Bell,
  Guitar,
  AudioWaveform,
  Layers,
  Ellipsis,
  Plus,
  Copy,
  Scissors,
  Trash2,
  Magnet,
  Minus,
  Maximize2,
  Volume2,
  Cable,
  ListMusic,
  Music,
  Table2,
  ChevronDown,
  FilePlus2,
  Upload,
  SquareDashedMousePointer,
} from "lucide-react";
import { bar, onset } from "./music";
import {
  channel,
  createClip,
  duplicate,
  endOf,
  maxBars,
  maxChannels,
  place,
  removeChannel,
  requireClip,
  resize,
  songEnd,
  split,
  views,
  visibleViews,
  type Channel,
  type Clip,
  type Session,
  type View,
} from "./session";
import { edit } from "./store";
import { instruments } from "./audio";
import { Field } from "./Shell";
import { Menu } from "./Menu";

type Props = RowActions & {
  p: Session;
  selected: number;
  clip?: Clip;
  tick: number;
  playing: boolean;
  choose: (ch: string, id?: string, browse?: boolean) => void;
  seek: (t: number) => void;
  run: (fn: () => void) => void;
  mix: (fn: (s: Session) => void) => void;
  show: (v: string) => void;
};
export function Instrument({ sound }: { sound: string }) {
  const Icon =
    sound === "Studio kit"
      ? Drum
      : sound === "Glass bells"
        ? Bell
        : sound === "Electric piano"
          ? Piano
          : /guitar|pluck/i.test(sound)
            ? Guitar
            : sound.includes("pad")
              ? Layers
              : AudioWaveform;
  return <Icon />;
}
export const viewIcons = [Piano, Guitar, ListMusic, Music, Table2];
export function ViewPicker({
  channel: ch,
  onChange,
}: {
  channel: Channel;
  onChange: (view: View) => void;
}) {
  const Icon = viewIcons[views.indexOf(ch.view)];
  return (
    <label className="choose-view">
      <Icon />
      <select
        aria-label={"View for " + ch.name}
        value={ch.view}
        onChange={(e) => onChange(e.target.value as View)}
      >
        {visibleViews.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
      <ChevronDown />
    </label>
  );
}
const Thumbnail = memo(function Thumbnail({ clip: c }: { clip: Clip }) {
  if (!c.notes.length) return null;
  const pitches = c.notes.map((n) => n.pitch);
  const min = Math.min(...pitches),
    range = Math.max(6, Math.max(...pitches) - min);
  const base = min - (range - (Math.max(...pitches) - min)) / 2;
  const path = c.notes
    .map(
      (n) =>
        "M" +
        (onset(n) / c.duration) * 1000 +
        " " +
        (35 - (32 * (n.pitch - base)) / range) +
        "h" +
        Math.max(
          2,
          ((n.length ?? c.duration - onset(n)) / c.duration) * 1000 - 3,
        ),
    )
    .join("");
  return (
    <svg viewBox="0 0 1000 38" preserveAspectRatio="none" aria-hidden>
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
});
type Drag = {
  action: "draw" | "move" | "left" | "right";
  id?: string;
  index: number;
  start: number;
  end: number;
  initial: number;
  x: number;
  y: number;
  copy: boolean;
  changed: boolean;
};
export function Timeline({
  p,
  selected,
  clip,
  tick,
  playing,
  choose,
  seek,
  run,
  mix,
  show,
  ...rowActions
}: Props) {
  const box = useRef<HTMLDivElement>(null),
    head = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState(loadRows);
  const [viewport, setViewport] = useState(1100);
  const [availableHeight, measureHeight] = useState(760);
  function initialHeight(ch: Channel) {
    const size = ch.view === "Fretboard" ? 340 : 292;
    if (p.channels.length === 1)
      return Math.min(550, Math.max(size, availableHeight - 92));
    const room = Math.floor((availableHeight - 31) / 2);
    return Math.max(ch.view === "Fretboard" ? 270 : 220, Math.min(size, room));
  }
  const globalWidth = Math.min(
    Math.max(150, viewport - 140),
    rows._header?.sidebar ?? 296,
  );
  function configure(id: string, values: RowLayout) {
    setRows((old) => ({ ...old, [id]: { ...old[id], ...values } }));
  }
  useEffect(() => {
    try {
      localStorage.setItem("midial-channel-rows", JSON.stringify(rows));
    } catch {
      /* Keep sizes for this session. */
    }
  }, [rows]);
  function reveal(id: string) {
    if (rows[id]?.closed) configure(id, { closed: false });
  }
  const [visible, setVisible] = useState<number>(),
    [pixels, setPixels] = useState(1000),
    [left, setLeft] = useState(0),
    [snap, setSnap] = useState(1);
  const [drag, setDrag] = useState<Drag>();
  const [bars, extend] = useState(32);
  const [draw, setDraw] = useState(false);
  const ch = p.channels[selected],
    unit = bar(p),
    step = Math.max(1, Math.round(unit / snap));
  // Stay below the browser's layout width limit at the far end of an 8192-bar song.
  const minSpan = Math.max(0.25, pixels / 4095);
  const span = Math.max(
    minSpan,
    visible ?? Math.min(8, Math.max(2, Math.floor(pixels / 70))),
  );
  const scale = pixels / span,
    px = (ticks: number) => (scale * ticks) / unit;
  const first = Math.max(0, Math.floor(left / scale) - 1);
  const labelEvery = Math.max(1, 2 ** Math.ceil(Math.log2(32 / scale)));
  const count = Math.min(
    maxBars,
    Math.ceil(Math.max(bars, Math.ceil(songEnd(p) / unit) + span)),
  );
  useLayoutEffect(() => {
    const el = box.current!;
    const update = () => {
      setViewport(el.clientWidth);
      measureHeight(el.clientHeight);
      setPixels(Math.max(120, el.clientWidth - head.current!.offsetWidth));
    };
    const ro = new ResizeObserver(update);
    ro.observe(el);
    ro.observe(head.current!);
    update();
    return () => ro.disconnect();
  }, []);
  function go(t: number) {
    const at = Math.min(maxBars - Math.min(span, 1), Math.max(0, t / unit));
    extend((b) => Math.max(b, Math.ceil(at + span * 2)));
    requestAnimationFrame(() => {
      if (box.current) box.current.scrollLeft = at * scale;
    });
  }
  useEffect(() => {
    if (
      (playing || rowActions.following) &&
      (px(tick) >= left + pixels || px(tick) < left - 1)
    )
      go(
        Math.floor(tick / (unit * Math.min(1, span))) *
          unit *
          Math.min(1, span),
      );
  }, [playing, tick]);
  function update(fn: (s: Session) => Clip, index = selected) {
    run(() => {
      let next!: Clip;
      const result = edit((s) => {
        next = fn(s);
      });
      reveal(result.channels[index].id);
      choose(result.channels[index].id, next.id);
      if (px(next.start) < left || px(next.start) >= left + pixels)
        go(next.start);
    });
  }
  function add(index: number, start: number, duration = unit) {
    const next = p.channels[index].clips.find((c) => c.start > start);
    update(
      (s) =>
        createClip(
          s.channels[index],
          start,
          Math.min(duration, (next?.start ?? maxBars * unit) - start),
        ),
      index,
    );
  }
  function available() {
    let t = Math.floor(tick / step) * step;
    for (const c of ch.clips)
      if (c.start < t + unit && endOf(c) > t) t = endOf(c);
    return t;
  }
  function addChannel(copy = false) {
    run(() => {
      const result = edit((s) => {
        const c = channel(s.channels.length);
        if (copy) {
          const src = structuredClone(ch);
          Object.assign(c, src, {
            id: c.id,
            name: src.name.slice(0, 75) + " copy",
            solo: false,
          });
          c.clips.forEach((v) => (v.id = crypto.randomUUID()));
        }
        s.channels.push(c);
      });
      const added = result.channels.at(-1)!;
      choose(added.id, added.clips[0]?.id);
      requestAnimationFrame(
        () => (box.current!.scrollTop = box.current!.scrollHeight),
      );
    });
  }
  function remove() {
    if (!clip) return;
    run(() => {
      edit((s) => {
        const lane = s.channels[selected];
        lane.clips = lane.clips.filter((c) => c.id !== clip.id);
      });
      choose(ch.id);
    });
  }
  function cut() {
    if (clip)
      update((s) =>
        split(
          s,
          clip.id,
          tick > clip.start && tick < endOf(clip)
            ? Math.round(tick)
            : clip.start + Math.floor(clip.duration / 2),
        ),
      );
  }
  function copy() {
    if (clip) update((s) => duplicate(s, clip.id));
  }
  function down(e: PE<HTMLDivElement>, i: number) {
    if (!e.isPrimary || e.button !== 0) return;
    const el = e.currentTarget,
      target = e.target as HTMLElement;
    // React portals for the note tools live in the fixed header.
    if (!el.contains(target) || target.closest("[data-editor-body]")) return;
    const source = target.closest<HTMLElement>("[data-clip]");
    const c = p.channels[i].clips.find((c) => c.id === source?.dataset.clip);
    const at = Math.max(
      0,
      Math.floor((e.clientX - el.getBoundingClientRect().left) / px(step)) *
        step,
    );
    const action = !c
      ? "draw"
      : target.dataset.edge === "left"
        ? "left"
        : target.dataset.edge === "right"
          ? "right"
          : "move";
    if (c) {
      choose(p.channels[i].id, c.id);
      source?.focus({ preventScroll: true });
    } else {
      choose(p.channels[i].id);
      seek(at);
    }
    (source ?? el).setPointerCapture(e.pointerId);
    setDrag({
      action,
      index: i,
      id: c?.id,
      start: c?.start ?? at,
      end: c ? endOf(c) : at + step,
      initial: at,
      x: e.clientX + box.current!.scrollLeft,
      y: e.clientY,
      copy: e.altKey || e.ctrlKey,
      changed: false,
    });
  }
  function motion(e: PE<HTMLDivElement>) {
    if (!drag || !(e.target as Element).hasPointerCapture(e.pointerId)) return;
    const el = box.current!,
      r = el.getBoundingClientRect();
    if (drag.action === "move") {
      if (e.clientY > r.bottom - 24) el.scrollTop += 18;
      if (e.clientY < r.top + 46) el.scrollTop -= 18;
    }
    if (e.clientX > r.right - 22) el.scrollLeft += 12;
    if (e.clientX < r.left + head.current!.offsetWidth + 16)
      el.scrollLeft -= 12;
    const dx = e.clientX + el.scrollLeft - drag.x;
    if (!drag.changed && Math.hypot(dx, e.clientY - drag.y) < 4) return;
    const delta = Math.round(dx / px(step)) * step;
    const v = { ...drag, changed: true };
    if (v.action === "draw") {
      const t = Math.max(
        0,
        Math.floor(
          (e.clientX - e.currentTarget.getBoundingClientRect().left) / px(step),
        ) * step,
      );
      v.start = Math.min(t, v.initial);
      v.end = Math.max(t, v.initial) + step;
    } else {
      const c = requireClip(p, v.id!).clip;
      if (v.action === "move") {
        const lane = document
          .elementFromPoint(e.clientX, e.clientY)
          ?.closest<HTMLElement>("[data-channel-index]");
        v.index = Number(lane?.dataset.channelIndex ?? v.index);
        v.start = Math.max(0, c.start + delta);
        v.end = v.start + c.duration;
        v.copy = e.altKey || e.ctrlKey || drag.copy;
      } else if (v.action === "left")
        v.start = Math.max(0, Math.min(endOf(c) - step, c.start + delta));
      else v.end = Math.max(c.start + step, endOf(c) + delta);
    }
    setDrag(v);
  }
  function finish() {
    const v = drag;
    setDrag(undefined);
    if (!v) return;
    if (v.action === "draw") {
      if (v.changed || draw)
        add(v.index, v.start, v.changed ? v.end - v.start : unit);
    } else if (v.changed) {
      update((s) => {
        if (v.action === "move")
          return place(s, v.id!, v.index, v.start, v.copy);
        const c = requireClip(s, v.id!).clip;
        resize(c, v.start, v.end);
        return c;
      }, v.index);
    } else reveal(p.channels[v.index].id);
  }
  const previousScale = useRef(scale);
  const anchor = useRef<{ bar: number; x: number } | undefined>(undefined);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (previousScale.current !== scale || anchor.current) {
      // Preserve the bar under the pointer (or transport) on every row.
      const focus = anchor.current ?? {
        bar: el.scrollLeft / previousScale.current,
        x: 0,
      };
      el.scrollLeft = Math.max(0, focus.bar * scale - focus.x);
      setLeft(el.scrollLeft);
      previousScale.current = scale;
      anchor.current = undefined;
    }
  });
  function zoom(
    n: number,
    x = px(tick) >= left && px(tick) < left + pixels ? px(tick) - left : 0,
  ) {
    const next = Math.max(minSpan, Math.min(maxBars, n));
    if (next === span) return;
    anchor.current = { bar: (left + x) / scale, x };
    setVisible(next);
  }
  function focusClip(c: Clip) {
    const size = Math.max(minSpan, c.duration / unit);
    if (size === span) {
      go(c.start);
      return;
    }
    anchor.current = { bar: c.start / unit, x: 0 };
    setVisible(size);
  }
  useEffect(() => {
    const el = box.current!;
    function wheel(e: WheelEvent) {
      if (!(e.ctrlKey || e.metaKey) || !e.deltaY) return;
      e.preventDefault();
      const x = e.clientX - head.current!.getBoundingClientRect().right;
      zoom(Math.min(64, span * (e.deltaY < 0 ? 0.8 : 1.25)), Math.max(0, x));
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [left, span, scale, tick]);
  const invalid =
    drag &&
    p.channels[drag.index].clips.some(
      (c) =>
        (c.id !== drag.id || drag.copy) &&
        c.start < drag.end &&
        endOf(c) > drag.start,
    );
  return (
    <section className="timeline" aria-label="MIDI arrangement">
      <div className="timeline-tools">
        <button
          className="add-channel"
          onClick={() => addChannel()}
          disabled={p.channels.length >= maxChannels}
        >
          <Plus />
          Add channel
        </button>
        <button
          className="make-clip"
          title="Create a clip at the next open bar"
          onClick={() => add(selected, available())}
        >
          <SquareDashedMousePointer />
          New clip
        </button>
        <button
          title="Duplicate clip"
          aria-label="Duplicate clip"
          disabled={!clip}
          onClick={copy}
        >
          <Copy />
        </button>
        <button
          title="Split clip"
          aria-label="Split clip"
          disabled={!clip || clip.duration < 2}
          onClick={cut}
        >
          <Scissors />
        </button>
        <button
          title="Delete clip"
          aria-label="Delete clip"
          disabled={!clip}
          onClick={remove}
        >
          <Trash2 />
        </button>
        <b className="divider" />
        <button
          title="Draw clips with one click"
          aria-label="Draw clips"
          aria-pressed={draw}
          onClick={() => setDraw(!draw)}
        >
          <Plus />
          Draw
        </button>
        <span className="spacer" />
        <label title="Timeline snap">
          <Magnet />
          <select
            aria-label="Timeline snap"
            value={snap}
            onChange={(e) => setSnap(+e.target.value)}
          >
            {[1, 2, 4, 8, 16, 32].map((n) => (
              <option value={n} key={n}>
                {n === 1 ? "1 bar" : "1/" + n + " bar"}
              </option>
            ))}
          </select>
        </label>
        <button
          title="Zoom timeline out"
          onClick={() => zoom(Math.min(64, span * 2))}
          disabled={span >= 64}
        >
          <Minus />
        </button>
        <span
          className="zoom-span"
          title="Visible timeline · Ctrl or ⌘ + wheel to zoom"
        >
          {+span.toFixed(2)} {span === 1 ? "bar" : "bars"}
        </span>
        <button
          title="Zoom timeline in"
          onClick={() => zoom(Math.max(0.25, span / 2))}
          disabled={span <= minSpan}
        >
          <Plus />
        </button>
        <button
          title="Fit song"
          onClick={() => {
            setVisible(Math.max(1, Math.ceil(songEnd(p) / unit)));
            go(0);
          }}
        >
          <Maximize2 />
        </button>
        <b className="divider" />
        <button onClick={() => show("New project")}>
          <FilePlus2 />
          New
        </button>
        <button onClick={() => show("Import")}>
          <Upload />
          Import
        </button>
      </div>
      <div
        className="timeline-scroll"
        style={
          rows._header?.sidebar
            ? ({ "--channel": globalWidth + "px" } as React.CSSProperties)
            : undefined
        }
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          setLeft(el.scrollLeft);
          if (el.scrollWidth - el.scrollLeft - el.clientWidth < pixels * 0.6)
            extend(count + Math.max(16, span * 2));
        }}
      >
        <div className="time-line ticks">
          <div ref={head} className="channel-head first">
            <button
              className="fold-all"
              onClick={() => {
                const close = p.channels.some((c) => !rows[c.id]?.closed);
                for (const c of p.channels) configure(c.id, { closed: close });
              }}
              title="Collapse or expand all channels"
            >
              <ChevronDown />
              Channels
            </button>
            <Resizer
              horizontal
              label="Resize channel headers"
              size={viewport - pixels}
              min={150}
              max={Math.max(150, Math.min(540, viewport - 140))}
              change={(v) => configure("_header", { sidebar: v })}
            />
            <label>
              Bar{" "}
              <Field
                label="Go to bar"
                value={Math.floor(left / scale + 0.01) + 1}
                save={(v) =>
                  run(() => {
                    if (!Number.isInteger(+v) || +v < 1 || +v > maxBars)
                      throw Error("Choose a bar from 1 to " + maxBars);
                    go((+v - 1) * unit);
                    seek((+v - 1) * unit);
                  })
                }
              />
            </label>
          </div>
          <div className="time-axis" style={{ width: count * scale }}>
            {Array.from(
              { length: Math.min(count - first, Math.ceil(span) + 3) },
              (_, j) => j + first,
            ).map((k) => (
              <button
                key={k}
                aria-label={"Go to bar " + (k + 1)}
                style={{
                  left: k * scale,
                  width: scale,
                  backgroundSize: 100 / p.timeSignature[0] + "% 5px",
                }}
                onClick={(e) =>
                  seek(
                    k * unit +
                      (e.detail
                        ? Math.max(
                            0,
                            Math.floor(
                              (e.clientX -
                                e.currentTarget.getBoundingClientRect().left) /
                                px(Math.min(step, p.ppq / 4)),
                            ) * Math.min(step, p.ppq / 4),
                          )
                        : 0),
                  )
                }
              >
                {k % labelEvery === 0 ? k + 1 : null}
              </button>
            ))}
            <i
              className="needle"
              data-playhead
              style={{
                left: px(tick),
                height: availableHeight,
                visibility: px(tick) < left ? "hidden" : "visible",
              }}
            />
          </div>
        </div>
        {p.channels.map((channel, i) => {
          const layout = rows[channel.id] ?? {};
          const change = (fn: (ch: Channel) => void) =>
            run(() => edit((s) => fn(s.channels[i])));
          return (
            <ChannelEditor
              key={channel.id}
              {...rowActions}
              {...{
                p,
                index: i,
                tick,
                playing,
                choose,
                run,
                seek,
                show,
                layout,
                scale,
                left,
                pixels,
              }}
              active={clip}
              selected={selected === i}
              height={layout.height ?? initialHeight(channel)}
              layoutChange={(change) => configure(channel.id, change)}
              create={add}
              controls={
                <>
                  <div className="channel-title">
                    <FoldButton
                      channel={channel}
                      closed={!!layout.closed}
                      toggle={() =>
                        configure(channel.id, { closed: !layout.closed })
                      }
                    />
                    <Instrument sound={channel.sound} />
                    <Field
                      type="text"
                      label={"Channel " + (i + 1) + " name"}
                      value={channel.name}
                      save={(v) => change((c) => (c.name = v.trim()))}
                    />
                    <Menu
                      label={"Channel " + (i + 1) + " options"}
                      icon={<Ellipsis />}
                      align="left"
                    >
                      {(close) => (
                        <>
                          <button
                            onClick={() => {
                              close();
                              addChannel(true);
                            }}
                            disabled={p.channels.length >= maxChannels}
                          >
                            <Copy />
                            Duplicate channel
                          </button>
                          <button
                            onClick={() => {
                              close();
                              show("Channel settings");
                            }}
                          >
                            <Cable />
                            Channel settings
                          </button>
                          <button
                            disabled={p.channels.length === 1}
                            onClick={() => {
                              close();
                              run(() => {
                                const s = edit((s) => removeChannel(s, i));
                                const next = s.channels[Math.max(0, i - 1)];
                                choose(next.id, next.clips[0]?.id);
                              });
                            }}
                          >
                            <Trash2 />
                            Delete channel
                          </button>
                        </>
                      )}
                    </Menu>
                  </div>
                  <div className="channel-choices">
                    <select
                      value={channel.sound}
                      aria-label={"Sound for " + channel.name}
                      onChange={(e) =>
                        change((c) => (c.sound = e.target.value))
                      }
                    >
                      {instruments.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                    <ViewPicker
                      channel={channel}
                      onChange={(v) => {
                        reveal(channel.id);
                        mix((s) => (s.channels[i].view = v));
                      }}
                    />
                  </div>
                  <div className="channel-mix">
                    {(["muted", "solo"] as const).map((key, j) => (
                      <button
                        key={key}
                        title={(j ? "Solo " : "Mute ") + channel.name}
                        aria-pressed={!!channel[key]}
                        onClick={() =>
                          mix((s) => (s.channels[i][key] = !channel[key]))
                        }
                      >
                        {j ? "S" : "M"}
                      </button>
                    ))}
                    <Volume2 />
                    <input
                      type="range"
                      min="0"
                      max="100"
                      aria-label={"Volume for " + channel.name}
                      value={channel.volume ?? 100}
                      onChange={(e) =>
                        mix((s) => (s.channels[i].volume = +e.target.value))
                      }
                    />
                  </div>
                </>
              }
              laneProps={{
                className:
                  "time-lane" +
                  (draw ? " draw" : "") +
                  (channel.muted ? " muted-lane" : ""),
                style: {
                  width: count * scale,
                  backgroundSize:
                    scale +
                    "px 100%," +
                    scale / Math.max(p.timeSignature[0], snap) +
                    "px 100%," +
                    scale * 8 +
                    "px 100%",
                },
                onPointerDown: (e) => down(e, i),
                onPointerMove: motion,
                onPointerUp: finish,
                onPointerCancel: () => setDrag(undefined),
                onDoubleClick: (e) => {
                  if (e.target === e.currentTarget && !draw)
                    add(
                      i,
                      Math.floor(
                        (e.clientX -
                          e.currentTarget.getBoundingClientRect().left) /
                          px(step),
                      ) * step,
                    );
                },
              }}
            >
              {channel.clips.map((c) => (
                <button
                  key={c.id}
                  className={"phrase" + (c.id === clip?.id ? " picked" : "")}
                  data-clip={c.id}
                  data-playing={
                    (rowActions.following &&
                      tick >= c.start &&
                      tick < endOf(c)) ||
                    undefined
                  }
                  aria-label={channel.name + " · " + c.name}
                  aria-pressed={c.id === clip?.id}
                  title={
                    c.name +
                    " · Bar " +
                    (1 + c.start / unit) +
                    " · " +
                    c.duration / unit +
                    " bars · Drag to move · Double-click to zoom"
                  }
                  style={{
                    left: px(c.start),
                    width: Math.max(1, px(c.duration)),
                  }}
                  onClick={(e) => {
                    if (!e.detail) {
                      reveal(channel.id);
                      choose(channel.id, c.id);
                    }
                  }}
                  onDoubleClick={() => focusClip(c)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      reveal(channel.id);
                      choose(channel.id, c.id);
                      return;
                    }
                    if (c.id !== clip?.id) return;
                    if (e.key === "Delete" || e.key === "Backspace") {
                      e.preventDefault();
                      remove();
                    }
                    if (e.ctrlKey || e.metaKey) {
                      if (e.key === "d" || e.key === "e") {
                        e.preventDefault();
                        if (e.key === "d") copy();
                        else cut();
                      }
                    }
                    if (["ArrowRight", "ArrowLeft"].includes(e.key)) {
                      e.preventDefault();
                      const offset = e.key === "ArrowLeft" ? -step : step;
                      update((s) => {
                        if (!e.shiftKey)
                          return place(
                            s,
                            c.id,
                            i,
                            Math.max(0, c.start + offset),
                          );
                        const next = requireClip(s, c.id).clip;
                        resize(next, next.start, endOf(next) + offset);
                        return next;
                      }, i);
                    }
                  }}
                >
                  <strong>{c.name}</strong>
                  {layout.closed && <Thumbnail clip={c} />}
                  <i data-edge="left" />
                  <i data-edge="right" />
                </button>
              ))}
              {!channel.clips.length && !channel.input && (
                <span className="drop-hint" style={{ left: left + 20 }}>
                  Drag or double-click to create a MIDI clip
                </span>
              )}
              {drag?.changed && drag.index === i && (
                <div
                  className={"proposed" + (invalid ? " invalid" : "")}
                  style={{
                    left: px(drag.start),
                    width: px(drag.end - drag.start),
                  }}
                >
                  {invalid
                    ? "Occupied"
                    : +((drag.end - drag.start) / unit).toFixed(3) + " bars"}
                </div>
              )}
            </ChannelEditor>
          );
        })}
        <button
          className="another-channel"
          disabled={p.channels.length >= maxChannels}
          onClick={() => addChannel()}
        >
          <Plus />
          MIDI channel
        </button>
      </div>
    </section>
  );
}
