import {
  dirtyTankSaves,
  duplicateTankDraft,
  forgetRemovedTank,
  parseFactor,
  rememberCreatedTanks,
  rememberSavedTank,
  resolveTankForm,
  tankFormCanSave,
  tankFormIsDirty,
  type TankFormDraft,
} from "@/lib/tanks";
import type { Tank, TankType } from "@/lib/types";
import { useEffect, useRef, useState, type FormEvent } from "react";

type Draft = TankFormDraft;

type AdminSheetProps = {
  tanks: Tank[];
  onClose: () => void;
  onUpdated: (tanks: Tank[]) => void;
};

function draftsFrom(tanks: Tank[]): Record<string, Draft> {
  return Object.fromEntries(
    tanks.map((tank) => [tank.id, { name: tank.name, type: tank.type, factor: String(tank.factor) }]),
  );
}

function stepFactor(raw: string, direction: 1 | -1): string {
  const current = Number(raw);
  const base = raw.trim() !== "" && Number.isFinite(current) ? current : 0;
  const cents = Math.round(base * 100);
  const delta = base >= 10 ? 100 : 1;
  const nextCents = Math.max(1, cents + direction * delta);
  const next = nextCents / 100;
  if (base >= 10) return String(nextCents / 100);
  return Number.isInteger(next) ? String(next) : next.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function factorNote(type: TankType, factorRaw: string): string | null {
  const factor = parseFactor(factorRaw);
  if (factor === null) return null;
  if (type === "lox" && factor < 20) {
    return "10 L aviation LOX uses factor 860 unless this bottle is different.";
  }
  if (type === "gas" && factor > 20) {
    return "Gas cylinder factors are usually small (for example 0.16, 1.56, 1.76).";
  }
  return null;
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error || "Could not save.";
  } catch {
    return "Could not save.";
  }
}

export function AdminSheet({ tanks, onClose, onUpdated }: AdminSheetProps) {
  const [phase, setPhase] = useState<"checking" | "locked" | "open">("checking");
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [creating, setCreating] = useState<Draft | null>(null);
  const [duplicateFrom, setDuplicateFrom] = useState<string | null>(null);
  const [duplicateRequest, setDuplicateRequest] = useState(0);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [cardError, setCardError] = useState<Record<string, string>>({});
  const [savedId, setSavedId] = useState<string | null>(null);
  const [saveAllNote, setSaveAllNote] = useState<string | null>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const newTankRef = useRef<HTMLFormElement>(null);
  const tanksRef = useRef(tanks);
  tanksRef.current = tanks;

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/session", { cache: "no-store", credentials: "include" })
      .then((response) => response.json())
      .then((body: { ok?: boolean }) => {
        if (cancelled) return;
        if (body.ok) {
          setDrafts(draftsFrom(tanksRef.current));
          setPhase("open");
        } else {
          setPhase("locked");
        }
      })
      .catch(() => {
        if (!cancelled) setPhase("locked");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (phase === "locked") pinRef.current?.focus();
  }, [phase]);

  useEffect(() => {
    if (duplicateRequest === 0) return;
    const form = newTankRef.current;
    form?.scrollIntoView({ behavior: "smooth", block: "start" });
    const input = form?.querySelector<HTMLInputElement>("#new-tank-name");
    input?.focus();
    input?.select();
  }, [duplicateRequest]);

  useEffect(() => {
    if (phase !== "open") return;
    setDrafts((current) => {
      let changed = false;
      const next = { ...current };
      for (const tank of tanks) {
        const existing = next[tank.id];
        if (
          !existing ||
          existing.name === undefined ||
          existing.type === undefined ||
          existing.factor === undefined
        ) {
          next[tank.id] = resolveTankForm(existing, tank);
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [phase, tanks]);

  async function unlock(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setPinError(null);
    try {
      const response = await fetch("/api/admin/session", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      if (!response.ok) {
        setPinError("Incorrect PIN.");
        return;
      }
      setDrafts(draftsFrom(tanks));
      setPin("");
      setPhase("open");
    } catch {
      setPinError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  async function lock() {
    await fetch("/api/admin/session", { method: "DELETE", credentials: "include" });
    setPhase("locked");
    setCreating(null);
    setConfirmId(null);
  }

  function duplicateTank(source: Draft) {
    const names = tanks.map((tank) => resolveTankForm(drafts[tank.id], tank).name);
    setCreating(duplicateTankDraft(source, names));
    setDuplicateFrom(source.name.trim() || "this tank");
    setConfirmId(null);
    setCardError((current) => ({ ...current, new: "" }));
    setDuplicateRequest((count) => count + 1);
  }

  function sessionExpired() {
    setPinError("Session expired — enter the PIN again.");
    setPhase("locked");
  }

  function updateDraft(id: string, patch: Partial<Draft>) {
    setDrafts((current) => {
      const tank = tanks.find((item) => item.id === id);
      if (!tank) return current;
      return { ...current, [id]: { ...resolveTankForm(current[id], tank), ...patch } };
    });
    setSavedId(null);
    setSaveAllNote(null);
    setConfirmId(null);
  }

  async function putTank(id: string, draft: Draft): Promise<{ ok: true; tank: Tank; tanks: Tank[] } | { ok: false; status: number; message: string }> {
    let response: Response;
    try {
      response = await fetch(`/api/tanks/${encodeURIComponent(id)}`, {
        method: "PUT",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: draft.name,
          type: draft.type,
          factor: parseFactor(draft.factor),
        }),
      });
    } catch {
      return { ok: false, status: 0, message: "Could not reach the server. Nothing was saved." };
    }
    if (response.status === 401) return { ok: false, status: 401, message: "" };
    if (!response.ok) return { ok: false, status: response.status, message: await readError(response) };
    let body: { tank?: Tank; tanks: Tank[] };
    try {
      body = (await response.json()) as { tank?: Tank; tanks: Tank[] };
    } catch {
      return { ok: false, status: 500, message: "Could not save." };
    }
    const saved = body.tank ?? body.tanks.find((item) => item.id === id);
    if (!saved) return { ok: false, status: 500, message: "Could not save." };
    return { ok: true, tank: saved, tanks: body.tanks };
  }

  async function saveTank(tank: Tank) {
    const draft = resolveTankForm(drafts[tank.id], tank);
    setBusy(true);
    setCardError((current) => ({ ...current, [tank.id]: "" }));
    setSaveAllNote(null);
    const result = await putTank(tank.id, draft);
    if (!result.ok) {
      if (result.status === 401) sessionExpired();
      else setCardError((current) => ({ ...current, [tank.id]: result.message }));
      setBusy(false);
      return;
    }
    onUpdated(result.tanks);
    setDrafts((current) => rememberSavedTank(current, result.tank));
    setSavedId(tank.id);
    setBusy(false);
  }

  async function saveAll() {
    const pending = dirtyTankSaves(tanks, drafts);
    if (pending.length === 0) return;
    setBusy(true);
    setSaveAllNote(null);
    setSavedId(null);
    try {
      for (const save of pending) {
        const result = await putTank(save.id, { name: save.name, type: save.type, factor: String(save.factor) });
        if (!result.ok) {
          if (result.status === 401) sessionExpired();
          else setCardError((current) => ({ ...current, [save.id]: result.message }));
          return;
        }
        onUpdated(result.tanks);
        setDrafts((current) => rememberSavedTank(current, result.tank));
      }
      setSaveAllNote("All changes saved.");
    } finally {
      setBusy(false);
    }
  }

  async function createTank(event: FormEvent) {
    event.preventDefault();
    if (!creating) return;
    setBusy(true);
    setCardError((current) => ({ ...current, new: "" }));
    try {
      const response = await fetch("/api/tanks", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: creating.name,
          type: creating.type,
          factor: parseFactor(creating.factor),
        }),
      });
      if (response.status === 401) {
        sessionExpired();
        return;
      }
      if (!response.ok) {
        const message = await readError(response);
        setCardError((current) => ({ ...current, new: message }));
        return;
      }
      const body = (await response.json()) as { tanks: Tank[] };
      const previousIds = tanks.map((tank) => tank.id);
      onUpdated(body.tanks);
      setDrafts((current) => rememberCreatedTanks(current, previousIds, body.tanks));
      setCreating(null);
      setDuplicateFrom(null);
    } catch {
      setCardError((current) => ({ ...current, new: "Could not reach the server. Nothing was saved." }));
    } finally {
      setBusy(false);
    }
  }

  async function removeTank(id: string) {
    if (confirmId !== id) {
      setConfirmId(id);
      return;
    }
    setBusy(true);
    setCardError((current) => ({ ...current, [id]: "" }));
    try {
      const response = await fetch(`/api/tanks/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (response.status === 401) {
        sessionExpired();
        return;
      }
      if (!response.ok) {
        const message = await readError(response);
        setCardError((current) => ({ ...current, [id]: message }));
        setConfirmId(null);
        return;
      }
      const body = (await response.json()) as { tanks: Tank[] };
      onUpdated(body.tanks);
      setDrafts((current) => forgetRemovedTank(current, id));
      setConfirmId(null);
    } catch {
      setCardError((current) => ({ ...current, [id]: "Could not reach the server. Nothing was deleted." }));
    } finally {
      setBusy(false);
    }
  }

  const unsavedCount = tanks.filter((tank) =>
    tankFormIsDirty(resolveTankForm(drafts[tank.id], tank), tank),
  ).length;

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        className="sheet admin-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-head">
          <div>
            <p className="eyebrow">Battle Born Medevac</p>
            <h2 id="admin-title">{phase === "open" ? "Fleet tanks" : "Admin"}</h2>
          </div>
          <div className="head-actions">
            {phase === "open" ? (
              <button type="button" className="text-btn" onClick={() => void lock()}>
                Lock
              </button>
            ) : null}
            <button type="button" className="text-btn" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        {phase === "open" && unsavedCount > 0 ? (
          <div className="save-all-bar">
            <button type="button" className="primary" disabled={busy} onClick={() => void saveAll()}>
              Save all changes ({unsavedCount})
            </button>
          </div>
        ) : null}

        {phase === "checking" ? <p className="hint">Checking access…</p> : null}

        {phase === "locked" ? (
          <form className="pin-form" onSubmit={(event) => void unlock(event)}>
            <p className="scope">Enter the crew admin PIN to edit the tank list.</p>
            <label htmlFor="admin-pin">PIN</label>
            <input
              ref={pinRef}
              id="admin-pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 12))}
            />
            {pinError ? (
              <p className="form-error" role="alert">
                {pinError}
              </p>
            ) : null}
            <button type="submit" className="primary" disabled={busy || pin.length === 0}>
              Unlock
            </button>
          </form>
        ) : null}

        {phase === "open" ? (
          <div className="fleet-editor">
            <p className="scope">
              Only the tail # / tank name, tank type, and tank factor can be changed. Flow formulas, the 200 PSI
              residual, and the 50% margin rule are fixed.
            </p>
            {saveAllNote ? <p className="saved">{saveAllNote}</p> : null}
            <button
              type="button"
              className="primary"
              onClick={() => {
                setCreating({ name: "", type: "gas", factor: "" });
                setDuplicateFrom(null);
                setConfirmId(null);
              }}
              disabled={creating !== null}
            >
              Add tank
            </button>

            {creating ? (
              <form
                ref={newTankRef}
                className="tank-editor is-new"
                onSubmit={(event) => void createTank(event)}
              >
                {duplicateFrom ? (
                  <p className="duplicate-note">
                    Duplicating {duplicateFrom} — edit tail # or settings and save.
                  </p>
                ) : null}
                <TankFields
                  idPrefix="new-tank"
                  draft={creating}
                  onChange={(patch) => setCreating((current) => (current ? { ...current, ...patch } : current))}
                />
                {cardError.new ? (
                  <p className="form-error" role="alert">
                    {cardError.new}
                  </p>
                ) : null}
                <div className="editor-actions">
                  <button type="submit" className="primary" disabled={busy || !tankFormCanSave(creating)}>
                    Save tank
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => {
                      setCreating(null);
                      setDuplicateFrom(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : null}

            {tanks.map((tank) => {
              const draft = resolveTankForm(drafts[tank.id], tank);
              const dirty = tankFormIsDirty(draft, tank);
              return (
                <form
                  key={tank.id}
                  className={dirty ? "tank-editor is-dirty" : "tank-editor"}
                  onSubmit={(event) => {
                    event.preventDefault();
                    void saveTank(tank);
                  }}
                >
                  {dirty ? <p className="unsaved-pill">Unsaved</p> : null}
                  <TankFields
                    idPrefix={tank.id}
                    draft={draft}
                    onChange={(patch) => updateDraft(tank.id, patch)}
                  />
                  {cardError[tank.id] ? (
                    <p className="form-error" role="alert">
                      {cardError[tank.id]}
                    </p>
                  ) : null}
                  {savedId === tank.id ? <p className="saved">Saved. Other devices will see this on refresh.</p> : null}
                  <div className="editor-actions three">
                    <button
                      type="submit"
                      className={dirty ? "primary" : "ghost"}
                      disabled={busy || !tankFormCanSave(draft)}
                    >
                      Save
                    </button>
                    <button type="button" className="ghost" onClick={() => duplicateTank(draft)} disabled={busy}>
                      Duplicate
                    </button>
                    <button
                      type="button"
                      className={confirmId === tank.id ? "danger solid" : "danger"}
                      onClick={() => void removeTank(tank.id)}
                      disabled={busy}
                    >
                      {confirmId === tank.id ? "Confirm delete" : "Delete"}
                    </button>
                  </div>
                </form>
              );
            })}
          </div>
        ) : null}
        <p className="admin-version">Admin v5</p>
      </div>
    </div>
  );
}

function TankFields({
  idPrefix,
  draft,
  onChange,
}: {
  idPrefix: string;
  draft: Draft;
  onChange: (patch: Partial<Draft>) => void;
}) {
  const note = factorNote(draft.type, draft.factor);
  return (
    <div className="tank-fields">
      <label htmlFor={`${idPrefix}-name`}>Tail # / Tank Name</label>
      <input
        id={`${idPrefix}-name`}
        value={draft.name}
        maxLength={48}
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        onChange={(event) => onChange({ name: event.target.value })}
      />

      <p id={`${idPrefix}-type-label`} className="field-label">
        Tank Type
      </p>
      <div className="segment" role="group" aria-labelledby={`${idPrefix}-type-label`}>
        <button
          type="button"
          className={draft.type === "gas" ? "is-on" : ""}
          aria-pressed={draft.type === "gas"}
          onClick={() => onChange({ type: "gas" })}
        >
          Gas
        </button>
        <button
          type="button"
          className={draft.type === "lox" ? "is-on" : ""}
          aria-pressed={draft.type === "lox"}
          onClick={() => onChange({ type: "lox" })}
        >
          LOX
        </button>
      </div>

      <label htmlFor={`${idPrefix}-factor`}>Tank Factor</label>
      <div className="stepper factor-stepper">
        <button type="button" className="step" aria-label="Decrease tank factor" onClick={() => onChange({ factor: stepFactor(draft.factor, -1) })}>
          −
        </button>
        <input
          id={`${idPrefix}-factor`}
          inputMode="decimal"
          autoComplete="off"
          value={draft.factor}
          onChange={(event) => onChange({ factor: event.target.value.replace(/[^0-9.]/g, "") })}
        />
        <button type="button" className="step" aria-label="Increase tank factor" onClick={() => onChange({ factor: stepFactor(draft.factor, 1) })}>
          +
        </button>
      </div>
      {note ? <p className="hint warn-text">{note}</p> : null}
    </div>
  );
}
