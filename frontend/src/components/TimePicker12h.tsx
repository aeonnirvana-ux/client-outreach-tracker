import React from "react";

interface TimePicker12hProps {
  value: string; // "HH:MM" in 24h format, e.g. "09:00", "14:30"
  onChange: (next24h: string) => void;
  compact?: boolean;
  ariaLabel?: string;
}

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTE_STEPS = [
  "00",
  "05",
  "10",
  "15",
  "20",
  "25",
  "30",
  "35",
  "40",
  "45",
  "50",
  "55",
];

function parse24h(value: string): { hour12: number; minute: string; period: "AM" | "PM" } {
  const [hStr, mStr] = (value || "09:00").split(":");
  const h24 = Number(hStr);
  const mNum = Number(mStr);
  const safeH = Number.isNaN(h24) ? 9 : Math.max(0, Math.min(23, h24));
  const safeM = Number.isNaN(mNum) ? 0 : Math.max(0, Math.min(59, mNum));
  const period: "AM" | "PM" = safeH >= 12 ? "PM" : "AM";
  const hour12 = safeH % 12 === 0 ? 12 : safeH % 12;
  const minute = String(safeM).padStart(2, "0");
  return { hour12, minute, period };
}

function to24h(hour12: number, minute: string, period: "AM" | "PM"): string {
  let h24 = hour12 % 12;
  if (period === "PM") h24 += 12;
  return `${String(h24).padStart(2, "0")}:${minute}`;
}

export const TimePicker12h: React.FC<TimePicker12hProps> = ({
  value,
  onChange,
  compact = false,
  ariaLabel = "Scheduled time",
}) => {
  const { hour12, minute, period } = parse24h(value);

  const minuteOptions = MINUTE_STEPS.includes(minute)
    ? MINUTE_STEPS
    : [...MINUTE_STEPS, minute].sort();

  const padClass = compact ? "px-1.5 py-1 text-xs" : "px-2 py-1.5 text-xs";

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-0.5 shadow-sm focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20"
    >
      <select
        aria-label="Hour"
        value={hour12}
        onChange={(e) => onChange(to24h(Number(e.target.value), minute, period))}
        className={`cursor-pointer rounded-lg bg-transparent font-medium text-slate-900 focus:outline-none ${padClass}`}
      >
        {HOURS_12.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>

      <span className="text-xs font-semibold text-slate-400">:</span>

      <select
        aria-label="Minute"
        value={minute}
        onChange={(e) => onChange(to24h(hour12, e.target.value, period))}
        className={`cursor-pointer rounded-lg bg-transparent font-medium text-slate-900 focus:outline-none ${padClass}`}
      >
        {minuteOptions.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>

      <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
        {(["AM", "PM"] as const).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onChange(to24h(hour12, minute, p))}
            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
              period === p
                ? "bg-slate-900 text-white shadow-sm"
                : "text-slate-500 hover:text-slate-900"
            }`}
          >
            {p}
          </button>
        ))}
      </div>
    </div>
  );
};
