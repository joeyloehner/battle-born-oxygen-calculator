# Battle Born Medevac — Oxygen Usage

Mobile flight-oxygen calculator for Battle Born Medevac crews. Open the shared link on a phone, or install it from the browser with **Add to Home Screen**.

## Run

```bash
npm install
npm test
npm run dev
```

Production:

```bash
npm run build
npm start
```

The app serves on port 3000. Fleet edits are stored in `data/tanks.json`. That directory must be writable so a change on one phone shows up for the rest of the crew. If the API cannot be reached, the phone falls back to the last saved list, then to the standard fleet.

Set a PIN before sharing the admin lock with a wider group:

```bash
ADMIN_PIN=1911 npm start
```

`1911` is the default when `ADMIN_PIN` is unset. See `.env.example`.

## Calculations

These formulas are fixed in `lib/calc.ts` and covered by unit tests. They are not editable in Admin.

```text
Flow (L/min) = ((ExpMinVol * Vleak) + ExpMinVol) * FiO2
Usable PSI   = max(0, Gauge PSI − 200)
Gas minutes  = (Usable PSI * Factor) / Flow
LOX minutes  = (LOX liters * Factor) / Flow
```

LOX does not subtract 200 PSI. The 10 L bottles on the fleet use factor `860` (liters of gas per liter of liquid). A blank or invalid entry shows `—` instead of `NaN`, `Infinity`, or a divide-by-zero error. Duration is rounded to the nearest minute. That same whole-minute value is what the margin check uses, so the banner matches the readout.

Optional planned flight time uses the 50% rule: required minutes = flight time × 1.5. The banner is **GO (≥ 50% Margin)** or **NO-GO — CALL AOC (< 50% Margin)**.

## Fleet

| Tank | Type | Factor |
| --- | --- | --- |
| N972AE | Gas | 1.76 |
| N922RU | LOX | 860 |
| N566LF | LOX | 860 |
| Portable (D Tank) | Gas | 0.16 |
| M Tank | Gas | 1.56 |

## Admin

The lock in the header opens a PIN gate. After unlock, the only fields are **Tail # / Tank Name**, **Tank Type** (`Gas` or `LOX`), and **Tank Factor**, plus add and delete. Saving writes through `POST`, `PUT`, and `DELETE` on `/api/tanks`.

## Install on a phone

1. Open the shared link in Safari or Chrome.
2. Use **Add to Home Screen** (Safari Share sheet, or Chrome menu).
3. Launch **O2 Usage**. After one online visit, the page shell and logo stay available offline. Tank edits still need the server.
