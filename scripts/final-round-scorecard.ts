import { readFileSync } from "node:fs";
import {
  cleanRegionRows,
  cleanStockRows,
  compareAllocations,
  parseCsv,
  prepareImport,
  serviceTarget,
  type RawRegionRow,
  type RawStockRow,
  type ExactCoverage,
} from "@fairshare/domain";

const percent = (f: ExactCoverage | null) =>
  f ? ((100 * Number(f.numerator)) / Number(f.denominator)).toFixed(2) : "N/A";
for (const sample of [
  "normal",
  "reduced-capacity",
  "shortage",
  "india-large",
]) {
  const read = (name: string) =>
    parseCsv(
      readFileSync(
        new URL(`../data/samples/${sample}/${name}.csv`, import.meta.url),
        "utf8",
      ),
    );
  const regions = cleanRegionRows(read("regions") as unknown as RawRegionRow[]);
  const stocks = cleanStockRows(read("stock") as unknown as RawStockRow[]);
  if (
    [...regions.issues, ...stocks.issues].some(
      (i) => i.kind !== "suspicious_magnitude",
    )
  )
    throw new Error("Invalid fixture " + sample);
  for (const stock of stocks.rows.filter((s) => s.stockType === "confirmed")) {
    const { input } = prepareImport(stock.periodId, regions.rows, stocks.rows);
    if (!input) throw new Error("Incomplete fixture " + sample);
    const result = compareAllocations(input);
    if (!result.ok)
      throw new Error(result.findings.map((f) => f.message).join(" "));
    const metrics = [result.metrics.baseline, result.metrics.fairness];
    const deltas = result.differences.filter(
      (d) => d.fairnessMinusBaselineKits !== 0,
    );
    const start = performance.now();
    const target = serviceTarget(input, 1, 2, { allowReopening: true });
    const elapsedMs = Math.round((performance.now() - start) * 10) / 10;
    if (target.status !== "verified")
      throw new Error("No checked witness for " + sample);
    console.log(
      JSON.stringify({
        sample,
        period: stock.periodId,
        synthetic: true,
        policies: ["Hamilton", "progressive"],
        usefulKits: metrics.map((m) => m.totalUsefulAllocationKits),
        minimumPercentAllDemand: metrics.map((m) =>
          percent(m.allPositiveDemand.lowestCoverage),
        ),
        minimumPercentWithHeadroom: metrics.map((m) =>
          percent(m.eligiblePositiveDemand.lowestCoverage),
        ),
        gained: deltas.filter((d) => d.fairnessMinusBaselineKits > 0).length,
        lost: deltas.filter((d) => d.fairnessMinusBaselineKits < 0).length,
        ...(process.argv.includes("--details") ? { deltas } : {}),
        targetPreviewMs: elapsedMs,
      }),
    );
  }
}
