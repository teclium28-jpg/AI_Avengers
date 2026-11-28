import React from "react";
import type { CalculatedAllocationItem } from "../../types";

/** One wording for allocation status everywhere in the app. */
const BADGE: Record<CalculatedAllocationItem["status"], { label: string; tone: string; hint: string }> = {
  full: { label: "Fully Covered", tone: "bg-emerald-50 text-emerald-800 border-emerald-200", hint: "This area receives everything it needs." },
  partial: { label: "Fair Share", tone: "bg-zinc-100 text-zinc-700 border-zinc-200", hint: "Short of need; receiving its fair share of the shortage." },
  capacity_capped: { label: "Center Full", tone: "bg-amber-50 text-amber-800 border-amber-200", hint: "Its center cannot handle more kits. Raising the center's capacity would help." },
  unserviceable: { label: "Center Closed", tone: "bg-rose-50 text-rose-800 border-rose-200", hint: "The center is closed; this area's need stays visible as unmet." },
  zero_demand: { label: "Zero Demand (N/A)", tone: "bg-zinc-100 text-zinc-600 border-zinc-200", hint: "No need reported, so coverage does not apply." },
  ineligible: { label: "Not in Program", tone: "bg-zinc-100 text-zinc-600 border-zinc-200", hint: "Outside this program, so coverage does not apply." },
};

export const StatusBadge: React.FC<{ status: CalculatedAllocationItem["status"] }> = ({ status }) => {
  const b = BADGE[status] ?? { label: status, tone: "bg-zinc-100 text-zinc-700 border-zinc-200", hint: "" };
  return (
    <span title={b.hint} className={`inline-flex items-center whitespace-nowrap px-2 py-0.5 rounded-full text-[11px] font-semibold border ${b.tone}`}>
      {b.label}
    </span>
  );
};
