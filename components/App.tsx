"use client";

import { DEFAULT_TANKS, parseTankList, sortTanksAlphabetically } from "@/lib/tanks";
import type { Tank } from "@/lib/types";
import { useCallback, useEffect, useState } from "react";
import { AdminSheet } from "./AdminSheet";
import { Calculator } from "./Calculator";
import { InfoSheet } from "./InfoSheet";

const STORAGE_KEY = "bbm-tanks";

type Sheet = "info" | "admin" | null;

function readCache(): Tank[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = parseTankList(JSON.parse(raw) as unknown);
    return parsed ? sortTanksAlphabetically(parsed) : null;
  } catch {
    return null;
  }
}

export function App() {
  const [tanks, setTanks] = useState<Tank[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [logoFailed, setLogoFailed] = useState(false);

  const apply = useCallback((next: Tank[], message: string | null) => {
    const sorted = sortTanksAlphabetically(next);
    setTanks(sorted);
    setNotice(message);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
    } catch {
      /* Private mode can block storage. The in-memory list still works. */
    }
  }, []);

  const reload = useCallback(async () => {
    try {
      const response = await fetch("/api/tanks", { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as { tanks?: unknown; source?: string };
      const parsed = parseTankList(body.tanks);
      if (!parsed) throw new Error("invalid");
      apply(
        parsed,
        body.source === "fallback" ? "Tank file unreadable. Showing the standard fleet." : null,
      );
    } catch {
      const cached = readCache();
      if (cached) apply(cached, "Offline. Showing the last saved tank list.");
      else apply(sortTanksAlphabetically(DEFAULT_TANKS), "Offline. Showing the standard fleet.");
    }
  }, [apply]);

  useEffect(() => {
    void reload();
    function onVisible() {
      if (document.visibilityState === "visible") void reload();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [reload]);

  return (
    <>
      <a className="skip" href="#calculator">
        Skip to calculator
      </a>
      <header className="brand-bar">
        <div className="brand-mark">
          {logoFailed ? (
            <span className="logo-fallback">Battle Born Medevac</span>
          ) : (
            <img
              src="/brand/logo.png"
              alt="Battle Born Medevac"
              className="logo"
              onError={() => setLogoFailed(true)}
            />
          )}
        </div>
        <div className="brand-actions">
          <button type="button" className="icon-btn" onClick={() => setSheet("info")}>
            Info
          </button>
          <button type="button" className="icon-btn" aria-label="Admin" onClick={() => setSheet("admin")}>
            <LockIcon />
          </button>
        </div>
      </header>

      <main id="calculator" className="wrap">
        <div className="page-title">
          <h1>Oxygen Usage</h1>
          <p>Flight oxygen duration</p>
        </div>
        {notice ? (
          <div className="banner amber page-banner" role="status">
            <strong>{notice}</strong>
          </div>
        ) : null}
        {tanks === null ? (
          <p className="loading">Loading tank list…</p>
        ) : (
          <Calculator tanks={tanks} />
        )}
      </main>

      {sheet === "info" ? <InfoSheet onClose={() => setSheet(null)} /> : null}
      {sheet === "admin" ? (
        <AdminSheet
          tanks={tanks ?? []}
          onClose={() => setSheet(null)}
          onUpdated={(next) => apply(next, null)}
        />
      ) : null}
    </>
  );
}

function LockIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none">
      <rect x="5" y="10" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M8 10V7.5a4 4 0 0 1 8 0V10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
