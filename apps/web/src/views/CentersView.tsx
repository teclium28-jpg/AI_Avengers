import React, { useState } from "react";
import { useOperational } from "../context/OperationalContext";
import { useAuth } from "../context/AuthContext";
export const CentersView: React.FC = () => {
  const {
    stagedCenters,
    stagedRegions,
    updateCenterCapacity,
    toggleCenterStatus,
    addNewCenter,
    setActivePage,
  } = useOperational();
  const { currentUser } = useAuth();
  const [open, setOpen] = useState(false),
    [center, setCenter] = useState(""),
    [region, setRegion] = useState(""),
    [name, setName] = useState(""),
    [demand, setDemand] = useState(0),
    [capacity, setCapacity] = useState(0),
    [error, setError] = useState("");
  function add(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (
      stagedCenters.some((c) => c.centerId === center.trim()) ||
      stagedRegions.some((r) => r.regionId === region.trim())
    ) {
      setError("Center and region codes must be new and unique.");
      return;
    }
    addNewCenter({
      centerId: center.trim(),
      centerName: center.trim(),
      configuredCapacity: capacity,
      operatingStatus: capacity ? "active" : "closed",
      region: {
        regionId: region.trim(),
        regionName: name.trim(),
        assignedCenterId: center.trim(),
        demandKits: demand,
        status: "active",
      },
    });
    setOpen(false);
    setActivePage("studio");
  }
  return (
    <section className="space-y-5">
      <h1 className="text-xl font-bold">Distribution centers</h1>
      <p className="text-sm">
        Changes are drafts until you save confirmed inputs in the allocation
        studio.
      </p>
      {currentUser?.role === "admin" && (
        <button
          onClick={() => setOpen(true)}
          className="bg-emerald-700 text-white rounded p-3"
        >
          Add center and assigned region
        </button>
      )}
      <div className="grid md:grid-cols-2 gap-4">
        {stagedCenters.map((c) => (
          <article
            key={c.centerId}
            className="border rounded-xl bg-white p-5 space-y-3"
          >
            <h2 className="font-bold">{c.centerName}</h2>
            <p className="text-sm">
              Committed dispatches: {c.committedDispatches} kits
            </p>
            <label className="block text-sm">
              Period capacity
              <input
                aria-label={`Capacity ${c.centerId}`}
                type="number"
                min={0}
                step={1}
                disabled={currentUser?.role !== "admin"}
                value={c.configuredCapacity}
                onChange={(e) =>
                  updateCenterCapacity(c.centerId, Number(e.target.value))
                }
                className="block border rounded p-2 mt-1"
              />
            </label>
            <p className="text-sm">Status: {c.operatingStatus}</p>
            {currentUser?.role === "admin" && (
              <button
                onClick={() => toggleCenterStatus(c.centerId)}
                className="border rounded p-2"
              >
                {c.operatingStatus === "closed"
                  ? "Reopen center"
                  : "Close center"}
              </button>
            )}
          </article>
        ))}
      </div>
      {open && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={add}
            role="dialog"
            aria-modal="true"
            aria-labelledby="center-title"
            className="bg-white rounded-xl p-6 space-y-3 w-full max-w-md"
          >
            <h2 id="center-title" className="font-bold">
              Draft center and region
            </h2>
            {error && <p role="alert">{error}</p>}
            {[
              { label: "Center code", value: center, set: setCenter },
              { label: "Region code", value: region, set: setRegion },
              { label: "Region name", value: name, set: setName },
            ].map((f) => (
              <label key={f.label} className="block text-sm">
                {f.label}
                <input
                  required
                  maxLength={200}
                  value={f.value}
                  onChange={(e) => f.set(e.target.value)}
                  className="block border rounded p-2 w-full mt-1"
                />
              </label>
            ))}
            <label className="block text-sm">
              Demand (kits)
              <input
                required
                type="number"
                min={0}
                step={1}
                value={demand}
                onChange={(e) => setDemand(Number(e.target.value))}
                className="block border rounded p-2 w-full mt-1"
              />
            </label>
            <label className="block text-sm">
              Capacity (kits)
              <input
                required
                type="number"
                min={0}
                step={1}
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value))}
                className="block border rounded p-2 w-full mt-1"
              />
            </label>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="border rounded p-2"
              >
                Cancel
              </button>
              <button className="bg-emerald-700 text-white rounded p-2">
                Stage node
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
