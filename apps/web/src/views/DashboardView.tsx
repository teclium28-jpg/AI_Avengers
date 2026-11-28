import React from "react";
import { useOperational } from "../context/OperationalContext";
import { useAuth } from "../context/AuthContext";
export const DashboardView: React.FC = () => {
  const {
    periodName,
    workspace,
    authoritativeStock,
    authoritativeRevision,
    currentPlan,
    totalAllocatedKits,
    totalUnmetKits,
    receipts,
    balances,
    setActivePage,
    hasStagedChanges,
  } = useOperational();
  const { currentUser } = useAuth();
  const unresolved = balances.reduce(
    (s, r) => s + r.unresolvedKits,
    0,
  );
  return (
    <section className="space-y-5">
      <div className="bg-white p-6 border rounded-xl">
        <h1 className="text-xl font-bold">Food allocation overview</h1>
        <p className="text-sm mt-2">
          Period {periodName} · server revision {authoritativeRevision} ·{" "}
          {workspace?.period.provenance ?? "Awaiting data"}
        </p>
        <p className="text-xs text-zinc-500 mt-2">
          {hasStagedChanges
            ? "Unsaved planning draft"
            : "Preview from current confirmed inputs"}
          . Accepted server receipts authorize reservations.
        </p>
      </div>
      <div className="grid sm:grid-cols-4 gap-4">
        {[
          { label: "Confirmed period stock", value: authoritativeStock },
          { label: "Preview allocated", value: totalAllocatedKits },
          { label: "Preview unmet demand", value: totalUnmetKits },
          { label: "Unexplained transport", value: unresolved },
        ].map((card) => (
          <article key={card.label} className="bg-white border rounded-xl p-5">
            <h2 className="text-xs text-zinc-500">{card.label}</h2>
            <p className="text-2xl font-bold mt-2">
              {card.value.toLocaleString()}{" "}
              <span className="text-xs font-normal">kits</span>
            </p>
          </article>
        ))}
      </div>
      <div className="flex gap-3">
        {currentUser?.role === "admin" && (
          <>
            <button
              onClick={() => setActivePage("studio")}
              className="bg-emerald-700 text-white rounded-lg p-3"
            >
              Open allocation studio
            </button>
            <button
              onClick={() => setActivePage("intake")}
              className="border rounded-lg p-3"
            >
              Import planning inputs
            </button>
          </>
        )}
        <button
          onClick={() => setActivePage("reconciliation")}
          className="border rounded-lg p-3"
        >
          Review movements
        </button>
      </div>
      <div className="border rounded-xl bg-white p-5 overflow-x-auto">
        <h2 className="font-bold mb-3">Current allocation preview</h2>
        {!currentPlan.length ? (
          <p className="text-sm">
            Import inputs or resolve the displayed input conflict to calculate a
            plan.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr>
                {["Region", "Demand", "Capacity", "Allocation", "Coverage"].map(
                  (h) => (
                    <th key={h} className="text-left p-2">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {currentPlan.map((r) => (
                <tr key={r.regionId} className="border-t">
                  <td className="p-2">{r.regionName}</td>
                  <td>{r.demandKits}</td>
                  <td>{r.centerCapacity}</td>
                  <td>{r.allocatedKits}</td>
                  <td>
                    {r.demandKits
                      ? r.coveragePercentage.toFixed(1) + "%"
                      : "N/A"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="bg-white border rounded-xl p-5">
        <h2 className="font-bold">Accepted decisions</h2>
        {receipts.length ? (
          <ul>
            {receipts
              .slice(-3)
              .reverse()
              .map((r) => (
                <li key={r.receiptId} className="py-2 text-sm border-b">
                  r{r.revision} · {r.changeJustification}
                </li>
              ))}
          </ul>
        ) : (
          <p className="text-sm mt-2">
            No plan has been accepted for this period.
          </p>
        )}
      </div>
    </section>
  );
};
