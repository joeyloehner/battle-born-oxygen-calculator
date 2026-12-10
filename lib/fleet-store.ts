import fs from "node:fs";
import path from "node:path";
import { DEFAULT_TANKS, coerceStoredTank, mergeTankPatch, sanitizeTankDraft, slugId, sortTanksAlphabetically } from "./tanks";
import type { Tank } from "./types";

export type FleetSource = "file" | "default" | "fallback";

export type FleetSnapshot = {
  tanks: Tank[];
  source: FleetSource;
};

export type StoreSuccess = { ok: true; tank?: Tank; tanks: Tank[] };
export type StoreFailure = { ok: false; error: string; status: number };
export type StoreResult = StoreSuccess | StoreFailure;

let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(work: () => T): Promise<T> {
  const run = queue.then(work, work);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function fleetFilePath(): string {
  return process.env.TANKS_FILE || path.join(process.cwd(), "data", "tanks.json");
}

function cloneDefaults(): Tank[] {
  return sortTanksAlphabetically(DEFAULT_TANKS.map((tank) => ({ ...tank })));
}

function writeFleetSync(tanks: Tank[]): Tank[] {
  const sorted = sortTanksAlphabetically(tanks);
  const file = fleetFilePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const clean = sorted.map((tank) => ({
    id: tank.id,
    name: tank.name,
    type: tank.type,
    factor: tank.factor,
  }));
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify({ tanks: clean }, null, 2)}\n`);
  fs.renameSync(tmp, file);
  return sorted;
}

function readFleetSync(): FleetSnapshot {
  const file = fleetFilePath();
  try {
    if (!fs.existsSync(file)) {
      const tanks = cloneDefaults();
      try {
        writeFleetSync(tanks);
        return { tanks, source: "default" };
      } catch (error) {
        console.error("Could not save the tank list.", fleetFilePath(), error);
        return { tanks, source: "fallback" };
      }
    }
    const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { tanks?: unknown }).tanks)) {
      return { tanks: cloneDefaults(), source: "fallback" };
    }
    const raw = (parsed as { tanks: unknown[] }).tanks;
    const tanks: Tank[] = [];
    for (const item of raw) {
      const tank = coerceStoredTank(item);
      if (tank) tanks.push(tank);
    }
    if (raw.length > 0 && tanks.length === 0) {
      return { tanks: cloneDefaults(), source: "fallback" };
    }
    return { tanks: sortTanksAlphabetically(tanks), source: "file" };
  } catch (error) {
    console.error("Could not read the tank list.", fleetFilePath(), error);
    return { tanks: cloneDefaults(), source: "fallback" };
  }
}

function writableFleet(): FleetSnapshot | StoreFailure {
  const fleet = readFleetSync();
  if (fleet.source === "fallback") {
    return { ok: false, error: "Tank list file is unreadable.", status: 500 };
  }
  return fleet;
}

export function listTanks(): Promise<FleetSnapshot> {
  return enqueue(() => readFleetSync());
}

export function addTank(input: unknown): Promise<StoreResult> {
  return enqueue(() => {
    const draft = sanitizeTankDraft(input);
    if (!draft.ok) return draft;
    const fleet = writableFleet();
    if ("ok" in fleet) return fleet;
    const tanks = fleet.tanks.map((tank) => ({ ...tank }));
    if (tanks.some((tank) => tank.name.toLowerCase() === draft.value.name.toLowerCase())) {
      return { ok: false, error: "A tank with that name already exists.", status: 409 };
    }
    const tank: Tank = {
      id: slugId(draft.value.name, tanks.map((item) => item.id)),
      ...draft.value,
    };
    tanks.push(tank);
    try {
      const saved = writeFleetSync(tanks);
      return { ok: true, tank, tanks: saved };
    } catch (error) {
      console.error("Could not save the tank list.", fleetFilePath(), error);
      return { ok: false, error: "Could not save the tank list.", status: 500 };
    }
  });
}

export function updateTank(id: string, input: unknown): Promise<StoreResult> {
  return enqueue(() => {
    const fleet = writableFleet();
    if ("ok" in fleet) return fleet;
    const tanks = fleet.tanks.map((tank) => ({ ...tank }));
    const index = tanks.findIndex((tank) => tank.id === id);
    if (index < 0) return { ok: false, error: "Tank not found.", status: 404 };
    const draft = sanitizeTankDraft(mergeTankPatch(tanks[index], input));
    if (!draft.ok) return draft;
    const duplicate = tanks.some(
      (tank, itemIndex) =>
        itemIndex !== index && tank.name.toLowerCase() === draft.value.name.toLowerCase(),
    );
    if (duplicate) {
      return { ok: false, error: "A tank with that name already exists.", status: 409 };
    }
    const tank: Tank = { id, ...draft.value };
    tanks[index] = tank;
    try {
      const saved = writeFleetSync(tanks);
      return { ok: true, tank, tanks: saved };
    } catch (error) {
      console.error("Could not save the tank list.", fleetFilePath(), error);
      return { ok: false, error: "Could not save the tank list.", status: 500 };
    }
  });
}

export function deleteTank(id: string): Promise<StoreResult> {
  return enqueue(() => {
    const fleet = writableFleet();
    if ("ok" in fleet) return fleet;
    const tanks = fleet.tanks.map((tank) => ({ ...tank }));
    const next = tanks.filter((tank) => tank.id !== id);
    if (next.length === tanks.length) {
      return { ok: false, error: "Tank not found.", status: 404 };
    }
    try {
      const saved = writeFleetSync(next);
      return { ok: true, tanks: saved };
    } catch (error) {
      console.error("Could not save the tank list.", fleetFilePath(), error);
      return { ok: false, error: "Could not save the tank list.", status: 500 };
    }
  });
}
