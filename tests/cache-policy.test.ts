import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

describe("cache policy", () => {
  it("does not let the CDN store the app shell or service worker", async () => {
    const rules = await nextConfig.headers?.();
    const home = rules?.find((rule) => rule.source === "/");
    const worker = rules?.find((rule) => rule.source === "/sw.js");
    expect(home?.headers).toContainEqual({
      key: "Cache-Control",
      value: "no-store, no-cache, must-revalidate",
    });
    expect(worker?.headers).toContainEqual({
      key: "Cache-Control",
      value: "no-store, no-cache, must-revalidate",
    });
  });

  it("renders the home page dynamically", () => {
    const source = fs.readFileSync(path.join(process.cwd(), "app/page.tsx"), "utf8");
    expect(source).toContain('export const dynamic = "force-dynamic"');
  });

  it("replaces the old service worker and skips cached admin responses", () => {
    const worker = fs.readFileSync(path.join(process.cwd(), "public/sw.js"), "utf8");
    expect(worker).toContain('const CACHE = "bbm-oxygen-v6"');
    expect(worker).not.toContain("bbm-oxygen-v1");
    expect(worker).not.toContain("bbm-oxygen-v2");
    expect(worker).not.toContain("bbm-oxygen-v3");
    expect(worker).not.toContain("bbm-oxygen-v4");
    expect(worker).not.toContain("bbm-oxygen-v5");
    expect(worker).toContain('url.pathname.startsWith("/api/admin/")');
    expect(worker).toContain('cache: "no-store"');

    const register = fs.readFileSync(path.join(process.cwd(), "app/register-sw.tsx"), "utf8");
    expect(register).toContain('updateViaCache: "none"');
    expect(register).toContain("registration.update()");
    expect(register).toContain("controllerchange");
    expect(register).toContain("hadController");
  });
});
