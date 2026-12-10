import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DELETE as logout, GET as session, POST as login } from "../app/api/admin/session/route";
import { DELETE, PUT } from "../app/api/tanks/[id]/route";
import { GET, POST } from "../app/api/tanks/route";
import { fleetFilePath } from "../lib/fleet-store";
import { DEFAULT_TANKS, sanitizeTankDraft } from "../lib/tanks";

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
      { id: "n972ae", name: "N972AE", type: "gas", factor: 1.76 },
      { id: "n922ru", name: "N922RU", type: "lox", factor: 860 },
      { id: "n566lf", name: "N566LF", type: "lox", factor: 860 },
      { id: "portable-d", name: "Portable (D Tank)", type: "gas", factor: 0.16 },
      { id: "m-tank", name: "M Tank", type: "gas", factor: 1.56 },
    ]);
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

describe("admin API", () => {
  it("lists the seeded fleet without authentication", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(body.source).toBe("default");
    expect(body.tanks).toHaveLength(5);
    expect(body.tanks[1]).toMatchObject({ name: "N922RU", type: "lox", factor: 860 });
    expect(fs.existsSync(fleetFilePath())).toBe(true);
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
