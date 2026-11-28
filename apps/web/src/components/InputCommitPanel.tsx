import { SUSPICIOUS_MAGNITUDE } from "@fairshare/domain";
import React, { useState } from "react";
import { useOperational } from "../context/OperationalContext";
export function InputCommitPanel() {
  const { saveInputs, hasStagedChanges, csvStock, previewOnly, domainInput } =
    useOperational();
  const [source, setSource] = useState(""),
    [provenance, setProvenance] = useState<"reported" | "simulated">(
      "simulated",
    ),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [verifiedDraft, setVerifiedDraft] = useState<typeof domainInput | null>(
    null,
  );
  const hasWarnings =
    domainInput.stockKits > SUSPICIOUS_MAGNITUDE ||
    domainInput.regions.some((r) =>
      [r.demandKits, r.capacityKits, r.priorDispatchedKits].some(
        (n) => n > SUSPICIOUS_MAGNITUDE,
      ),
    );
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await saveInputs(
        csvStock?.source ?? source,
        provenance,
        hasWarnings && verifiedDraft === domainInput,
      );
      setConfirmed(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save inputs.");
    } finally {
      setBusy(false);
    }
  }
  if (previewOnly)
    return (
      <p className="p-4 bg-amber-50">
        Preview only. This scenario uses synthetic shipments. Return to the
        current period to save operational inputs.
      </p>
    );
  if (!hasStagedChanges) return null;
  return (
    <form
      onSubmit={submit}
      className="mb-5 p-5 border rounded-xl bg-amber-50 space-y-3"
    >
      <h2 className="font-bold">Save confirmed inputs before accepting</h2>
      <p className="text-sm">
        This records stock, demand and capacity as operational facts and
        invalidates older undispatched reservations. Review the recalculated
        plan afterward.
      </p>
      {error && (
        <p role="alert" className="text-rose-700">
          {error}
        </p>
      )}
      <label className="block text-sm">
        Input source
        <input
          required
          maxLength={200}
          value={csvStock?.source ?? source}
          readOnly={!!csvStock}
          onChange={(e) => setSource(e.target.value)}
          placeholder="Warehouse count / center report / synthetic exercise"
          className="block border rounded p-2 w-full mt-1"
        />
      </label>
      {csvStock && (
        <p>
          Stock observed {csvStock.asOfDate}. Imported regions retain their
          individual provenance.
        </p>
      )}
      <label className="block text-sm">
        Stock and new region provenance
        <select
          value={provenance}
          onChange={(e) =>
            setProvenance(e.target.value as "reported" | "simulated")
          }
          className="border p-2 rounded ml-2"
        >
          <option value="simulated">Synthetic exercise</option>
          <option value="reported">Reported operational facts</option>
        </select>
      </label>
      {hasWarnings && (
        <label className="block">
          <input
            required
            type="checkbox"
            checked={verifiedDraft === domainInput}
            onChange={(e) =>
              setVerifiedDraft(e.target.checked ? domainInput : null)
            }
          />{" "}
          I verified quantities above {SUSPICIOUS_MAGNITUDE.toLocaleString()}{" "}
          kits against the source.
        </label>
      )}
      <label className="flex gap-2 text-sm">
        <input
          required
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        I confirm these are observed inputs for this period. Any increased stock
        has been physically verified; this is not a hypothetical scenario.
      </label>
      <button
        disabled={busy || !confirmed}
        className="p-2 rounded bg-emerald-700 text-white disabled:opacity-40"
      >
        {busy ? "Saving…" : "Save confirmed inputs"}
      </button>
    </form>
  );
}
