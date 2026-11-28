import type { DecisionService } from "../../../api/src/service";
import type { LedgerEvent } from "@fairshare/domain";
import { useEffect, useState } from "react";
import { useOperational } from "../context/OperationalContext";
import { useAuth } from "../context/AuthContext";
function ReviewForm({ id, current }: { id: string; current: string }) {
  const { reviewDiscrepancy } = useOperational();
  const [status, setStatus] = useState(
      current as "open" | "in_review" | "resolved" | "dismissed",
    ),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-wrap gap-2 mt-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          await reviewDiscrepancy(id, status, reason);
        } catch (e) {
          setError(e instanceof Error ? e.message : "Review failed.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <select
        aria-label="Review status"
        value={status}
        onChange={(e) => setStatus(e.target.value as typeof status)}
        className="border p-2 rounded"
      >
        {["open", "in_review", "resolved", "dismissed"].map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <input
        aria-label="Review reason"
        required
        minLength={3}
        maxLength={1000}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason for this review decision"
        className="border p-2 rounded flex-1"
      />
      <button disabled={busy} className="border p-2 rounded">
        Save review
      </button>
      {error && (
        <p role="alert" className="text-rose-700 w-full">
          {error}
        </p>
      )}
    </form>
  );
}
function Correction({
  movementId,
  event,
}: {
  movementId: string;
  event: LedgerEvent;
}) {
  const { reverseEvent } = useOperational();
  const [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <form
      className="flex gap-2 mt-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        setBusy(true);
        try {
          await reverseEvent(movementId, event, reason);
        } catch (e) {
          setError(e instanceof Error ? e.message : "Correction failed.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <input
        required
        minLength={3}
        maxLength={1000}
        aria-label="Correction reason"
        placeholder="Reason for exact reversal"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className="border rounded p-2"
      />
      <button disabled={busy} className="border rounded p-2">
        Reverse event
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
export function ReviewEvidence() {
  const { workspace, loadMoreMovements } = useOperational();
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  return (
    <section className="space-y-3">
      <h2 className="font-bold">Shipment evidence and reviews</h2>
      {workspace?.movements.map((row) => (
        <details
          key={row.id}
          open={selected === row.id}
          className="border p-4 rounded-xl bg-white text-sm"
        >
          <summary
            onClick={(e) => {
              e.preventDefault();
              setSelected(selected === row.id ? "" : row.id);
            }}
          >
            {row.reference} · {row.id}
          </summary>
          {selected === row.id && (
            <ShipmentDetail id={row.id} revision={workspace} />
          )}
        </details>
      ))}
      {workspace?.nextCursor && (
        <button
          onClick={() =>
            void loadMoreMovements().catch((e) => setError(e.message))
          }
        >
          Load older shipments
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
function ShipmentDetail({ id, revision }: { id: string; revision: object }) {
  const { currentUser, api } = useAuth();
  const [m, setMovement] = useState<Awaited<
    ReturnType<DecisionService["movement"]>
  > | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setError("");
    setMovement(null);
    api
      .movement(id)
      .then((result) => {
        if (active) setMovement(result);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [id, revision, api]);
  if (!m) return <p>{error || "Loading shipment…"}</p>;
  return (
    <>
      {m.reviews.map((r) => (
        <article key={r.id} className="border-t mt-3 pt-3">
          <p>
            Review: {r.status} · {r.reason}
          </p>
          {(currentUser?.role === "admin" ||
            currentUser?.role === "reviewer") && (
            <ReviewForm id={r.id} current={r.status} />
          )}
        </article>
      ))}
      {m.conflictingReports.map((r) => (
        <p key={r.id} className="mt-3 text-amber-800">
          Preserved conflicting report: {JSON.stringify(r.payload)}
        </p>
      ))}
      {m.balances.timeline.map((e) => (
        <article key={e.id} className="border-t mt-3 pt-3">
          <p>
            {e.eventType}: {e.quantityKits} kits · {e.state} · {e.reason}
          </p>
          <p className="text-xs">
            {e.source} · {e.occurredAt}
          </p>
          {currentUser?.role === "admin" && e.state === "active" && (
            <Correction movementId={m.movement.id} event={e} />
          )}
        </article>
      ))}
    </>
  );
}
