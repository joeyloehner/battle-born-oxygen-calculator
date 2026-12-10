import type { TankType } from "./types";

/**
 * Fixed flight-oxygen formulas. The admin panel cannot change these.
 *
 * Flow (L/min) = ((ExpMinVol * Vleak) + ExpMinVol) * FiO2
 * Gas usable PSI = max(0, GaugePSI - 200)
 * Gas minutes = (UsablePSI * Factor) / Flow
 * LOX minutes = (LOXLiters * Factor) / Flow
 *
 * Duration is rounded to the nearest minute for the readout and the
 * 50% margin check, so the banner matches the number on screen.
 * Required minutes = PlannedFlightTime * 1.5.
 */

const DASH = "—";

export type MarginState = "hidden" | "blocked" | "go" | "nogo";

export type MarginAssessment = {
  state: MarginState;
  availableMinutes: number | null;
  requiredMinutes: number | null;
};

export type CalculationInput = {
  expMinVol: number | null;
  vleak: number | null;
  fio2: number | null;
  quantity: number | null;
  flightMinutes: number | null;
  tank: { type: TankType; factor: number } | null;
};

export type Calculation = {
  flow: number | null;
  minutes: number | null;
  minutesText: string;
  hoursText: string;
  flowText: string;
  usableOxygen: number | null;
  usableOxygenText: string;
  usablePsi: number | null;
  usablePsiText: string | null;
  margin: MarginAssessment;
  warnings: string[];
};

function isFiniteNumber(value: number): boolean {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositive(value: number): boolean {
  return isFiniteNumber(value) && value > 0;
}

/** Blank or half-typed values ("", "0.", "15.") stay null so the readout does not flash a wrong answer. */
export function parseDecimal(raw: string): number | null {
  const text = raw.trim();
  if (!/^(?:\d+|\d+\.\d+|\.\d+)$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  return value;
}

export function effectiveFlow(expMinVol: number, vleak: number, fio2: number): number | null {
  if (!isPositive(expMinVol) || !isFiniteNumber(vleak) || vleak < 0 || !isPositive(fio2)) {
    return null;
  }
  const flow = (expMinVol * vleak + expMinVol) * fio2;
  if (!Number.isFinite(flow) || flow <= 0) return null;
  return flow;
}

export function usablePsi(gaugePsi: number): number | null {
  if (!isFiniteNumber(gaugePsi) || gaugePsi < 0) return null;
  return Math.max(0, gaugePsi - 200);
}

export function gasMinutes(gaugePsi: number, factor: number, flow: number): number | null {
  const usable = usablePsi(gaugePsi);
  if (usable === null || !isPositive(factor) || !isPositive(flow)) return null;
  const minutes = (usable * factor) / flow;
  if (!Number.isFinite(minutes)) return null;
  return minutes;
}

export function loxMinutes(liters: number, factor: number, flow: number): number | null {
  if (!isFiniteNumber(liters) || liters < 0 || !isPositive(factor) || !isPositive(flow)) {
    return null;
  }
  const minutes = (liters * factor) / flow;
  if (!Number.isFinite(minutes)) return null;
  return minutes;
}

/** Nearest whole minute shown to the crew. Null when the duration is not a real non-negative number. */
export function displayedMinutes(minutes: number | null): number | null {
  if (minutes === null || !Number.isFinite(minutes) || minutes < 0) return null;
  const rounded = Math.round(minutes);
  if (!Number.isFinite(rounded) || rounded > 1_000_000_000) return null;
  return rounded;
}

export function formatMinutes(minutes: number | null): string {
  const shown = displayedMinutes(minutes);
  if (shown === null) return DASH;
  return String(shown);
}

export function formatHoursMinutes(minutes: number | null): string {
  const shown = displayedMinutes(minutes);
  if (shown === null) return DASH;
  const hours = Math.floor(shown / 60);
  const mins = shown % 60;
  return `${hours}h ${mins}m`;
}

export function formatMeasurement(value: number | null, maxDigits = 2): string {
  if (value === null || !Number.isFinite(value)) return DASH;
  if (Math.abs(value) > 1_000_000_000) return DASH;
  const factor = 10 ** maxDigits;
  const rounded = Math.round(value * factor) / factor;
  if (!Number.isFinite(rounded)) return DASH;
  let text = rounded.toFixed(maxDigits);
  if (text.includes("e") || text.includes("E")) return DASH;
  if (text.includes(".")) {
    text = text.replace(/0+$/, "").replace(/\.$/, "");
  }
  if (text === "-0") return "0";
  return text;
}

export function assessMargin(
  durationMinutes: number | null,
  flightMinutes: number | null,
): MarginAssessment {
  const availableMinutes = displayedMinutes(durationMinutes);
  if (flightMinutes === null || !isFiniteNumber(flightMinutes) || flightMinutes <= 0) {
    return { state: "hidden", availableMinutes, requiredMinutes: null };
  }
  const requiredMinutes = flightMinutes * 1.5;
  if (!Number.isFinite(requiredMinutes)) {
    return { state: "blocked", availableMinutes, requiredMinutes: null };
  }
  if (availableMinutes === null) {
    return { state: "blocked", availableMinutes: null, requiredMinutes };
  }
  return {
    state: availableMinutes >= requiredMinutes ? "go" : "nogo",
    availableMinutes,
    requiredMinutes,
  };
}

function warningsFor(input: CalculationInput, usable: number | null): string[] {
  const warnings: string[] = [];
  if (input.fio2 !== null && input.fio2 > 1.001) {
    warnings.push("FiO2 is a decimal. 60% is 0.6, not 60.");
  }
  if (input.vleak !== null && input.vleak > 1.001) {
    warnings.push("Vleak is a decimal ratio. A 26% leak is 0.3.");
  }
  if (input.tank?.type === "lox" && input.quantity !== null && input.quantity > 10) {
    warnings.push("10 L LOX bottles hold 10 liters. Recheck the quantity.");
  }
  if (input.tank?.type === "gas" && input.quantity !== null && usable === 0) {
    warnings.push("Gauge is at or below the 200 PSI safe residual. Usable oxygen is 0.");
  }
  return warnings;
}

export function calculate(input: CalculationInput): Calculation {
  const tank = input.tank;
  const flow =
    input.expMinVol === null || input.vleak === null || input.fio2 === null
      ? null
      : effectiveFlow(input.expMinVol, input.vleak, input.fio2);

  let minutes: number | null = null;
  let usableOxygen: number | null = null;
  let usable: number | null = null;

  if (tank && flow !== null && input.quantity !== null && isPositive(tank.factor)) {
    if (tank.type === "gas") {
      usable = usablePsi(input.quantity);
      if (usable !== null) {
        minutes = gasMinutes(input.quantity, tank.factor, flow);
        const liters = usable * tank.factor;
        usableOxygen = Number.isFinite(liters) ? liters : null;
      }
    } else {
      minutes = loxMinutes(input.quantity, tank.factor, flow);
      const liters = input.quantity * tank.factor;
      usableOxygen = Number.isFinite(liters) ? liters : null;
    }
  }

  const gasSelected = tank?.type === "gas";
  return {
    flow,
    minutes,
    minutesText: formatMinutes(minutes),
    hoursText: formatHoursMinutes(minutes),
    flowText: formatMeasurement(flow, 2),
    usableOxygen,
    usableOxygenText: formatMeasurement(usableOxygen, 1),
    usablePsi: gasSelected ? usable : null,
    usablePsiText: gasSelected ? formatMeasurement(usable, 1) : null,
    margin: assessMargin(minutes, input.flightMinutes),
    warnings: warningsFor(input, usable),
  };
}
