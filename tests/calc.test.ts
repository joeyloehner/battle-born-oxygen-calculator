import { describe, expect, it } from "vitest";
import {
  assessMargin,
  calculate,
  effectiveFlow,
  formatHoursMinutes,
  formatMeasurement,
  formatMinutes,
  gasMinutes,
  loxMinutes,
  parseDecimal,
  usablePsi,
} from "../lib/calc";

const DASH = "—";

describe("effective flow", () => {
  it("uses Flow = ((ExpMinVol * Vleak) + ExpMinVol) * FiO2", () => {
    expect(effectiveFlow(10, 0.5, 1)).toBe(15);
    expect(effectiveFlow(15, 0, 1)).toBe(15);
    expect(effectiveFlow(8, 0.3, 0.6)).toBeCloseTo((8 * 0.3 + 8) * 0.6, 10);
    expect(effectiveFlow(12, 0.2, 0.5)).toBeCloseTo((12 * 0.2 + 12) * 0.5, 10);
  });

  it("rejects blank, zero, or non-finite inputs instead of dividing by zero", () => {
    expect(effectiveFlow(0, 0, 1)).toBeNull();
    expect(effectiveFlow(15, 0, 0)).toBeNull();
    expect(effectiveFlow(-5, 0, 1)).toBeNull();
    expect(effectiveFlow(15, -0.1, 1)).toBeNull();
    expect(effectiveFlow(Number.NaN, 0, 1)).toBeNull();
    expect(effectiveFlow(Number.POSITIVE_INFINITY, 0, 1)).toBeNull();
  });
});

describe("gas tanks", () => {
  it("subtracts the 200 PSI safe residual and clamps at zero", () => {
    expect(usablePsi(2200)).toBe(2000);
    expect(usablePsi(2000)).toBe(1800);
    expect(usablePsi(201)).toBe(1);
    expect(usablePsi(200)).toBe(0);
    expect(usablePsi(199)).toBe(0);
    expect(usablePsi(50)).toBe(0);
    expect(usablePsi(0)).toBe(0);
    expect(usablePsi(-1)).toBeNull();
  });

  it("computes minutes from usable PSI and never goes negative", () => {
    expect(gasMinutes(2000, 1.76, 15)).toBeCloseTo((1800 * 1.76) / 15, 8);
    expect(gasMinutes(200, 1.76, 15)).toBe(0);
    expect(gasMinutes(50, 0.16, 15)).toBe(0);
    expect(gasMinutes(0, 1.56, 10)).toBe(0);
    expect(gasMinutes(10, 860, 15)).toBe(0);
    expect(gasMinutes(2000, 1.76, 0)).toBeNull();
    expect(gasMinutes(Number.NaN, 1.76, 15)).toBeNull();
  });
});

describe("LOX tanks", () => {
  it("matches the Essex 10L table at factor 860 with no 200 PSI subtraction", () => {
    const flow = effectiveFlow(15, 0, 1);
    expect(flow).toBe(15);

    const full = loxMinutes(10, 860, flow!);
    const partial = loxMinutes(2.6, 860, flow!);
    expect(full).toBeCloseTo((10 * 860) / 15, 8);
    expect(partial).toBeCloseTo((2.6 * 860) / 15, 8);
    expect(formatMinutes(full)).toBe("573");
    expect(formatMinutes(partial)).toBe("149");
    expect(formatHoursMinutes(full)).toBe("9h 33m");
    expect(formatHoursMinutes(partial)).toBe("2h 29m");

    const fullResult = calculate({
      expMinVol: 15,
      vleak: 0,
      fio2: 1,
      quantity: 10,
      flightMinutes: null,
      tank: { type: "lox", factor: 860 },
    });
    expect(fullResult.flowText).toBe("15");
    expect(fullResult.minutesText).toBe("573");
    expect(fullResult.hoursText).toBe("9h 33m");
    expect(fullResult.usableOxygenText).toBe("8600");
    expect(fullResult.usablePsiText).toBeNull();

    const partialResult = calculate({
      expMinVol: 15,
      vleak: 0,
      fio2: 1,
      quantity: 2.6,
      flightMinutes: 120,
      tank: { type: "lox", factor: 860 },
    });
    expect(partialResult.minutesText).toBe("149");
    expect(partialResult.hoursText).toBe("2h 29m");
    expect(partialResult.margin.state).toBe("nogo");
    expect(partialResult.margin.requiredMinutes).toBe(180);
    expect(partialResult.margin.availableMinutes).toBe(149);
  });

  it("does not apply the gas residual to liters", () => {
    expect(loxMinutes(10, 860, 15)).toBeGreaterThan(500);
    expect(gasMinutes(10, 860, 15)).toBe(0);
  });
});

describe("50% margin", () => {
  it("requires flight time × 1.5 and uses the displayed whole minutes", () => {
    expect(assessMargin(90, 60)).toMatchObject({ state: "go", availableMinutes: 90, requiredMinutes: 90 });
    expect(assessMargin(89, 60).state).toBe("nogo");
    expect(assessMargin(120, 60).state).toBe("go");
    expect(assessMargin(80, 60)).toMatchObject({ state: "nogo", requiredMinutes: 90 });
    expect(assessMargin(89.6, 60).state).toBe("go");
    expect(assessMargin(89.4, 60).state).toBe("nogo");
    expect(assessMargin(0, 30).state).toBe("nogo");
    expect(assessMargin(null, 60).state).toBe("blocked");
    expect(assessMargin(100, null).state).toBe("hidden");
    expect(assessMargin(100, 0).state).toBe("hidden");
    expect(assessMargin(100, -5).state).toBe("hidden");
  });

  it("flags a gas tank that cannot cover a 60-minute flight", () => {
    const result = calculate({
      expMinVol: 15,
      vleak: 0,
      fio2: 1,
      quantity: 2000,
      flightMinutes: 60,
      tank: { type: "gas", factor: 1.76 },
    });
    expect(result.usablePsi).toBe(1800);
    expect(result.usableOxygen).toBeCloseTo(3168, 5);
    expect(result.usableOxygenText).toBe("3168");
    expect(result.minutesText).toBe("211");
    expect(result.hoursText).toBe("3h 31m");
    expect(result.flowText).toBe("15");
    expect(result.usablePsiText).toBe("1800");
    expect(result.margin.state).toBe("go");
    expect(result.margin.requiredMinutes).toBe(90);
  });
});

describe("display safety", () => {
  it("never renders NaN, Infinity, or ErrDiv0", () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, null]) {
      expect(formatMinutes(value)).toBe(DASH);
      expect(formatHoursMinutes(value)).toBe(DASH);
      expect(formatMeasurement(value)).toBe(DASH);
    }

    const empty = calculate({
      expMinVol: null,
      vleak: null,
      fio2: null,
      quantity: null,
      flightMinutes: null,
      tank: null,
    });
    const divided = calculate({
      expMinVol: 15,
      vleak: 0,
      fio2: 0,
      quantity: 2000,
      flightMinutes: 60,
      tank: { type: "gas", factor: 1.76 },
    });
    for (const result of [empty, divided]) {
      for (const text of [
        result.minutesText,
        result.hoursText,
        result.flowText,
        result.usableOxygenText,
        result.usablePsiText ?? "",
      ]) {
        expect(text).not.toMatch(/NaN|Infinity|ErrDiv0/);
      }
    }
    expect(empty.minutesText).toBe(DASH);
    expect(divided.minutesText).toBe(DASH);
    expect(divided.flowText).toBe(DASH);
    expect(divided.margin.state).toBe("blocked");
  });

  it("keeps a trailing decimal incomplete until the crew finishes typing", () => {
    expect(parseDecimal("")).toBeNull();
    expect(parseDecimal("0.")).toBeNull();
    expect(parseDecimal("15.")).toBeNull();
    expect(parseDecimal(".")).toBeNull();
    expect(parseDecimal("1.2.3")).toBeNull();
    expect(parseDecimal("abc")).toBeNull();
    expect(parseDecimal("15")).toBe(15);
    expect(parseDecimal("0.3")).toBe(0.3);
    expect(parseDecimal(".5")).toBe(0.5);
    expect(parseDecimal("2.6")).toBe(2.6);
  });

  it("warns on percent-style FiO2 without changing the formula", () => {
    const result = calculate({
      expMinVol: 15,
      vleak: 0,
      fio2: 60,
      quantity: 2000,
      flightMinutes: null,
      tank: { type: "gas", factor: 1.76 },
    });
    expect(result.flow).toBe(900);
    expect(result.warnings.some((warning) => warning.includes("0.6"))).toBe(true);
  });

  it("warns when a gas gauge is at or below the residual", () => {
    const result = calculate({
      expMinVol: 15,
      vleak: 0,
      fio2: 1,
      quantity: 150,
      flightMinutes: 30,
      tank: { type: "gas", factor: 1.76 },
    });
    expect(result.minutes).toBe(0);
    expect(result.minutesText).toBe("0");
    expect(result.margin.state).toBe("nogo");
    expect(result.warnings.some((warning) => warning.includes("200 PSI"))).toBe(true);
  });
});
