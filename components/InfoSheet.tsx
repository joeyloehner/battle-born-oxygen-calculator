import { useEffect, useRef } from "react";

const GUIDANCE: { title: string; body: string }[] = [
  {
    title: "Tank",
    body: "Select the correct tail # or portable tank.",
  },
  {
    title: "ExpMinVol / Flow",
    body: "On vent, enter the ExpMinVol value. On NRB or nasal cannula, enter LPM flow (e.g., 15) and set Vleak = 0, FiO2 = 1.0.",
  },
  {
    title: "Vleak",
    body: "Enter to the nearest tenth (e.g., 26% leak = 0.3).",
  },
  {
    title: "FiO2",
    body: "Enter as decimal (e.g., 60% = 0.6). Non-vent (NRB/NC) must use 1.0 (100%).",
  },
  {
    title: "PSI or LOX (L)",
    body: "For gas tanks, enter gauge PSI (the app automatically subtracts the 200 PSI safe residual). For 10L LOX tanks, enter remaining liters to the nearest tenth (e.g., 2.6 L).",
  },
  {
    title: "50% Margin Policy",
    body: "Recalculate if settings change significantly or a large leak develops. Do not take a patient on their current settings without at least a 50% margin (e.g., a 60-minute flight requires at least 90 minutes of oxygen). If less than 50% margin, call AOC.",
  },
];

export function InfoSheet({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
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

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        className="sheet info-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="info-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-grip" aria-hidden="true" />
        <div className="sheet-head">
          <div>
            <p className="eyebrow">Battle Born Medevac</p>
            <h2 id="info-title">Crew instructions</h2>
          </div>
          <button ref={closeRef} type="button" className="text-btn" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="guidance">
          {GUIDANCE.map((item) => (
            <section key={item.title}>
              <h3>{item.title}</h3>
              <p>
                {item.title === "50% Margin Policy" ? (
                  <>
                    Recalculate if settings change significantly or a large leak develops. Do not take a
                    patient on their current settings without at least a <strong>50% margin</strong> (e.g., a
                    60-minute flight requires at least 90 minutes of oxygen). If less than 50% margin,{" "}
                    <strong>call AOC</strong>.
                  </>
                ) : (
                  item.body
                )}
              </p>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
