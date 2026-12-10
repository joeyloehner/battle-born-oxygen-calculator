import type { Tank, TankDraft, TankType } from "./types";

/** Pre-loaded Battle Born Medevac fleet. Factors are cylinder constants, not formulas. */
export const DEFAULT_TANKS: readonly Tank[] = [
  { id: "m-tank", name: "M Tank", type: "gas", factor: 1.56 },
  { id: "n566lf", name: "N566LF", type: "lox", factor: 860 },
  { id: "n922ru", name: "N922RU", type: "lox", factor: 860 },
  { id: "n972ae", name: "N972AE", type: "gas", factor: 1.76 },
  { id: "portable-d", name: "Portable (D Tank)", type: "gas", factor: 0.16 },
];

/** Alphabetical by tail # / name, then id. Numeric so N566LF comes before N922RU. */
export function sortTanksAlphabetically(tanks: readonly Tank[]): Tank[] {
  return [...tanks].sort((a, b) => {
    const byName = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
    if (byName !== 0) return byName;
    return a.id.localeCompare(b.id);
  });
}

/** Live picker search. Matches tail # / name or gas / lox, and keeps the incoming order. */
export function filterTanks(tanks: readonly Tank[], query: string): Tank[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...tanks];
  return tanks.filter((tank) => {
    const type = tank.type === "lox" ? "lox" : "gas";
    return tank.name.toLowerCase().includes(needle) || type.includes(needle);
  });
}

export type DraftResult =
  | { ok: true; value: TankDraft }
  | { ok: false; error: string; status: number };

export function parseFactor(value: unknown): number | null {
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value.trim())
        : Number.NaN;
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return numeric;
}

/** Admin form values. Factor stays a string so a half-typed number is not coerced away. */
export type TankFormDraft = {
  name: string;
  type: TankType;
  factor: string;
};

/**
 * Fill any field the editor has not touched yet from the saved tank.
 * A one-field edit must not drop the other two, or Save stays disabled.
 */
export function resolveTankForm(stored: Partial<TankFormDraft> | undefined, tank: Tank): TankFormDraft {
  return {
    name: stored?.name ?? tank.name,
    type: stored?.type ?? tank.type,
    factor: stored?.factor ?? String(tank.factor),
  };
}

export function tankFormIsDirty(draft: TankFormDraft, tank: Tank): boolean {
  return (
    draft.name.trim() !== tank.name ||
    draft.type !== tank.type ||
    parseFactor(draft.factor) !== tank.factor
  );
}

export function tankFormCanSave(draft: TankFormDraft): boolean {
  const name = draft.name.trim();
  return name.length > 0 && name.length <= 48 && parseFactor(draft.factor) !== null;
}

const MAX_TANK_NAME = 48;

/**
 * Suggest a new tail # that keeps the source settings and stays within 48 characters.
 * "N972AE" becomes "N972AE Copy", then "N972AE Copy 2", and so on.
 */
export function nextCopyName(rawName: string, existingNames: readonly string[]): string {
  const taken = new Set(
    existingNames.map((name) => name.trim().toLowerCase()).filter((name) => name.length > 0),
  );
  const base = rawName.trim() || "Tank";
  for (let copy = 1; copy <= 99; copy += 1) {
    const suffix = copy === 1 ? " Copy" : ` Copy ${copy}`;
    const stem = base.slice(0, MAX_TANK_NAME - suffix.length).trimEnd() || "T";
    const candidate = `${stem}${suffix}`;
    if (candidate.length <= MAX_TANK_NAME && !taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${base.slice(0, MAX_TANK_NAME - 5).trimEnd() || "T"} Copy`.slice(0, MAX_TANK_NAME);
}

export function duplicateTankDraft(source: TankFormDraft, existingNames: readonly string[]): TankFormDraft {
  return {
    name: nextCopyName(source.name, existingNames),
    type: source.type,
    factor: source.factor,
  };
}

export function draftFromTank(tank: Pick<Tank, "name" | "type" | "factor">): TankFormDraft {
  return { name: tank.name, type: tank.type, factor: String(tank.factor) };
}

/** Replace only the saved card. Other unsaved drafts stay as the crew left them. */
export function rememberSavedTank(
  drafts: Record<string, TankFormDraft>,
  saved: Tank,
): Record<string, TankFormDraft> {
  return { ...drafts, [saved.id]: draftFromTank(saved) };
}

/** Add drafts for tanks that were not in the list before this create. */
export function rememberCreatedTanks(
  drafts: Record<string, TankFormDraft>,
  previousIds: readonly string[],
  tanks: readonly Tank[],
): Record<string, TankFormDraft> {
  const known = new Set(previousIds);
  const next = { ...drafts };
  for (const tank of tanks) {
    if (!known.has(tank.id)) next[tank.id] = draftFromTank(tank);
  }
  return next;
}

export function forgetRemovedTank(
  drafts: Record<string, TankFormDraft>,
  removedId: string,
): Record<string, TankFormDraft> {
  if (!(removedId in drafts)) return drafts;
  const next = { ...drafts };
  delete next[removedId];
  return next;
}

export type TankSave = {
  id: string;
  name: string;
  type: TankType;
  factor: number;
};

/** Dirty, valid cards, in list order. Invalid edits are left for the card-level error. */
export function dirtyTankSaves(
  tanks: readonly Tank[],
  drafts: Readonly<Record<string, Partial<TankFormDraft> | undefined>>,
): TankSave[] {
  const saves: TankSave[] = [];
  for (const tank of tanks) {
    const draft = resolveTankForm(drafts[tank.id], tank);
    if (!tankFormIsDirty(draft, tank) || !tankFormCanSave(draft)) continue;
    const factor = parseFactor(draft.factor);
    if (factor === null) continue;
    saves.push({ id: tank.id, name: draft.name.trim(), type: draft.type, factor });
  }
  return saves;
}

/**
 * Accepts only tail / tank name, tank type, and factor.
 * Any other property on the payload is ignored and never stored.
 */
/**
 * A partial admin payload keeps the saved fields it does not mention.
 * Creating a tank still goes through sanitizeTankDraft and must send all three.
 */
export function mergeTankPatch(existing: Pick<Tank, "name" | "type" | "factor">, input: unknown): unknown {
  if (!input || typeof input !== "object") return input;
  const body = input as Record<string, unknown>;
  return {
    name: "name" in body ? body.name : existing.name,
    type: "type" in body ? body.type : existing.type,
    factor: "factor" in body ? body.factor : existing.factor,
  };
}

export function sanitizeTankDraft(input: unknown): DraftResult {
  if (!input || typeof input !== "object") {
    return { ok: false, error: "Expected a tank object.", status: 400 };
  }
  const body = input as Record<string, unknown>;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 48) {
    return {
      ok: false,
      error: "Enter a tail # or tank name (1–48 characters).",
      status: 400,
    };
  }
  const typeRaw = typeof body.type === "string" ? body.type.trim().toLowerCase() : "";
  if (typeRaw !== "gas" && typeRaw !== "lox") {
    return { ok: false, error: "Tank type must be Gas or LOX.", status: 400 };
  }
  const factor = parseFactor(body.factor);
  if (factor === null) {
    return { ok: false, error: "Tank factor must be a positive number.", status: 400 };
  }
  const type: TankType = typeRaw;
  return { ok: true, value: { name, type, factor } };
}

export function coerceStoredTank(value: unknown): Tank | null {
  if (!value || typeof value !== "object") return null;
  const body = value as Record<string, unknown>;
  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id || id.length > 64 || !/^[a-z0-9-]+$/.test(id)) return null;
  const draft = sanitizeTankDraft({
    name: body.name,
    type: body.type,
    factor: body.factor,
  });
  if (!draft.ok) return null;
  return { id, ...draft.value };
}

export function parseTankList(value: unknown): Tank[] | null {
  if (!Array.isArray(value)) return null;
  const tanks: Tank[] = [];
  for (const item of value) {
    const tank = coerceStoredTank(item);
    if (tank) tanks.push(tank);
  }
  if (value.length > 0 && tanks.length === 0) return null;
  return tanks;
}

export function slugId(name: string, existing: readonly string[]): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "tank";
  const used = new Set(existing);
  let id = base;
  let n = 2;
  while (used.has(id)) id = `${base}-${n++}`;
  return id;
}
