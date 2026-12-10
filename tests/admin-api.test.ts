import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE as logout, GET as session, POST as login } from "../app/api/admin/session/route";
import { DELETE, PUT } from "../app/api/tanks/[id]/route";
import { GET, POST } from "../app/api/tanks/route";
import { fleetFilePath } from "../lib/fleet-store";
import {
  DEFAULT_TANKS,
  dirtyTankSaves,
  duplicateTankDraft,
  forgetRemovedTank,
  nextCopyName,
  filterTanks,
  sortTanksAlphabetically,
  rememberCreatedTanks,
  rememberSavedTank,
  resolveTankForm,
  sanitizeTankDraft,
  tankFormCanSave,
  tankFormIsDirty,
  type TankFormDraft,
} from "../lib/tanks";

let directory = "";
const originalPin = process.env.ADMIN_PIN;
const originalFile = process.env.TANKS_FILE;
const originalSecret = process.env.ADMIN_SECRET;

function jsonRequest(url: string, method: string, body?: unknown, cookie?: string): Request {
  return new Request(url, {
    method,
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function adminCookie(): Promise<string> {
  const response = await login(jsonRequest("http://localhost/api/admin/session", "POST", { pin: "1911" }));
  expect(response.status).toBe(200);
  const setCookie = response.headers.get("set-cookie") ?? "";
  return setCookie.split(";")[0] ?? "";
}

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "bbm-o2-"));
  process.env.TANKS_FILE = path.join(directory, "tanks.json");
  process.env.ADMIN_PIN = "1911";
  delete process.env.ADMIN_SECRET;
});

afterEach(() => {
  fs.rmSync(directory, { recursive: true, force: true });
  if (originalPin === undefined) delete process.env.ADMIN_PIN;
  else process.env.ADMIN_PIN = originalPin;
  if (originalFile === undefined) delete process.env.TANKS_FILE;
  else process.env.TANKS_FILE = originalFile;
  if (originalSecret === undefined) delete process.env.ADMIN_SECRET;
  else process.env.ADMIN_SECRET = originalSecret;
});

describe("fleet seed", () => {
  it("ships the Battle Born tank table", () => {
    expect(DEFAULT_TANKS.map(({ id, name, type, factor }) => ({ id, name, type, factor }))).toEqual([
      { id: "m-tank", name: "M Tank", type: "gas", factor: 1.56 },
      { id: "n566lf", name: "N566LF", type: "lox", factor: 860 },
      { id: "n922ru", name: "N922RU", type: "lox", factor: 860 },
      { id: "n972ae", name: "N972AE", type: "gas", factor: 1.76 },
      { id: "portable-d", name: "Portable (D Tank)", type: "gas", factor: 0.16 },
    ]);
    expect(sortTanksAlphabetically(DEFAULT_TANKS).map((tank) => tank.id)).toEqual(
      DEFAULT_TANKS.map((tank) => tank.id),
    );
  });

  it("keeps only name, type, and factor on a draft", () => {
    const result = sanitizeTankDraft({
      name: "  N123BB  ",
      type: "LOX",
      factor: "860",
      formula: "((ExpMinVol * Vleak) + ExpMinVol) * FiO2",
      margin: 1.5,
      residualPsi: 200,
    });
    expect(result).toEqual({
      ok: true,
      value: { name: "N123BB", type: "lox", factor: 860 },
    });
  });
});

describe("alphabetical order", () => {
  it("sorts case-insensitively, with natural tail numbers and an id tiebreak", () => {
    const sorted = sortTanksAlphabetically([
      { id: "z", name: "n972AE", type: "gas", factor: 1 },
      { id: "m2", name: "M Tank", type: "gas", factor: 1 },
      { id: "m1", name: "m tank", type: "gas", factor: 1 },
      { id: "a", name: "N566LF", type: "lox", factor: 860 },
      { id: "c", name: "N922RU", type: "lox", factor: 860 },
    ]);
    expect(sorted.map((tank) => tank.id)).toEqual(["m1", "m2", "a", "c", "z"]);
    expect(sorted.map((tank) => tank.name)).toEqual(["m tank", "M Tank", "N566LF", "N922RU", "n972AE"]);
  });

  it("filters the picker by tail number or gas/lox without changing order", () => {
    expect(filterTanks(DEFAULT_TANKS, "  ").map((tank) => tank.id)).toEqual(DEFAULT_TANKS.map((tank) => tank.id));
    expect(filterTanks(DEFAULT_TANKS, "n92").map((tank) => tank.name)).toEqual(["N922RU"]);
    expect(filterTanks(DEFAULT_TANKS, "LOX").map((tank) => tank.name)).toEqual(["N566LF", "N922RU"]);
    expect(filterTanks(DEFAULT_TANKS, "portable").map((tank) => tank.name)).toEqual(["Portable (D Tank)"]);
    expect(filterTanks(DEFAULT_TANKS, "zzzz")).toEqual([]);
  });
});

describe("admin form", () => {
  const tank = DEFAULT_TANKS.find((item) => item.id === "n972ae")!;

  it("enables save when only the tail number changed", () => {
    const draft = resolveTankForm({ name: "N972AF" }, tank);
    expect(draft).toEqual({ name: "N972AF", type: "gas", factor: "1.76" });
    expect(tankFormIsDirty(draft, tank)).toBe(true);
    expect(tankFormCanSave(draft)).toBe(true);
  });

  it("enables save when only the type or only the factor changed", () => {
    const typeOnly = resolveTankForm({ type: "lox" }, tank);
    const factorOnly = resolveTankForm({ factor: "2" }, tank);
    expect(tankFormIsDirty(typeOnly, tank)).toBe(true);
    expect(tankFormCanSave(typeOnly)).toBe(true);
    expect(typeOnly.factor).toBe("1.76");
    expect(tankFormIsDirty(factorOnly, tank)).toBe(true);
    expect(tankFormCanSave(factorOnly)).toBe(true);
    expect(factorOnly.name).toBe("N972AE");
  });

  it("allows saving a valid tank even when nothing has changed", () => {
    const draft = resolveTankForm(undefined, tank);
    expect(tankFormIsDirty(draft, tank)).toBe(false);
    expect(tankFormCanSave(draft)).toBe(true);
  });

  it("builds a duplicate draft with a unique tail number", () => {
    expect(duplicateTankDraft({ name: "N972AE", type: "lox", factor: "860" }, ["N972AE"])).toEqual({
      name: "N972AE Copy",
      type: "lox",
      factor: "860",
    });
    expect(nextCopyName("N972AE", ["N972AE", "n972ae copy"])).toBe("N972AE Copy 2");
    expect(nextCopyName("N972AE", ["N972AE Copy", "N972AE Copy 2"])).toBe("N972AE Copy 3");
  });

  it("keeps duplicate tail numbers within 48 characters", () => {
    const long = "N".repeat(48);
    const first = nextCopyName(long, []);
    const second = nextCopyName(long, [first]);
    expect(first.length).toBeLessThanOrEqual(48);
    expect(first.endsWith(" Copy")).toBe(true);
    expect(second.length).toBeLessThanOrEqual(48);
    expect(second.endsWith(" Copy 2")).toBe(true);
    expect(second.toLowerCase()).not.toBe(first.toLowerCase());
  });

  it("keeps other cards' unsaved drafts when one tank is saved, created, or deleted", () => {
    const drafts: Record<string, TankFormDraft> = {
      n972ae: { name: "N111AA", type: "gas", factor: "1.76" },
      n922ru: { name: "N222BB", type: "lox", factor: "860" },
      "m-tank": { name: "M Tank", type: "gas", factor: "1.56" },
    };
    const afterSave = rememberSavedTank(drafts, {
      id: "n972ae",
      name: "N111AA",
      type: "gas",
      factor: 1.76,
    });
    expect(afterSave.n972ae).toEqual({ name: "N111AA", type: "gas", factor: "1.76" });
    expect(afterSave.n922ru).toEqual(drafts.n922ru);
    expect(afterSave["m-tank"]).toEqual(drafts["m-tank"]);

    const afterCreate = rememberCreatedTanks(afterSave, ["n972ae", "n922ru", "m-tank"], [
      ...DEFAULT_TANKS,
      { id: "n999zz", name: "N999ZZ", type: "gas", factor: 1.2 },
    ]);
    expect(afterCreate.n922ru.name).toBe("N222BB");
    expect(afterCreate.n999zz).toEqual({ name: "N999ZZ", type: "gas", factor: "1.2" });

    const afterDelete = forgetRemovedTank(afterCreate, "m-tank");
    expect(afterDelete["m-tank"]).toBeUndefined();
    expect(afterDelete.n922ru).toEqual(drafts.n922ru);
    expect(afterDelete.n972ae.name).toBe("N111AA");
  });

  it("lists every dirty tank for save-all and skips clean cards", () => {
    const drafts: Record<string, TankFormDraft> = {
      n972ae: { name: "N111AA", type: "gas", factor: "1.76" },
      n922ru: { name: "N222BB", type: "gas", factor: "900" },
      "n566lf": { name: "N566LF", type: "lox", factor: "860" },
    };
    expect(dirtyTankSaves(DEFAULT_TANKS, drafts)).toEqual([
      { id: "n922ru", name: "N222BB", type: "gas", factor: 900 },
      { id: "n972ae", name: "N111AA", type: "gas", factor: 1.76 },
    ]);
  });
});

describe("admin API", () => {
  it("lists the seeded fleet without authentication", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(body.source).toBe("default");
    expect(body.tanks).toHaveLength(5);
    expect(body.tanks.map((tank: { name: string }) => tank.name)).toEqual([
      "M Tank",
      "N566LF",
      "N922RU",
      "N972AE",
      "Portable (D Tank)",
    ]);
    expect(body.tanks.find((tank: { name: string }) => tank.name === "N922RU")).toMatchObject({
      type: "lox",
      factor: 860,
    });
    expect(fs.existsSync(fleetFilePath())).toBe(true);
  });

  it("keeps alphabetical order after a tank is added and renamed", async () => {
    const cookie = await adminCookie();
    const created = await POST(
      jsonRequest("http://localhost/api/tanks", "POST", { name: "Aardvark", type: "gas", factor: 1.1 }, cookie),
    );
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    const createdNames = createdBody.tanks.map((tank: { name: string }) => tank.name);
    expect(createdNames[0]).toBe("Aardvark");
    expect(createdNames).toEqual(sortTanksAlphabetically(createdBody.tanks).map((tank) => tank.name));
    expect(createdNames.indexOf("N566LF")).toBeLessThan(createdNames.indexOf("N922RU"));
    expect(createdNames.indexOf("N922RU")).toBeLessThan(createdNames.indexOf("N972AE"));

    const updated = await PUT(
      jsonRequest("http://localhost/api/tanks/n566lf", "PUT", { name: "Zebra" }, cookie),
      { params: Promise.resolve({ id: "n566lf" }) },
    );
    expect(updated.status).toBe(200);
    const names = (await updated.json()).tanks.map((tank: { name: string }) => tank.name);
    expect(names.at(-1)).toBe("Zebra");
    expect(names.indexOf("N922RU")).toBeLessThan(names.indexOf("N972AE"));
    const stored = JSON.parse(fs.readFileSync(fleetFilePath(), "utf8")) as { tanks: { name: string }[] };
    expect(stored.tanks.map((tank) => tank.name)).toEqual(names);
  });

  it("rejects tank edits until the PIN is accepted", async () => {
    const denied = await POST(jsonRequest("http://localhost/api/tanks", "POST", {
      name: "Spare",
      type: "gas",
      factor: 0.16,
    }));
    expect(denied.status).toBe(401);

    const wrong = await login(jsonRequest("http://localhost/api/admin/session", "POST", { pin: "0000" }));
    expect(wrong.status).toBe(401);

    const cookie = await adminCookie();
    const who = await session(jsonRequest("http://localhost/api/admin/session", "GET", undefined, cookie));
    expect(await who.json()).toEqual({ ok: true });

    const anonymous = await session(jsonRequest("http://localhost/api/admin/session", "GET"));
    expect(await anonymous.json()).toEqual({ ok: false });
  });

  it("creates, updates, and deletes tanks and drops fields outside name, type, and factor", async () => {
    const cookie = await adminCookie();
    const created = await POST(
      jsonRequest(
        "http://localhost/api/tanks",
        "POST",
        {
          name: "Spare E",
          type: "gas",
          factor: 0.28,
          formula: "nope",
          margin: 2,
          residualPsi: 0,
        },
        cookie,
      ),
    );
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.tank).toMatchObject({ name: "Spare E", type: "gas", factor: 0.28 });
    expect(createdBody.tank.formula).toBeUndefined();
    expect(createdBody.tanks).toHaveLength(6);

    const stored = JSON.parse(fs.readFileSync(fleetFilePath(), "utf8")) as { tanks: Record<string, unknown>[] };
    const spare = stored.tanks.find((tank) => tank.name === "Spare E");
    expect(Object.keys(spare ?? {}).sort()).toEqual(["factor", "id", "name", "type"]);

    const id = createdBody.tank.id as string;
    const updated = await PUT(
      jsonRequest(
        `http://localhost/api/tanks/${id}`,
        "PUT",
        { name: "Spare LOX", type: "lox", factor: 860, formula: "still nope" },
        cookie,
      ),
      { params: Promise.resolve({ id }) },
    );
    expect(updated.status).toBe(200);
    const updatedBody = await updated.json();
    expect(updatedBody.tank).toEqual({ id, name: "Spare LOX", type: "lox", factor: 860 });

    const invalid = await PUT(
      jsonRequest(`http://localhost/api/tanks/${id}`, "PUT", { name: "Spare LOX", type: "liquid", factor: 860 }, cookie),
      { params: Promise.resolve({ id }) },
    );
    expect(invalid.status).toBe(400);

    const badFactor = await PUT(
      jsonRequest(`http://localhost/api/tanks/${id}`, "PUT", { name: "Spare LOX", type: "lox", factor: 0 }, cookie),
      { params: Promise.resolve({ id }) },
    );
    expect(badFactor.status).toBe(400);

    const duplicate = await POST(
      jsonRequest("http://localhost/api/tanks", "POST", { name: "n972ae", type: "gas", factor: 1.76 }, cookie),
    );
    expect(duplicate.status).toBe(409);

    const removed = await DELETE(jsonRequest(`http://localhost/api/tanks/${id}`, "DELETE", undefined, cookie), {
      params: Promise.resolve({ id }),
    });
    expect(removed.status).toBe(200);
    const removedBody = await removed.json();
    expect(removedBody.tanks.find((tank: { id: string }) => tank.id === id)).toBeUndefined();
    expect(removedBody.tanks).toHaveLength(5);

    const missing = await DELETE(jsonRequest(`http://localhost/api/tanks/${id}`, "DELETE", undefined, cookie), {
      params: Promise.resolve({ id }),
    });
    expect(missing.status).toBe(404);

    const unauthenticated = await DELETE(jsonRequest(`http://localhost/api/tanks/n972ae`, "DELETE"), {
      params: Promise.resolve({ id: "n972ae" }),
    });
    expect(unauthenticated.status).toBe(401);
  });

  it("logs a successful tank save", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      const cookie = await adminCookie();
      const updated = await PUT(
        jsonRequest("http://localhost/api/tanks/n972ae", "PUT", { name: "N972AF" }, cookie),
        { params: Promise.resolve({ id: "n972ae" }) },
      );
      expect(updated.status).toBe(200);
      expect(info).toHaveBeenCalledWith("Tank updated.", {
        id: "n972ae",
        name: "N972AF",
        type: "gas",
        factor: 1.76,
      });
    } finally {
      info.mockRestore();
    }
  });

  it("updates only a tank tail number and leaves type and factor in place", async () => {
    const cookie = await adminCookie();
    const nameOnly = await PUT(
      jsonRequest("http://localhost/api/tanks/n972ae", "PUT", { name: "N972AF" }, cookie),
      { params: Promise.resolve({ id: "n972ae" }) },
    );
    expect(nameOnly.status).toBe(200);
    const renamed = await nameOnly.json();
    expect(renamed.tank).toEqual({ id: "n972ae", name: "N972AF", type: "gas", factor: 1.76 });

    const typeOnly = await PUT(
      jsonRequest("http://localhost/api/tanks/n922ru", "PUT", { type: "gas" }, cookie),
      { params: Promise.resolve({ id: "n922ru" }) },
    );
    expect(typeOnly.status).toBe(200);
    expect((await typeOnly.json()).tank).toEqual({ id: "n922ru", name: "N922RU", type: "gas", factor: 860 });

    const factorOnly = await PUT(
      jsonRequest("http://localhost/api/tanks/portable-d", "PUT", { factor: 0.2 }, cookie),
      { params: Promise.resolve({ id: "portable-d" }) },
    );
    expect(factorOnly.status).toBe(200);
    expect((await factorOnly.json()).tank).toEqual({
      id: "portable-d",
      name: "Portable (D Tank)",
      type: "gas",
      factor: 0.2,
    });

    const stored = JSON.parse(fs.readFileSync(fleetFilePath(), "utf8")) as {
      tanks: { id: string; name: string; type: string; factor: number }[];
    };
    expect(stored.tanks.find((item) => item.id === "n972ae")).toEqual({
      id: "n972ae",
      name: "N972AF",
      type: "gas",
      factor: 1.76,
    });
  });

  it("honors ADMIN_PIN when it is set", async () => {
    process.env.ADMIN_PIN = "4242";
    const denied = await login(jsonRequest("http://localhost/api/admin/session", "POST", { pin: "1911" }));
    expect(denied.status).toBe(401);
    const allowed = await login(jsonRequest("http://localhost/api/admin/session", "POST", { pin: "4242" }));
    expect(allowed.status).toBe(200);
    const cookie = (allowed.headers.get("set-cookie") ?? "").split(";")[0];
    const created = await POST(
      jsonRequest("http://localhost/api/tanks", "POST", { name: "Night Ship", type: "gas", factor: 1.5 }, cookie),
    );
    expect(created.status).toBe(201);
    const signedOut = await logout();
    expect(signedOut.headers.get("set-cookie") ?? "").toMatch(/Max-Age=0/);
  });
});
