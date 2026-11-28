import React, { useMemo, useState } from "react";
import {
  parseCsv,
  cleanRegionRows,
  cleanStockRows,
  prepareImport,
  type RawRegionRow,
  type RawStockRow,
} from "@fairshare/domain";
import { useOperational } from "../context/OperationalContext";
export const DataIntakeView: React.FC = () => {
  const { periodCode, applyBatchIntake } = useOperational();
  const [regions, setRegions] = useState(""),
    [stock, setStock] = useState(""),
    [fileError, setFileError] = useState("");
  const validation = useMemo(() => {
    try {
      const r = cleanRegionRows(parseCsv(regions) as unknown as RawRegionRow[]),
        s = cleanStockRows(parseCsv(stock) as unknown as RawStockRow[]);
      const prepared = prepareImport(periodCode, r.rows, s.rows);
      const issues = [...r.issues, ...s.issues, ...prepared.issues];
      if (
        r.rows.some((row) => row.periodId !== periodCode) ||
        s.rows.some((row) => row.periodId !== periodCode)
      )
        issues.push({
          kind: "missing_field" as const,
          row: 0,
          message:
            "CSV period IDs must match the selected planning period: " +
            periodCode,
        });
      const confirmedStock = s.rows.find(
        (row) => row.periodId === periodCode && row.stockType === "confirmed",
      );
      return { input: prepared.input, issues, confirmedStock };
    } catch (error) {
      return {
        input: null,
        issues: [{ kind: "invalid_csv", row: 0, message: String(error) }],
        confirmedStock: undefined,
      };
    }
  }, [regions, stock, periodCode]);
  function example() {
    setRegions(
      `period_id,region_id,region_name,center_id,demand_kits,capacity_kits,prior_dispatched_kits,status,reported_or_simulated\n${periodCode},A,Synthetic Region A,CTR-A,60,60,0,open,simulated\n${periodCode},B,Synthetic Region B,CTR-B,60,40,0,open,simulated\n${periodCode},C,Synthetic Region C,CTR-C,60,60,0,open,simulated`,
    );
    setStock(
      `period_id,stock_kits,stock_type,source,as_of_date\n${periodCode},120,confirmed,Synthetic example,${new Date().toISOString()}`,
    );
  }
  async function load(file: File | undefined, set: (v: string) => void) {
    if (!file) return;
    if (file.size > 200000) {
      setFileError("Choose a CSV smaller than 200 KB.");
      return;
    }
    setFileError("");
    try {
      set(await file.text());
    } catch {
      setFileError("Could not read CSV.");
    }
  }
  function apply() {
    if (blocked || !validation.input || !validation.confirmedStock) return;
    applyBatchIntake(validation.input, validation.confirmedStock);
  }
  const hasWarnings = validation.issues.some(
    (i) => i.kind === "suspicious_magnitude",
  );
  const blocked =
    !validation.input ||
    !validation.confirmedStock ||
    !validation.input.regions.length ||
    validation.issues.some((i) => i.kind !== "suspicious_magnitude");
  return (
    <section className="space-y-5">
      <div className="p-6 bg-white border rounded-xl">
        <h1 className="text-xl font-bold">Data intake</h1>
        <p className="text-sm mt-2">
          Validate CSVs for period <strong>{periodCode}</strong>, then review
          the draft before saving confirmed inputs.
        </p>
        <p className="text-xs text-zinc-500 mt-2">
          Stock and capacity are period totals including prior dispatches.
          Missing reports must remain unknown.
        </p>
      </div>
      <button onClick={example} className="border rounded-lg px-4 py-2">
        Load synthetic 3-region example
      </button>
      <div className="grid lg:grid-cols-2 gap-4">
        {[
          { name: "Regions CSV", value: regions, set: setRegions },
          { name: "Stock CSV", value: stock, set: setStock },
        ].map((field) => (
          <div
            key={field.name}
            className="bg-white border p-4 rounded-xl text-sm"
          >
            {field.name}
            <input
              aria-label={field.name + " file"}
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => void load(e.target.files?.[0], field.set)}
              className="block my-3"
            />
            <textarea
              aria-label={field.name}
              rows={12}
              value={field.value}
              onChange={(e) => {
                field.set(e.target.value);
              }}
              className="w-full border p-2 rounded font-mono text-xs"
            />
          </div>
        ))}
      </div>
      {fileError && <p role="alert">{fileError}</p>}
      {validation.issues.length > 0 && (
        <ul className="p-4 bg-amber-50 text-amber-900 text-sm rounded-xl">
          {validation.issues.map((i, n) => (
            <li key={n}>
              Row {i.row}: {i.message}
            </li>
          ))}
        </ul>
      )}
      {hasWarnings && (
        <p>
          Verify the flagged quantities when confirming this draft in the
          Studio.
        </p>
      )}
      <button
        disabled={blocked}
        onClick={apply}
        className="bg-emerald-700 text-white rounded-lg p-3 disabled:opacity-40"
      >
        Review validated draft
      </button>
    </section>
  );
};
