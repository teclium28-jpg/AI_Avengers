import React from "react";
import {
  Download,
  Printer,
  PlusCircle,
  Truck,
  Building,
  CheckCircle2,
  AlertTriangle,
  Info,
} from "lucide-react";
import { useOperational } from "../context/OperationalContext";
import { useAuth } from "../context/AuthContext";
import { ReviewEvidence } from "../components/ReviewEvidence";
import { csvCell } from "@fairshare/domain";

interface ReconciliationViewProps {
  onOpenRecordModal: () => void;
}

export const ReconciliationView: React.FC<ReconciliationViewProps> = ({
  onOpenRecordModal,
}) => {
  const { currentUser } = useAuth();
  const role = currentUser?.role || "admin";
  const { balances, periodCode } = useOperational();

  // Formula-safe CSV exporter
  const handleExportSafeCsv = () => {
    const csv = [
      [
        "Period",
        "Scope",
        "Center ID",
        "Center name",
        "Shipments",
        "Receipt reports",
        "Collection reports",
        "Current transit reports",
        "Dispatched",
        "Reported received",
        "Reported in transit",
        "Transit loss",
        "Transit returns",
        "Unresolved transport",
        "Reported collected",
        "Center loss",
        "Center returns",
        "Center balance",
      ],
      ...balances.map((r) => [
        periodCode,
        "Whole period, visible centers",
        r.centerId,
        r.centerName,
        r.shipments,
        r.receiptReports,
        r.collectionReports,
        r.transitReports,
        r.dispatchedKits,
        r.receivedKits ?? "Unknown",
        r.inTransitKits ?? "Unknown",
        r.transitLossKits,
        r.transitReturnKits,
        r.unresolvedKits,
        r.collectedKits ?? "Unknown",
        r.centerLossKits,
        r.centerReturnKits,
        r.remainingInCenterKits,
      ]),
    ]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `fairshare_reconciliation_audit_${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6 pb-16">
      <ReviewEvidence />
      {/* Header & Export controls */}
      <div className="bg-white rounded-xl border border-zinc-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-zinc-950 font-sans">
            Physical Dispatches & Inventory Reconciliation
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Real-time waybill verification, transport fulfillment status, and
            distribution center physical stock tracking.
          </p>
        </div>

        <div className="flex items-center space-x-3 no-print">
          {role === "admin" && (
            <button
              onClick={onOpenRecordModal}
              className="inline-flex items-center px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 shadow-sm"
            >
              <PlusCircle className="w-3.5 h-3.5 mr-1.5" />
              Record Movement Waybill
            </button>
          )}

          {role === "hub_operator" && (
            <button
              onClick={onOpenRecordModal}
              className="inline-flex items-center px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 shadow-sm"
            >
              <PlusCircle className="w-3.5 h-3.5 mr-1.5" />
              Confirm Truck Arrival
            </button>
          )}

          {role === "community_ngo" && (
            <span className="inline-flex items-center px-3 py-1.5 rounded-lg text-[11px] font-mono text-amber-800 bg-amber-50 border border-amber-200">
              Ward B Inbound Supply Monitor
            </span>
          )}
          <button
            onClick={handleExportSafeCsv}
            className="inline-flex items-center px-3.5 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 shadow-sm"
          >
            <Download className="w-3.5 h-3.5 mr-1.5" />
            Export Safe CSV
          </button>
          <button
            onClick={handlePrint}
            className="inline-flex items-center px-3.5 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 shadow-sm"
          >
            <Printer className="w-3.5 h-3.5 mr-1.5" />
            Print Audit Report
          </button>
        </div>
      </div>

      {/* Non-Punitive Humanitarian Ethics Callout */}
      <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 flex items-start space-x-3 text-xs text-blue-900 shadow-sm">
        <Info className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
        <div className="space-y-1">
          <span className="font-semibold block">
            Non-Punitive Operational Guidance:
          </span>
          <p className="leading-relaxed">
            Unresolved transit quantities represent review signals for warehouse
            investigation, <strong>never an accusation of fraud</strong>.
            Furthermore, low collection rates at centers never automatically
            lower future estimated demand.
          </p>
        </div>
      </div>

      {/* LAYER 1: DISPATCH RECONCILIATION */}
      <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Truck className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-zinc-900 font-sans">
              Layer 1: Dispatch Reconciliation (Central Warehouse → Distribution
              Nodes)
            </h3>
          </div>
          <span className="text-[11px] font-mono text-zinc-500">
            Dispatched = reported received + reported in transit + transit loss
            + transit returns + unresolved
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-left text-xs">
            <thead className="bg-zinc-50 text-zinc-600 font-semibold uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Center Node</th>
                <th className="py-3 px-4 font-mono text-right">Dispatched</th>
                <th className="py-3 px-4 font-mono text-right">Received</th>
                <th className="py-3 px-4 font-mono text-right">In Transit</th>
                <th className="py-3 px-4 font-mono text-right">Loss</th>
                <th className="py-3 px-4 font-mono text-right">
                  Transit returns
                </th>
                <th className="py-3 px-4 font-mono text-right font-bold text-zinc-900">
                  Unresolved Difference
                </th>
                <th className="py-3 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {balances.map((row) => (
                <tr key={row.centerId} className="hover:bg-zinc-50/70">
                  <td className="py-3 px-4">
                    <span className="font-semibold text-zinc-800">
                      {row.centerName}
                    </span>
                    <span className="font-mono text-zinc-400 ml-1.5">
                      ({row.centerId})
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-right font-medium">
                    {row.dispatchedKits}
                  </td>
                  <td className="py-3 px-4 font-mono text-right font-medium">
                    {row.receivedKits ?? "Unknown"}
                    {row.receivedKits !== null && (
                      <small>
                        {" "}
                        ({row.receiptReports}/{row.shipments} reported)
                      </small>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono text-right text-zinc-500">
                    {row.inTransitKits ?? "Unknown"}
                    {row.inTransitKits !== null && (
                      <small>
                        {" "}
                        ({row.transitReports}/{row.shipments} reported)
                      </small>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono text-right text-zinc-500">
                    {row.transitLossKits}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {row.transitReturnKits}
                  </td>
                  <td className="py-3 px-4 font-mono text-right font-bold">
                    <span
                      className={
                        row.unresolvedKits > 0
                          ? "text-amber-600 font-bold"
                          : "text-emerald-700"
                      }
                    >
                      {row.unresolvedKits} kits
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center">
                    {row.unresolvedKits === 0 ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600" />
                        Reconciled
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                        <AlertTriangle className="w-3 h-3 mr-1 text-amber-600" />
                        Under Review
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* LAYER 2: CENTER RECONCILIATION */}
      <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Building className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-zinc-900 font-sans">
              Layer 2: Center Warehouse Balance (Received → Beneficiary
              Distribution)
            </h3>
          </div>
          <span className="text-[11px] font-mono text-zinc-500">
            Received − collected − center loss − center returns = ledger balance
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-left text-xs">
            <thead className="bg-zinc-50 text-zinc-600 font-semibold uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Center Node</th>
                <th className="py-3 px-4 font-mono text-right">
                  Received at Center
                </th>
                <th className="py-3 px-4 font-mono text-right">
                  Collected by Families
                </th>
                <th className="py-3 px-4 font-mono text-right">
                  Damaged in Storage
                </th>
                <th className="py-3 px-4 text-right">Center returns</th>
                <th className="py-3 px-4 font-mono text-right font-bold text-zinc-900">
                  Recorded center balance
                </th>
                <th className="py-3 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {balances.map((row) => (
                <tr key={row.centerId} className="hover:bg-zinc-50/70">
                  <td className="py-3 px-4">
                    <span className="font-semibold text-zinc-800">
                      {row.centerName}
                    </span>
                    <span className="font-mono text-zinc-400 ml-1.5">
                      ({row.centerId})
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-right font-medium">
                    {row.receivedKits ?? "Unknown"}
                    {row.receivedKits !== null && (
                      <small>
                        {" "}
                        ({row.receiptReports}/{row.shipments} reported)
                      </small>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono text-right font-medium">
                    {row.collectedKits ?? "Unknown"}
                    {row.collectedKits !== null && (
                      <small>
                        {" "}
                        ({row.collectionReports}/{row.shipments} reported)
                      </small>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono text-right text-zinc-500">
                    {row.centerLossKits}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {row.centerReturnKits}
                  </td>
                  <td className="py-3 px-4 font-mono text-right font-bold text-emerald-700">
                    {row.remainingInCenterKits} kits
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600" />
                      Ledger balance
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
