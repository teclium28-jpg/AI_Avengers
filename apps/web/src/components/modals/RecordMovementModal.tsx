import React, { useEffect, useState } from "react";
import { useOperational } from "../../context/OperationalContext";
import { useAuth } from "../../context/AuthContext";
import type { MovementType } from "../../types";
export const RecordMovementModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  const { workspace, periodId, recordMovementEvent, loadMoreMovements } = useOperational();
  const { currentUser } = useAuth();
  const [type, setType] = useState<MovementType>("dispatch"),
    [selection, setSelection] = useState(""),
    [quantity, setQuantity] = useState(0),
    [source, setSource] = useState(""),
    [reference, setReference] = useState(""),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const isDispatch = type === "dispatch";
  const reservations = (workspace?.reservations ?? []).filter(
    (r) =>
      Number(r.reserved_kits) >
      Number(r.fulfilled_kits) + Number(r.released_kits),
  );
  const shipments = workspace?.movements ?? [];
  useEffect(() => {
    if (isOpen) {
      setSelection("");
      setError("");
      setType(currentUser?.role === "hub_operator" ? "receipt" : "dispatch");
    }
  }, [isOpen, currentUser?.role]);
  if (!isOpen) return null;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const shipment = isDispatch
        ? null
        : shipments.find((s) => s.id === selection);
      const reservation = isDispatch
        ? reservations.find((r) => r.id === selection)
        : shipment && {id: shipment.reservation_id, center_id: shipment.center_id};
      if (!reservation)
        throw new Error("Select a valid reservation or shipment.");
      const center = workspace?.centers.find(
        (c) => c.id === reservation.center_id,
      );
      await recordMovementEvent({
        reservationId: reservation.id,
        movementId: shipment?.id,
        periodId,
        centerId: center?.code ?? reservation.center_id,
        centerName: center?.name ?? reservation.center_id,
        movementType: type,
        quantityKits: quantity,
        waybillNumber: reference,
        carrierOrAgent: source,
        verifiedBy: currentUser?.name ?? "",
        notes: reason,
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save movement.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <form
        onSubmit={submit}
        className="bg-white rounded-xl p-6 max-w-lg w-full space-y-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="movement-title"
      >
        <h2 id="movement-title" className="text-xl font-bold">
          Record movement
        </h2>
        {error && (
          <p role="alert" className="text-rose-700 text-sm">
            {error}
          </p>
        )}
        <label className="block text-sm">
          Fact type
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value as MovementType);
              setSelection("");
            }}
            className="block border p-2 w-full rounded mt-1"
          >
            {currentUser?.role === "admin" && (
              <option value="dispatch">Dispatch</option>
            )}
            <option value="receipt">Receipt</option>
            <option value="collection">Collection</option>
            <option value="in_transit">Reported in transit</option>
            <option value="transit_loss">Transport loss</option>
            <option value="center_damage">Center loss</option>
            <option value="return">Transport return</option>
            <option value="return_center">Center return</option>
          </select>
        </label>
        <label className="block text-sm">
          {isDispatch ? "Reservation" : "Shipment"}
          <select
          required
          aria-label={isDispatch ? 'Reservation' : 'Shipment'}
          value={selection}
            onChange={(e) => setSelection(e.target.value)}
            className="block border p-2 w-full rounded mt-1"
          >
            <option value="">Select…</option>
            {isDispatch
              ? reservations.map((r) => (
                  <option key={r.id} value={r.id}>
                    {workspace?.centers.find((c) => c.id === r.center_id)?.code}{" "}
                    —{" "}
                    {Number(r.reserved_kits) -
                      Number(r.fulfilled_kits) -
                      Number(r.released_kits)}{" "}
                    kits available ({r.id.slice(0, 8)})
                  </option>
                ))
              : shipments.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.reference} ({s.id.slice(0, 8)})
                  </option>
                ))}
          </select>
        </label>
        {!isDispatch && workspace?.nextCursor && <button type="button" onClick={() => void loadMoreMovements().catch(e => setError(e.message))}>Load older shipments</button>}
        <label className="block text-sm">
          Quantity (whole kits)
          <input
            required
            type="number"
            min={["receipt", "collection", "in_transit"].includes(type) ? 0 : 1}
            step={1}
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
            className="block border p-2 w-full rounded mt-1"
          />
        </label>
        {[
          {
            label: "Waybill / reference",
            value: reference,
            set: setReference,
            max: 200,
          },
          {
            label: "Report source / carrier",
            value: source,
            set: setSource,
            max: 200,
          },
          {
            label: "Reason / explanation",
            value: reason,
            set: setReason,
            max: 1000,
          },
        ].map((f) => (
          <label key={f.label} className="block text-sm">
            {f.label}
            <input
              required
              minLength={3}
              maxLength={f.max}
              value={f.value}
              onChange={(e) => f.set(e.target.value)}
              className="block border p-2 w-full rounded mt-1"
            />
          </label>
        ))}
        <p className="text-xs text-zinc-500">
          Zero means a confirmed zero report. Contradictory reports are
          preserved for review and do not change balances.
        </p>
        <div className="flex gap-3 justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="border p-2 rounded"
          >
            Cancel
          </button>
          <button
            disabled={busy}
            className="bg-emerald-700 text-white rounded p-2"
          >
            {busy ? "Saving…" : "Save movement"}
          </button>
        </div>
      </form>
    </div>
  );
};
