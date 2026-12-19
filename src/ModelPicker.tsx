import { useEffect, useRef, useState } from "react";
import { ChevronDown, RotateCcw, SlidersHorizontal, Zap } from "lucide-react";
import {
  levelName,
  validateSettings,
  type PlanModel,
  type PlanSettings,
} from "./modelSettings";

const key = "midial-chat-model";
type Preference = Partial<PlanSettings>;
function restore(): Preference {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function useModelSettings(active: boolean) {
  const [models, setModels] = useState<PlanModel[]>();
  const [saved, setSaved] = useState<Preference>(restore);
  function reload() {
    setModels(undefined);
    import.meta.hot?.send("plan:models", {});
  }
  useEffect(() => {
    const hot = import.meta.hot;
    if (!hot || !active) return;
    const load = (data: { models: PlanModel[] }) => setModels(data.models);
    hot.on("plan:models", load);
    reload();
    return () => {
      hot.off("plan:models", load);
      setModels(undefined);
    };
  }, [active]);
  function choose(pref: Preference) {
    setSaved(pref);
    try {
      localStorage.setItem(key, JSON.stringify(pref));
    } catch {
      /* Session-only when storage is disabled. */
    }
  }
  const primary = models?.find((m) => m.isDefault) ?? models?.[0];
  let settings: PlanSettings | undefined;
  let stale = false;
  if (models && primary && Object.keys(saved).length) {
    try {
      settings = validateSettings(models, {
        ...saved,
        model: saved.model ?? primary.model,
      });
    } catch {
      stale = true;
    }
  }
  const model = models?.find((m) => m.model === settings?.model) ?? primary;
  const preference = settings ? saved : {};
  return { models, model, settings, preference, choose, stale, reload };
}

export function ModelPicker({
  picker,
  disabled,
}: {
  picker: ReturnType<typeof useModelSettings>;
  disabled: boolean;
}) {
  const { model, models, preference, choose, reload } = picker;
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = panel.current;
    if (!node) return;
    function position() {
      if (!node?.matches(":popover-open") || !trigger.current) return;
      const box = trigger.current.getBoundingClientRect();
      node.style.left =
        Math.max(8, Math.min(box.left, innerWidth - node.offsetWidth - 8)) +
        "px";
      node.style.top = Math.max(8, box.top - node.offsetHeight - 8) + "px";
    }
    const observer = new ResizeObserver(position);
    observer.observe(node);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [!!model]);
  if (!model || !models)
    return (
      <button
        type="button"
        className="model-trigger"
        onClick={reload}
        disabled={!models || disabled}
      >
        <SlidersHorizontal />
        {models ? "Default · Retry models" : "Loading models…"}
      </button>
    );

  const { levels, speeds } = model;
  const tier =
    preference.serviceTier === undefined
      ? model.defaultTier
      : preference.serviceTier;
  const speed = speeds.find((s) => s.id === tier);
  const index = Math.max(
    0,
    levels.findIndex(
      (l) => l.effort === (preference.effort ?? model.defaultEffort),
    ),
  );
  const current = levels[index];
  const thinking = levelName(current?.effort);
  const percent = levels.length > 1 ? (100 * index) / (levels.length - 1) : 0;
  return (
    <>
      <button
        type="button"
        className="model-trigger"
        disabled={disabled}
        ref={trigger}
        aria-label="Model and thinking"
        aria-haspopup="dialog"
        popoverTarget="chat-model-picker"
        title={[model.name, thinking, speed?.name].filter(Boolean).join(" · ")}
      >
        {speed ? <Zap /> : <SlidersHorizontal />}
        <span>{model.name}</span>
        {current && <b>{thinking}</b>}
        <ChevronDown />
      </button>
      <div
        className="model-picker"
        id="chat-model-picker"
        ref={panel}
        popover="auto"
        role="dialog"
        aria-label="Model settings"
      >
        <div className="model-row">
          <label className="model-select">
            <select
              aria-label="Model"
              value={preference.model ?? ""}
              onChange={(e) =>
                choose(e.target.value ? { model: e.target.value } : {})
              }
            >
              <option value="">Default</option>
              {models.map((m) => (
                <option key={m.model} value={m.model}>
                  {m.name}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <button
            type="button"
            aria-label="Reset model settings"
            title="Reset model settings"
            disabled={!picker.settings}
            onClick={() => choose({})}
          >
            <RotateCcw />
          </button>
        </div>
        <div className="level-heading">
          <span>{preference.model ? "Thinking" : model.name}</span>
          <strong aria-live="polite">{thinking}</strong>
        </div>
        {levels.length > 1 && (
          <>
            <div className="level-rail">
              <div className="level-line">
                <div style={{ width: percent + "%" }} />
                {levels.map((l, i) => (
                  <i
                    key={l.effort}
                    className={i <= index ? "lit" : ""}
                    style={{ left: (100 * i) / (levels.length - 1) + "%" }}
                  />
                ))}
              </div>
              <input
                type="range"
                step="1"
                min="0"
                max={levels.length - 1}
                value={index}
                aria-label="Thinking level"
                aria-valuetext={thinking}
                aria-describedby="level-description"
                onChange={(e) =>
                  choose({
                    ...preference,
                    effort: levels[+e.target.value].effort,
                  })
                }
              />
            </div>
            <div className="level-ends">
              <span>{levelName(levels[0].effort)}</span>
              <span>{levelName(levels.at(-1)?.effort)}</span>
            </div>
          </>
        )}
        <p id="level-description">
          {current?.description || "This model manages its own reasoning."}
        </p>
        {speeds.length > 0 && (
          <>
            <div className="speed-row">
              <Zap />
              <span>Speed</span>
              <select
                aria-label="Response speed"
                value={speed?.id ?? ""}
                onChange={(e) =>
                  choose({ ...preference, serviceTier: e.target.value || null })
                }
              >
                <option value="">Standard</option>
                {speeds.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            {speed && <p>{speed.description}</p>}
          </>
        )}
        <p className="model-hint">
          Higher levels and faster speeds can use more of your plan.
        </p>
      </div>
    </>
  );
}
