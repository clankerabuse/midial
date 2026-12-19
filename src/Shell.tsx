import {
  ChevronDown,
  CloudCheck,
  FilePlus2,
  Upload,
  Download,
  Keyboard,
  Volume2,
  VolumeX,
  Sparkles,
  Undo2,
  Redo2,
  Repeat2,
  Square,
  Play,
  Pause,
  SkipBack,
  Metronome,
} from "lucide-react";
import { Menu } from "./Menu";
import { bar } from "./music";
import { songEnd, type Session as Project } from "./session";
import { historyStep, useScore } from "./store";
import { level } from "./audio";
import { useState } from "react";

const num = (n: number) => String(n).padStart(2, "0");
export function Field({
  value,
  save,
  label,
  type = "number",
  ...rest
}: {
  value: string | number;
  save: (v: string) => void;
  label: string;
  type?: string;
  placeholder?: string;
  className?: string;
}) {
  return (
    <input
      {...rest}
      key={value}
      type={type}
      aria-label={label}
      defaultValue={value}
      onFocus={(e) => e.target.select()}
      onBlur={(e) => {
        if (e.target.value !== String(value)) save(e.target.value);
        e.target.value = String(value);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.currentTarget.value = String(value);
          e.currentTarget.blur();
        }
      }}
    />
  );
}
type Props = {
  show: (s: string) => void;
  change: (fn: (q: Project) => void) => void;
  playing: boolean;
  play: () => void;
  stop: () => void;
  tick: number | null;
  loop: boolean;
  toggle: () => void;
  solo: boolean;
  range: (v: boolean) => void;
  metro: boolean;
  click: () => void;
  chat: boolean;
  toggleChat: () => void;
};
export function Shell({
  show,
  change,
  playing,
  play,
  stop,
  tick,
  loop,
  toggle,
  solo,
  range,
  metro,
  click,
  chat,
  toggleChat,
}: Props) {
  const { p, undo, redo, issue, remote, status } = useScore();
  const [volume, setVol] = useState(65),
    [previous, last] = useState(65);
  function setVolume(v: number) {
    setVol(v);
    level(v / 100);
    if (v) last(v);
  }
  const pos = tick ?? 0,
    beat = (p.ppq * 4) / p.timeSignature[1];
  return (
    <>
      <header>
        <div className="identity">
          <div className="brand">
            <svg viewBox="0 0 34 32" fill="none" aria-hidden>
              <path
                d="M3 19L6 11M9 25L16 6M17 26L24 7M27 21L30 13"
                stroke="currentColor"
                strokeWidth="4.8"
                strokeLinecap="round"
              />
            </svg>
            Midial
          </div>
          <b className="divider" />
          <Field
            label="Project title"
            className="title"
            type="text"
            value={p.title}
            save={(v) => change((q) => (q.title = v.trim() || "Untitled"))}
          />
          <Menu label="Project menu" icon={<ChevronDown />} align="left">
            {(close) => (
              <>
                {[
                  "New project",
                  "Import",
                  "Export",
                  "Live files",
                  "Keyboard shortcuts",
                ].map((key, i) => {
                  const Icon = [
                    FilePlus2,
                    Upload,
                    Download,
                    CloudCheck,
                    Keyboard,
                  ][i];
                  return (
                    <button
                      key={key}
                      onClick={() => {
                        show(key);
                        close();
                      }}
                    >
                      <Icon />
                      {key}
                    </button>
                  );
                })}
              </>
            )}
          </Menu>
          <button
            title={status}
            aria-label="Save status"
            className={"saved " + (issue || remote ? "error" : "")}
            onClick={() => show("Live files")}
          >
            <CloudCheck />
          </button>{" "}
          <button
            title="Undo"
            aria-label="Undo"
            disabled={!undo}
            onClick={() => historyStep()}
          >
            <Undo2 />
          </button>
          <button
            title="Redo"
            aria-label="Redo"
            disabled={!redo}
            onClick={() => historyStep(true)}
          >
            <Redo2 />
          </button>
        </div>
        <div className="transport">
          <button
            aria-label="Return to start"
            title="Return to start"
            onClick={stop}
          >
            <SkipBack fill="currentColor" />
          </button>
          <button
            className="primary"
            aria-label={playing ? "Pause" : "Play"}
            title={playing ? "Pause (Space)" : "Play (Space)"}
            onClick={play}
          >
            {playing ? (
              <Pause fill="currentColor" />
            ) : (
              <Play fill="currentColor" />
            )}
          </button>
          <button title="Stop (Esc)" aria-label="Stop" onClick={stop}>
            <Square fill="currentColor" />
          </button>
          <button
            title="Loop"
            aria-label="Loop"
            aria-pressed={loop}
            onClick={toggle}
          >
            <Repeat2 />
          </button>
          {loop && (
            <select
              aria-label="Loop range"
              value={solo ? "one" : "all"}
              onChange={(e) => range(e.target.value === "one")}
            >
              <option value="all">All</option>
              <option value="one">Clip</option>
            </select>
          )}
          <div className="lcd">
            <strong className="counter" title="Bar · beat · tick">
              {num(1 + Math.floor(pos / bar(p)))}
              <em>.</em>
              {num(1 + Math.floor((pos % bar(p)) / beat))}
              <em>.</em>
              {String(Math.floor(pos % beat)).padStart(3, "0")}
            </strong>
            <label>
              <Field
                label="Tempo"
                value={p.tempo}
                save={(v) => change((q) => (q.tempo = +v))}
              />{" "}
              BPM
            </label>
            <Menu label="Time signature" icon={p.timeSignature.join("/")}>
              {(close) => (
                <>
                  {["2/4", "3/4", "4/4", "5/4", "6/8", "7/8", "12/8"].map(
                    (ts) => (
                      <button
                        key={ts}
                        onClick={() => {
                          change(
                            (q) =>
                              (q.timeSignature = ts.split("/").map(Number)),
                          );
                          close();
                        }}
                      >
                        {ts}
                      </button>
                    ),
                  )}
                </>
              )}
            </Menu>
          </div>
          <button
            aria-label="Metronome"
            title="Metronome"
            aria-pressed={metro}
            onClick={click}
          >
            <Metronome />
          </button>
        </div>
        <div className="actions">
          <div className="master">
            <button
              title="Mute master"
              aria-pressed={!volume}
              onClick={() => setVolume(volume ? 0 : previous)}
            >
              {volume ? <Volume2 /> : <VolumeX />}
            </button>
            <input
              aria-label="Volume"
              type="range"
              value={volume}
              onChange={(e) => setVolume(+e.target.value)}
            />
          </div>

          <button
            className="chat-button"
            aria-label="Chat"
            aria-expanded={chat}
            aria-controls="chat"
            onClick={toggleChat}
          >
            <Sparkles />
            ChatGPT
          </button>
          <button className="export" onClick={() => show("Export")}>
            <Download />
            Export
          </button>
        </div>
      </header>
    </>
  );
}
export function Status({ show }: { show: (s: string) => void }) {
  const { p, status, issue, remote } = useScore();
  return (
    <div className="status">
      <button
        className={"sync " + (issue || remote ? "error" : "")}
        onClick={() => show("Live files")}
      >
        <i />
        {status}
      </button>
      <span>
        {p.channels.length} {p.channels.length === 1 ? "channel" : "channels"}
      </span>
      <span>{+(songEnd(p) / bar(p)).toFixed(2)} bars</span>
      <span>{p.ppq} PPQ</span>
      <div className="spacer" />
      <button onClick={() => show("Keyboard shortcuts")}>
        <Keyboard />
        Keyboard shortcuts
      </button>
    </div>
  );
}
