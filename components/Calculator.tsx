import { calculate, formatMeasurement, parseDecimal } from "@/lib/calc";
import { filterTanks } from "@/lib/tanks";
import type { Tank, TankType } from "@/lib/types";
import { useEffect, useRef, useState } from "react";
import { NumberField } from "./NumberField";

const VLEAK_PRESETS = [
  { label: "0", value: "0" },
  { label: "0.1", value: "0.1" },
  { label: "0.2", value: "0.2" },
  { label: "0.3", value: "0.3" },
  { label: "0.5", value: "0.5" },
];

const FIO2_PRESETS = [
  { label: "0.21", value: "0.21" },
  { label: "0.4", value: "0.4" },
  { label: "0.6", value: "0.6" },
  { label: "0.8", value: "0.8" },
  { label: "1.0", value: "1.0" },
];

function typeLabel(type: TankType): string {
  return type === "lox" ? "LOX" : "Gas";
}

export function Calculator({ tanks }: { tanks: Tank[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [expMinVol, setExpMinVol] = useState("");
  const [vleak, setVleak] = useState("");
  const [fio2, setFio2] = useState("");
  const [quantity, setQuantity] = useState("");
  const [flight, setFlight] = useState("");
  const [unitNote, setUnitNote] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [tankQuery, setTankQuery] = useState("");
  const previousType = useRef<TankType | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedId(sessionStorage.getItem("bbm-tank"));
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (selectedId && tanks.some((tank) => tank.id === selectedId)) return;
    setSelectedId(tanks[0]?.id ?? null);
  }, [ready, selectedId, tanks]);

  useEffect(() => {
    if (selectedId) sessionStorage.setItem("bbm-tank", selectedId);
  }, [selectedId]);

  useEffect(() => {
    if (!pickerOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    pickerRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setPickerOpen(false);
        setTankQuery("");
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [pickerOpen]);

  const selected = tanks.find((tank) => tank.id === selectedId) ?? null;

  useEffect(() => {
    if (!selected) return;
    if (previousType.current && previousType.current !== selected.type) {
      setQuantity("");
      setUnitNote("Quantity cleared because the tank units changed.");
    }
    previousType.current = selected.type;
  }, [selected]);

  const flightValue = parseDecimal(flight);
  const result = calculate({
    expMinVol: parseDecimal(expMinVol),
    vleak: parseDecimal(vleak),
    fio2: parseDecimal(fio2),
    quantity: parseDecimal(quantity),
    flightMinutes: flight.trim() === "" ? null : flightValue,
    tank: selected ? { type: selected.type, factor: selected.factor } : null,
  });

  function closePicker() {
    setPickerOpen(false);
    setTankQuery("");
  }

  function chooseTank(id: string) {
    setSelectedId(id);
    closePicker();
  }

  function clearInputs() {
    setExpMinVol("");
    setVleak("");
    setFio2("");
    setQuantity("");
    setFlight("");
    setUnitNote(null);
  }

  const matches = filterTanks(tanks, tankQuery);

  return (
    <>
    <div className="deck">
      <section className="card tank-card" aria-labelledby="tank-heading">
        <h2 id="tank-heading">Tank</h2>
        {tanks.length === 0 ? (
          <p className="hint">No tanks are configured. Open Admin to add one.</p>
        ) : (
          <button
            type="button"
            className="tank-select"
            aria-haspopup="dialog"
            aria-expanded={pickerOpen}
            aria-controls="tank-picker"
            onClick={() => setPickerOpen(true)}
          >
            <span className="tank-select-copy">
              <span className="tank-select-name">{selected?.name ?? "Select a tank"}</span>
              <span className="tank-select-meta">
                {selected
                  ? `${typeLabel(selected.type)} · ${formatMeasurement(selected.factor, 2)}`
                  : "No tank selected"}
              </span>
            </span>
            <span className="tank-select-action">
              Change
              <span className="tank-select-chevron" aria-hidden="true">
                ▾
              </span>
            </span>
          </button>
        )}
      </section>

      <form
        className="card input-card"
        onSubmit={(event) => event.preventDefault()}
        aria-label="Oxygen inputs"
      >
        <div className="input-head">
          <h2>Inputs</h2>
          <button type="button" className="ghost clear" onClick={clearInputs}>
            Clear
          </button>
        </div>
        <NumberField
          id="exp-min-vol"
          label="ExpMinVol"
          value={expMinVol}
          onChange={setExpMinVol}
          step={1}
          hint="Vent: expired minute volume. NRB or cannula: enter the LPM flow."
        />
        <NumberField
          id="vleak"
          label="Vleak"
          value={vleak}
          onChange={setVleak}
          step={0.1}
          presets={VLEAK_PRESETS}
          hint="Nearest tenth. 26% leak = 0.3. NRB or cannula: 0."
        />
        <NumberField
          id="fio2"
          label="FiO2"
          value={fio2}
          onChange={setFio2}
          step={0.05}
          presets={FIO2_PRESETS}
          hint="Decimal. 60% = 0.6. NRB or cannula: 1.0."
        />
        <NumberField
          id="quantity"
          label={selected?.type === "lox" ? "LOX (L)" : "Gauge PSI"}
          value={quantity}
          onChange={(value) => {
            setQuantity(value);
            setUnitNote(null);
          }}
          step={selected?.type === "lox" ? 0.1 : 100}
          hint={
            selected?.type === "lox"
              ? "Remaining liters to the nearest tenth. LOX does not subtract 200 PSI."
              : "Gauge PSI. Usable PSI = gauge − 200."
          }
        />
        {unitNote ? <p className="hint warn-text">{unitNote}</p> : null}
        <NumberField
          id="flight-time"
          label="Planned Flight Time (min)"
          value={flight}
          onChange={setFlight}
          step={5}
          hint="Optional. Required oxygen is flight time × 1.5."
        />
      </form>

      <section className="card result-card" aria-labelledby="duration-heading">
        <p className="kicker">
          {selected ? `${selected.name} · ${typeLabel(selected.type)}` : "No tank selected"}
        </p>
        <h2 id="duration-heading" className="sr-only">
          Duration in minutes
        </h2>
        <div className="duration" aria-live="polite">
          <span className="duration-value">{result.minutesText}</span>
          <span className="duration-unit">min</span>
        </div>
        <p className="hours">{result.hoursText}</p>
        <div className="banners">
          {result.warnings.map((warning) => (
            <div key={warning} className="banner amber" role="status">
              <strong>{warning}</strong>
            </div>
          ))}
          {result.margin.state === "go" ? (
            <div className="banner go" role="status">
              <strong>GO (≥ 50% Margin)</strong>
              <span>
                Available {result.margin.availableMinutes} min · Required{" "}
                {formatMeasurement(result.margin.requiredMinutes, 1)} min
              </span>
            </div>
          ) : null}
          {result.margin.state === "nogo" ? (
            <div className="banner nogo" role="alert">
              <strong>NO-GO — CALL AOC (&lt; 50% Margin)</strong>
              <span>
                Available {result.margin.availableMinutes} min · Required{" "}
                {formatMeasurement(result.margin.requiredMinutes, 1)} min
              </span>
            </div>
          ) : null}
          {result.margin.state === "blocked" ? (
            <div className="banner amber" role="status">
              <strong>Margin not checked</strong>
              <span>Enter the oxygen quantity and a valid flow first.</span>
            </div>
          ) : null}
        </div>
        <dl className="stats">
          <div>
            <dt>Effective Flow (L/min)</dt>
            <dd>{result.flowText}</dd>
          </div>
          <div>
            <dt>Usable Oxygen (L)</dt>
            <dd>{result.usableOxygenText}</dd>
          </div>
          {result.usablePsiText !== null ? (
            <div>
              <dt>Usable PSI = Gauge − 200</dt>
              <dd>{result.usablePsiText}</dd>
            </div>
          ) : null}
        </dl>
      </section>
    </div>
    {pickerOpen ? (
      <div className="backdrop" onClick={closePicker}>
        <div
          ref={pickerRef}
          id="tank-picker"
          className="sheet tank-sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tank-picker-title"
          tabIndex={-1}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="sheet-grip" aria-hidden="true" />
          <div className="sheet-head">
            <div>
              <p className="eyebrow">Battle Born Medevac</p>
              <h2 id="tank-picker-title">Select Aircraft / Tank</h2>
            </div>
            <button type="button" className="text-btn" onClick={closePicker}>
              Close
            </button>
          </div>
          <div className="tank-search">
            <input
              id="tank-search"
              value={tankQuery}
              placeholder="Search tail # or tank…"
              aria-label="Search tail # or tank"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
              onChange={(event) => setTankQuery(event.target.value)}
            />
            {tankQuery ? (
              <button type="button" className="text-btn tank-search-clear" aria-label="Clear search" onClick={() => setTankQuery("")}>
                ×
              </button>
            ) : null}
          </div>
          <div className="tank-list" role="listbox" aria-label="Aircraft and tanks">
            {matches.length === 0 ? (
              <p className="hint tank-empty">No matching tanks</p>
            ) : (
              matches.map((tank) => {
                const on = tank.id === selected?.id;
                return (
                  <button
                    key={tank.id}
                    type="button"
                    role="option"
                    aria-selected={on}
                    className={on ? "tank-option is-on" : "tank-option"}
                    onClick={() => chooseTank(tank.id)}
                  >
                    <span className="tank-option-name">{tank.name}</span>
                    <span className="tank-option-meta">
                      {typeLabel(tank.type)} · {formatMeasurement(tank.factor, 2)}
                      {on ? (
                        <span className="tank-check" aria-hidden="true">
                          ✓
                        </span>
                      ) : null}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    ) : null}
    </>
  );
}
