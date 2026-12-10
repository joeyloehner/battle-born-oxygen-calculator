import { parseDecimal } from "@/lib/calc";

type Preset = { label: string; value: string };

type NumberFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  step: number;
  presets?: Preset[];
  hint?: string;
};

function stepDecimals(step: number): number {
  const text = String(step);
  const dot = text.indexOf(".");
  return dot === -1 ? 0 : text.length - dot - 1;
}

function bump(value: string, step: number, direction: 1 | -1): string | null {
  const current = parseDecimal(value);
  if (current === null && direction < 0) return null;
  const digits = stepDecimals(step);
  const factor = 10 ** digits;
  const base = current ?? 0;
  const next = Math.max(0, Math.round((base + direction * step) * factor) / factor);
  if (digits === 0) return String(next);
  return next.toFixed(digits).replace(/\.?0+$/, "");
}

function cleanTyped(raw: string): string {
  const withoutCommas = raw.replace(/,/g, "");
  const cleaned = withoutCommas.replace(/[^0-9.]/g, "");
  const [whole, ...rest] = cleaned.split(".");
  if (rest.length === 0) return whole ?? "";
  return `${whole}.${rest.join("")}`;
}

function presetActive(value: string, preset: string): boolean {
  const left = parseDecimal(value);
  const right = parseDecimal(preset);
  return left !== null && right !== null && left === right;
}

export function NumberField({ id, label, value, onChange, step, presets, hint }: NumberFieldProps) {
  return (
    <div className="field">
      <div className="field-row">
        <label htmlFor={id}>{label}</label>
        <div className="stepper">
          <button
            type="button"
            className="step"
            onClick={() => {
              const next = bump(value, step, -1);
              if (next !== null) onChange(next);
            }}
            aria-label={`Decrease ${label}`}
          >
            −
          </button>
          <input
            id={id}
            value={value}
            inputMode="decimal"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            maxLength={10}
            onChange={(event) => onChange(cleanTyped(event.target.value))}
          />
          <button
            type="button"
            className="step"
            onClick={() => {
              const next = bump(value, step, 1);
              if (next !== null) onChange(next);
            }}
            aria-label={`Increase ${label}`}
          >
            +
          </button>
        </div>
      </div>
      {presets ? (
        <div className="chips" role="group" aria-label={`${label} presets`}>
          {presets.map((preset) => (
            <button
              key={preset.value}
              type="button"
              className={presetActive(value, preset.value) ? "chip is-on" : "chip"}
              aria-pressed={presetActive(value, preset.value)}
              onClick={() => onChange(preset.value)}
            >
              {preset.label}
            </button>
          ))}
        </div>
      ) : null}
      {hint ? <p className={value.trim() === "" ? "hint" : "hint hint-done"}>{hint}</p> : null}
    </div>
  );
}
