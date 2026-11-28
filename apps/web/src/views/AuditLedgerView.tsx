import type { DecisionRecord } from "@fairshare/domain";
import React, { useEffect, useState } from "react";
import { useOperational } from "../context/OperationalContext";
import { useAuth } from "../context/AuthContext";
export const AuditLedgerView: React.FC = () => {
  const { receipts } = useOperational(),
    { api } = useAuth();
  const [selectedId, setSelectedId] = useState(""),
    [status, setStatus] = useState(""),
    [error, setError] = useState(""),
    [differences, setDifferences] = useState<
      { regionId: string; before: number | null; after: number | null }[]
    >([]);
  const [verified, setVerified] = useState<DecisionRecord | null>(null);
  const selected =
      receipts.find((r) => r.receiptId === selectedId) ?? receipts.at(-1),
    id = selected?.receiptId;
  useEffect(() => {
    let active = true;
    setStatus("Checking recorded decision…");
    setError("");
    setDifferences([]);
    setVerified(null);
    if (id)
      api
        .replay(id)
        .then((value) => {
          if (active) {
            setStatus(
              value.status === "exact"
                ? "Recorded decision replayed exactly; content fingerprint matches."
                : value.status === "tampered"
                  ? "Content fingerprint mismatch."
                  : value.status === "engine_unavailable"
                    ? "Recorded engine version is unavailable."
                    : "Recorded decision does not match replay.",
            );
            if (value.status === "exact") {
              setVerified(value.replayed);
              setDifferences(value.differences ?? []);
            }
          }
        })
        .catch((e) => {
          if (active) {
            setError(e.message);
            setStatus("Verification unavailable.");
          }
        });
    return () => {
      active = false;
    };
  }, [api, id]);
  const evidence = verified?.snapshot.sources.stock as
    | {
        source?: string;
        observed_at?: string;
        recorded_at?: string;
        recorded_by?: string;
      }
    | undefined;
  async function download(format: "csv" | "html") {
    if (!id) return;
    try {
      const blob = await api.export(id, format);
      const url = URL.createObjectURL(blob),
        link = document.createElement("a");
      link.href = url;
      link.download = `fairshare-${id}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed.");
    }
  }
  return (
    <section className="space-y-5">
      <h1 className="text-xl font-bold">Decision receipts and replay</h1>
      <p className="text-sm text-zinc-600">
        Receipts and fingerprints come from the accepted server decision. A
        matching fingerprint establishes content integrity.
      </p>
      {error && (
        <p role="alert" className="text-rose-700">
          {error}
        </p>
      )}
      {!selected ? (
        <p>No accepted decisions for this period.</p>
      ) : (
        <>
          <label className="block text-sm">
            Accepted revision
            <select
              aria-label="Accepted revision"
              value={id}
              onChange={(e) => setSelectedId(e.target.value)}
              className="border rounded p-2 ml-3"
            >
              {receipts.map((r) => (
                <option key={r.receiptId} value={r.receiptId}>
                  r{r.revision} — {r.receiptId}
                </option>
              ))}
            </select>
          </label>
          <article className="border rounded-xl bg-white p-5 space-y-4">
            <p role="status">{status}</p>
            <p>{selected.changeJustification}</p>
            <p className="text-xs">
              Engine {selected.algorithmVersion} · {selected.timestampIST}
            </p>
            <code className="block break-all text-xs">
              {selected.canonicalPayloadHash}
            </code>
            {evidence && (
              <details>
                <summary>Confirmed input evidence</summary>
                <p>
                  Stock source: {evidence.source} · observed{" "}
                  {evidence.observed_at}
                </p>
                <p>
                  Confirmed by {evidence.recorded_by} at {evidence.recorded_at}
                </p>
                {verified?.snapshot.input.regions.map((row) => (
                  <p key={row.regionId}>
                    {row.regionName} ({row.regionId}) · {row.provenance}
                  </p>
                ))}
              </details>
            )}
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="text-left">Region</th>
                  <th className="text-right">Accepted kits</th>
                </tr>
              </thead>
              <tbody>
                {verified?.result.allocations.map(
                  ({ regionId: region, allocatedKits: kits }) => (
                    <tr key={region}>
                      <td>{region}</td>
                      <td className="text-right">{kits}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
            <div className="flex gap-3">
              <button
                onClick={() => void download("csv")}
                className="border rounded p-2"
              >
                Export CSV
              </button>
              <button
                onClick={() => void download("html")}
                className="border rounded p-2"
              >
                Download printable receipt
              </button>
            </div>
          </article>
          {differences.some((d) => d.before !== d.after) && (
            <div className="border rounded-xl p-5 bg-amber-50">
              <h2 className="font-bold">
                Current inputs produce different allocations
              </h2>
              {differences
                .filter((d) => d.before !== d.after)
                .map((d) => (
                  <p key={d.regionId}>
                    {d.regionId}: {d.before ?? "Absent"} → {d.after ?? "Absent"}
                  </p>
                ))}
            </div>
          )}
        </>
      )}
    </section>
  );
};
