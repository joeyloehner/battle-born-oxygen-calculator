import type { Tank, TankDraft, TankType } from "./types";

/** Pre-loaded Battle Born Medevac fleet. Factors are cylinder constants, not formulas. */
export const DEFAULT_TANKS: readonly Tank[] = [
  { id: "n972ae", name: "N972AE", type: "gas", factor: 1.76 },
  { id: "n922ru", name: "N922RU", type: "lox", factor: 860 },
  { id: "n566lf", name: "N566LF", type: "lox", factor: 860 },
  { id: "portable-d", name: "Portable (D Tank)", type: "gas", factor: 0.16 },
  { id: "m-tank", name: "M Tank", type: "gas", factor: 1.56 },
];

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

/**
 * Accepts only tail / tank name, tank type, and factor.
 * Any other property on the payload is ignored and never stored.
 */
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
