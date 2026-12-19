export type PlanModel = {
  model: string;
  name: string;
  isDefault: boolean;
  levels: { effort: string; description: string }[];
  defaultEffort?: string;
  speeds: { id: string; name: string; description: string }[];
  defaultTier?: string | null;
};

// Leaving a field unset lets the local Codex client supply its default.
// Explicit null selects standard speed on a model that defaults to Fast.
export type PlanSettings = {
  model: string;
  effort?: string;
  serviceTier?: string | null;
};

export function validateSettings(
  models: PlanModel[],
  value: unknown,
): PlanSettings {
  if (!value || typeof value !== "object") throw Error("Choose a model.");
  const { model, effort, serviceTier } = value as PlanSettings;
  const available = models.find((m) => m.model === model);
  if (
    !available ||
    (effort !== undefined &&
      !available.levels.some((l) => l.effort === effort)) ||
    (serviceTier !== undefined &&
      serviceTier !== null &&
      !available.speeds.some((s) => s.id === serviceTier))
  )
    throw Error(
      "This model or setting is unavailable. Reopen chat and choose again.",
    );
  return { model, effort, serviceTier };
}

export function levelName(effort?: string) {
  if (!effort) return "Default";
  if (effort === "low") return "Light";
  if (effort === "none") return "Instant";
  if (effort === "xhigh") return "Extra high";
  return effort[0].toUpperCase() + effort.slice(1).replace(/[-_]/g, " ");
}
