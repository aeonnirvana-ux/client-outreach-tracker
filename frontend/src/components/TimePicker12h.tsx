import React, { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

interface TimePicker12hProps {
  value: string; // "HH:MM" in 24h format, e.g. "09:00", "14:30"
  onChange: (next24h: string) => void;
  compact?: boolean;
  ariaLabel?: string;
}

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTE_PRESETS = [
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

function parse24h(value: string): {
  hour12: number;
  minute: string;
  period: "AM" | "PM";
} {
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
  const mNum = Math.max(0, Math.min(59, Number(minute) || 0));
  return `${String(h24).padStart(2, "0")}:${String(mNum).padStart(2, "0")}`;
}

export const TimePicker12h: React.FC<TimePicker12hProps> = ({
  value,
  onChange,
  compact = false,
  ariaLabel = "Scheduled time",
}) => {
  const { hour12, minute, period } = parse24h(value);
  const [minuteDraft, setMinuteDraft] = useState<string>(minute);
  const [showPresets, setShowPresets] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMinuteDraft(minute);
  }, [minute]);

  useEffect(() => {
    if (!showPresets) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setShowPresets(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showPresets]);

  const commitMinute = (raw: string) => {
    const digits = raw.replace(/\D/g, "");
    if (!digits) {
      setMinuteDraft(minute);
      return;
    }
    const clamped = Math.max(0, Math.min(59, Number(digits)));
    const padded = String(clamped).padStart(2, "0");
    setMinuteDraft(padded);
    onChange(to24h(hour12, padded, period));
  };

  const padClass = compact ? "px-1.5 py-1 text-xs" : "px-2 py-1.5 text-xs";

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={ariaLabel}
      className="relative inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-0.5 shadow-sm focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20"
    >
      {/* Hour 1-12 */}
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

      {/* Minute: type any exact value (e.g. 03, 04, 17) OR pick 5-min preset */}
      <div className="relative inline-flex items-center">
        <input
          type="text"
          inputMode="numeric"
          aria-label="Minute (type 00-59 or pick preset)"
          maxLength={2}
          value={minuteDraft}
          onFocus={(e) => {
            e.target.select();
            setShowPresets(true);
          }}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "").slice(0, 2);
            setMinuteDraft(digits);
            if (digits.length === 2) {
              const num = Math.max(0, Math.min(59, Number(digits)));
              onChange(to24h(hour12, String(num).padStart(2, "0"), period));
            }
          }}
          onBlur={() => commitMinute(minuteDraft)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitMinute(minuteDraft);
              setShowPresets(false);
            } else if (e.key === "Escape") {
              setShowPresets(false);
            }
          }}
          className={`w-8 rounded-lg bg-transparent text-center font-medium text-slate-900 focus:bg-blue-50/60 focus:outline-none ${
            compact ? "py-1 text-xs" : "py-1.5 text-xs"
          }`}
          title="Type any minute (00-59) or pick a 5-min preset"
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setShowPresets((p) => !p)}
          className="rounded-md p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          title="Quick 5-min intervals (00-55)"
        >
          <ChevronDown className="h-3 w-3" />
        </button>

        {showPresets && (
          <div className="absolute left-0 top-9 z-40 grid w-36 grid-cols-3 gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
            {MINUTE_PRESETS.map((m) => {
              const isSelected = m === minute;
              return (
                <button
                  key={m}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setMinuteDraft(m);
                    onChange(to24h(hour12, m, period));
                    setShowPresets(false);
                  }}
                  className={`rounded-lg py-1 text-center text-xs font-medium transition ${
                    isSelected
                      ? "bg-slate-900 text-white"
                      : "text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                  }`}
                >
                  :{m}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* AM / PM Toggle */}
      <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
        {(["AM", "PM"] as const).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onChange(to24h(hour12, minuteDraft || minute, p))}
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
