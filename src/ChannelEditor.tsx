import {
  useEffect,
  useMemo,
  useState,
  type HTMLAttributes,
  type ReactNode,
  type CSSProperties,
} from "react";
import {
  ChevronDown,
  ChevronRight,
  Play,
  Square,
  SlidersHorizontal,
  Plus,
  GripVertical,
  GripHorizontal,
} from "lucide-react";
import { bar, name } from "./music";
import {
  clipProject,
  songEnd,
  endOf,
  type Session,
  type Channel,
  type Clip,
} from "./session";
import { clipAt, fretTimeline, sounding } from "./playhead";
import { currentSound, selectSound } from "./audio";
import { usePiano, PianoKeys } from "./Roll";
import { ClipEditor } from "./ClipEditor";
import { Field } from "./Shell";
import { edit } from "./store";

export type RowLayout = { height?: number; sidebar?: number; closed?: boolean };
export type RowActions = {
  choices: Record<string, string>;
  following: boolean;
  playClip: (c: Clip) => void;
  tuning: string;
  message: (s: string) => void;
};
export function loadRows(): Record<string, RowLayout> {
  try {
    const saved = JSON.parse(
      localStorage.getItem("midial-channel-rows") ?? "{}",
    );
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}
export function Resizer({
  horizontal = false,
  label,
  size,
  min,
  max,
  change,
}: {
  horizontal?: boolean;
  label: string;
  size: number;
  min: number;
  max: number;
  change: (v?: number) => void;
}) {
  function resize(v: number) {
    change(Math.max(min, Math.min(max, Math.round(v))));
  }
  return (
    <button
      type="button"
      className={horizontal ? "row-width" : "row-height"}
      aria-label={label}
      title={label + " · Double-click to reset"}
      onDoubleClick={() => change()}
      onKeyDown={(e) => {
        const keys = horizontal
          ? ["ArrowLeft", "ArrowRight"]
          : ["ArrowUp", "ArrowDown"];
        if (keys.includes(e.key)) {
          e.preventDefault();
          resize(size + (keys.indexOf(e.key) ? 16 : -16));
        }
        if (e.key === "Home") change();
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        const from = horizontal ? e.clientX : e.clientY;
        el.onpointermove = (event) =>
          resize(size + (horizontal ? event.clientX : event.clientY) - from);
        el.onlostpointercapture = () => {
          el.onpointermove = el.onlostpointercapture = null;
        };
      }}
    >
      {horizontal ? <GripVertical /> : <GripHorizontal />}
    </button>
  );
}
export function FoldButton({
  channel,
  closed,
  toggle,
}: {
  channel: Channel;
  closed: boolean;
  toggle: () => void;
}) {
  const Icon = closed ? ChevronRight : ChevronDown;
  return (
    <button
      className="row-toggle"
      aria-label={(closed ? "Expand " : "Collapse ") + channel.name}
      title={closed ? "Expand channel" : "Collapse channel"}
      aria-expanded={!closed}
      onClick={toggle}
    >
      <Icon />
    </button>
  );
}

type Props = RowActions & {
  p: Session;
  index: number;
  tick: number;
  playing: boolean;
  selected: boolean;
  active?: Clip;
  choose: (channel: string, id?: string, browse?: boolean) => void;

  height: number;
  layout: RowLayout;
  layoutChange: (v: RowLayout) => void;
  scale: number;
  left: number;
  pixels: number;
  seek: (t: number) => void;
  run: (fn: () => void) => void;
  show: (title: string) => void;
  create: (index: number, tick: number) => void;
  controls: ReactNode;
  laneProps: HTMLAttributes<HTMLDivElement>;
  children: ReactNode;
};

// The project handed to the editing commands is local to the region, even at
// bar 401. Positioning on the arrangement is the parent's responsibility.
function RegionEditor({
  song,
  region,
  ...props
}: Omit<React.ComponentProps<typeof ClipEditor>, "p"> & {
  song: Session;
  region: Clip;
}) {
  const local = useMemo(() => clipProject(song, region), [song, region]);
  return <ClipEditor p={local} {...props} />;
}

export function ChannelEditor({
  p,
  index,
  tick,
  playing,
  active,
  selected,
  choices,
  following,
  playClip,
  tuning,
  message,
  choose,
  height,
  layout,
  layoutChange,
  run,
  show,
  create,
  controls,
  children,
  laneProps,
  left,
  pixels,
  scale,
  seek,
}: Props) {
  const channel = p.channels[index];
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  const [cursor, locate] = useState({ id: "", t: 0 });
  const [manual, setManual] = useState(false);
  const board = channel.view === "Fretboard",
    piano = channel.view === "Piano roll";
  const tab = channel.view === "Tablature";
  const open = !layout.closed;
  const unit = bar(p);
  const px = (t: number) => (scale * t) / unit;
  const frames = useMemo(
    () => (board && open ? fretTimeline(p, index) : []),
    [board, open, p, index],
  );
  const monitor = useMemo<Clip | undefined>(() => {
    if (!board || !channel.input || channel.clips.length || !frames.length)
      return;
    const duration = frames.reduce(
      (end, n) => Math.max(end, n.offset! + n.length!),
      songEnd(p),
    );
    return {
      id: "input-" + channel.id,
      name: p.channels[channel.input.from].name,
      start: 0,
      duration,
      velocity: 96,
      notes: frames,
    };
  }, [board, channel, p, frames]);
  const live = following
    ? monitor && tick < monitor.duration
      ? monitor
      : clipAt(channel, tick)
    : undefined;
  const clip =
    monitor ??
    live ??
    (selected ? active : undefined) ??
    channel.clips.find((c) => c.id === choices[channel.id]) ??
    channel.clips.find((c) => c.notes.length) ??
    channel.clips[0];
  const clock = following && (!manual || playing);
  const axis = usePiano(channel, open ? height : 0, live, tick);
  const visible = (c: Clip) =>
    px(endOf(c)) > left && px(c.start) < left + pixels;
  const shown = monitor
    ? [monitor]
    : channel.clips.filter((c) => visible(c) || c === clip);
  // A held note can cross a split. Only the neck at the transport position
  // should display it, even when several clips are visible.
  const ringing = board && clock && live ? sounding(frames, tick) : [];

  useEffect(() => setManual(false), [playing, following, clip?.id, tick]);
  function focus(c?: Clip) {
    if (currentSound() !== channel.sound) selectSound(channel.sound);
    if (!selected || c?.id !== active?.id)
      choose(channel.id, c === monitor ? undefined : c?.id, false);
  }
  function editor(c: Clip) {
    const start = px(c.start);
    const at =
      clock && live === c ? Math.max(0, Math.floor(tick - c.start)) : null;
    return (
      <RegionEditor
        key={c.id}
        song={p}
        region={c}
        monitor={!!monitor}
        view={channel.view}
        run={run}
        index={index}
        toolbar={clip === c ? toolbar : null}
        widgetId={channel.id + "-" + c.id}
        cursor={cursor}
        locate={(id, t) => {
          locate({ id, t });
          if (!playing) setManual(true);
          focus(c);
        }}
        choose={() => focus(c)}
        tick={at}
        tuning={tuning}
        show={show}
        message={message}
        following={clock}
        liveNotes={clock && board ? (live === c ? ringing : []) : undefined}
        axis={axis}
        windowTicks={[
          ((left - start) * unit) / scale,
          ((left + pixels - start) * unit) / scale,
        ]}
      />
    );
  }
  return (
    <section
      className={
        "channel-row color" +
        (index % 6) +
        (open ? "" : " collapsed") +
        (piano ? " piano-row" : board ? " guitar-row" : "")
      }
      data-channel-index={index}
      data-channel-editor={channel.id}
      data-live-clip={live?.id}
      aria-label={"Channel " + (index + 1) + " · " + channel.name}
      style={
        {
          "--row": axis.row + "px",
          "--pitch-top": -axis.top + "px",
          "--dynamics": axis.velocityHeight + "px",
          "--lane-height": height + "px",
          "--available": pixels + "px",
        } as CSSProperties
      }
    >
      <div
        className={
          "time-line color" +
          (index % 6) +
          (selected ? " selected-channel" : "")
        }
      >
        <div
          className="channel-head"
          onPointerDownCapture={() => focus(clip)}
          onFocusCapture={() => focus(clip)}
        >
          <div className="instrument-controls">
            {controls}
            {open && (
              <>
                <div className="clip-top">
                  {monitor ? (
                    <>
                      <span
                        className="monitor-source"
                        title="Edit on the source channel"
                      >
                        Input · {monitor.name}
                      </span>
                      <button
                        title="Create clip at playhead"
                        onClick={() =>
                          create(index, Math.floor(tick / unit) * unit)
                        }
                      >
                        <Plus />
                      </button>
                    </>
                  ) : clip ? (
                    <>
                      <Field
                        label="Clip name"
                        className="clip-title"
                        type="text"
                        value={clip.name}
                        save={(v) =>
                          run(() =>
                            edit((q) => {
                              const c = q.channels[index].clips.find(
                                (x) => x.id === clip.id,
                              )!;
                              c.name = v.trim();
                            }),
                          )
                        }
                      />
                      <button
                        title="Play this range"
                        aria-label="Play clip range"
                        onClick={() => playClip(clip)}
                      >
                        {playing && live ? <Square /> : <Play />}
                      </button>
                      <button
                        title="Clip settings"
                        onClick={() => show("Clip settings")}
                      >
                        <SlidersHorizontal />
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() =>
                        create(index, Math.floor(tick / unit) * unit)
                      }
                    >
                      <Plus />
                      New clip here
                    </button>
                  )}
                </div>
                <div className="tile-tools" ref={setToolbar} />
              </>
            )}
          </div>
          {open && piano && <PianoKeys axis={axis} />}
          {open && tab && (
            <div className="string-labels">
              {[5, 4, 3, 2, 1, 0].map((s) => (
                <span key={s}>{name(p.tuning[s])}</span>
              ))}
            </div>
          )}
        </div>
        <div
          {...laneProps}
          data-lane={index}
          aria-label={channel.name + " editor"}
        >
          {children}
          {open && monitor && (
            <span
              className="input-clip"
              style={{ left: 0, width: px(monitor.duration) }}
            >
              Input · {monitor.name}
            </span>
          )}
          {open &&
            shown.map((c) => {
              const start = px(c.start),
                width = px(c.duration);
              // Keep the whole instrument visible inside the portion of a long
              // clip on screen. Its time boundaries never move with the viewport.
              const inset = Math.min(width, Math.max(0, left - start));
              const windowWidth = Math.max(
                0,
                Math.min(width - inset, left + pixels - start - inset),
              );
              const frame = board
                ? {
                    width: windowWidth || Math.min(width, pixels),
                    left: windowWidth ? inset : 0,
                  }
                : channel.view === "Note list"
                  ? {
                      width: Math.min(pixels, width),
                      left: Math.min(Math.max(0, width - pixels), inset),
                    }
                  : undefined;
              return (
                <div
                  key={c.id}
                  data-editor-body={c.id}
                  className={
                    "clip-body" +
                    (c.id === active?.id ? " picked" : "") +
                    (c === live ? " live" : "") +
                    (monitor ? " input-monitor" : "")
                  }
                  style={{ left: start, width }}
                  onPointerDownCapture={(e) => {
                    if (
                      board &&
                      !playing &&
                      clock &&
                      live !== c &&
                      !monitor &&
                      e.currentTarget.contains(e.target as Node)
                    )
                      choose(channel.id, c.id);
                    else focus(c);
                  }}
                  onFocusCapture={() => focus(c)}
                  onClickCapture={(e) => {
                    if (
                      !board ||
                      !e.detail ||
                      !e.currentTarget.contains(e.target as Node)
                    )
                      return;
                    if (
                      !playing &&
                      !e.altKey &&
                      !(e.target as Element).closest(".fret-scale")
                    )
                      return;
                    e.stopPropagation();
                    const offset =
                      ((e.clientX -
                        e.currentTarget.getBoundingClientRect().left) *
                        unit) /
                      scale;
                    const step = Math.max(1, Math.round(p.ppq / 4));
                    seek(
                      c.start +
                        Math.min(
                          c.duration - 1,
                          Math.max(0, Math.round(offset / step) * step),
                        ),
                    );
                  }}
                >
                  <div
                    style={frame}
                    className={
                      "tile-content " +
                      (piano
                        ? "roll-clip"
                        : board
                          ? "board-clip"
                          : tab
                            ? "tab-clip"
                            : "reader-clip")
                    }
                  >
                    {editor(c)}
                  </div>
                </div>
              );
            })}
        </div>
      </div>
      {open && (
        <Resizer
          label={"Resize " + channel.name + " height"}
          size={height}
          min={150}
          max={950}
          change={(v) => layoutChange({ height: v })}
        />
      )}
    </section>
  );
}
