import { useMemo, useState } from "react";
import {
  interventionFrontier,
  serviceTarget,
  testTargetDisruptions,
  type PeriodInput,
} from "@fairshare/domain";
import { useOperational } from "../context/OperationalContext";

export function InterventionPanel() {
  const { domainInput, comparisonPreview } = useOperational();
  const [percent, setPercent] = useState("50");
  const [reopen, setReopen] = useState(false);
  const [stockStep, setStockStep] = useState("1"),
    [capacityStep, setCapacityStep] = useState("1");
  const [oneCenter, setOneCenter] = useState(false);
  const [testedTarget, setTestedTarget] = useState<ReturnType<
    typeof serviceTarget
  > | null>(null);
  const [explored, setExplored] = useState<PeriodInput | null>(null);
  const target = useMemo(
    () =>
      serviceTarget(domainInput, percent.trim() ? Number(percent) : NaN, 100, {
        stockStep: Number(stockStep),
        capacityStep: Number(capacityStep),
        allowReopening: reopen,
        maxChangedCenters: oneCenter ? 1 : domainInput.regions.length,
      }),
    [domainInput, percent, reopen, oneCenter, stockStep, capacityStep],
  );
  const tested = useMemo(
    () =>
      target === testedTarget && target.status === "verified"
        ? testTargetDisruptions(target)
        : [],
    [target, testedTarget],
  );
  if (!domainInput.regions.length) return null;
  const before = new Map(
    comparisonPreview?.ok
      ? comparisonPreview.fairness.allocations.map((r) => [
          r.regionId,
          r.allocatedKits,
        ])
      : [],
  );
  return (
    <section className="mb-5 p-5 rounded-xl border bg-white space-y-3">
      <h2 className="font-bold">Service target</h2>
      <p className="text-sm">
        Estimate what every region with demand would need under the progressive
        allocation policy. This uses the current Studio draft.
      </p>
      <label>
        Minimum coverage (%){" "}
        <input
          className="border rounded p-1 w-20"
          type="number"
          min="0"
          max="100"
          step="1"
          value={percent}
          onChange={(e) => setPercent(e.target.value)}
        />
      </label>
      <details>
        <summary>Available increments</summary>
        <label>
          Stock increment (kits){" "}
          <input
            type="number"
            min="1"
            value={stockStep}
            onChange={(e) => setStockStep(e.target.value)}
          />
        </label>
        <label>
          Capacity increment (slots){" "}
          <input
            type="number"
            min="1"
            value={capacityStep}
            onChange={(e) => setCapacityStep(e.target.value)}
          />
        </label>
      </details>
      <label className="block">
        <input
          type="checkbox"
          checked={reopen}
          onChange={(e) => setReopen(e.target.checked)}
        />{" "}
        Allow hypothetical reopening
      </label>
      <label className="block">
        <input
          type="checkbox"
          checked={oneCenter}
          onChange={(e) => setOneCenter(e.target.checked)}
        />{" "}
        Change at most one center
      </label>
      {"message" in target && <p>{target.message}</p>}
      {"actions" in target && (
        <div>
          <p>
            Extra stock required: {target.minimumExtraStock} kits
            {target.addedStock !== target.minimumExtraStock &&
              ` (add ${target.addedStock} in available increments)`}
          </p>
          {target.actions?.map((a) => (
            <p key={a.centerId}>
              {a.centerId}: {a.reopen ? "reopen and add" : "add"} {a.addedKits}{" "}
              receiving slots
            </p>
          ))}
        </div>
      )}
      {target.status === "verified" && (
        <details>
          <summary>
            Verified allocation and changes at {percent}% coverage
          </summary>
          {target.witness.allocations.map((r) => {
            const delta = r.allocatedKits - (before.get(r.regionId) ?? 0);
            return (
              <p key={r.regionId}>
                {r.regionId}: {r.allocatedKits} kits ({delta > 0 ? "+" : ""}
                {delta})
              </p>
            );
          })}
          <p>
            Confirm available stock, receiving slots and any reopening before
            saving operational inputs.
          </p>
        </details>
      )}
      {target.status === "verified" &&
        (target.actions.length > 0 || target.addedStock > 0) &&
        (testedTarget === target ? (
          <div>
            <h3 className="font-semibold">Tested disruptions</h3>
            {tested.map((row, i) => (
              <p key={row.name}>
                {i === 0 ? "Lowest tested coverage · " : ""}
                {row.name}: {row.minimum.numerator}/{row.minimum.denominator} (
                {row.meets ? "target met" : "below target"})
              </p>
            ))}
          </div>
        ) : (
          <button
            className="border rounded px-3 py-2"
            onClick={() => setTestedTarget(target)}
          >
            Test supply and capacity disruptions
          </button>
        ))}
      {explored === domainInput ? (
        <Frontier input={domainInput} />
      ) : (
        <button
          className="border rounded px-3 py-2"
          onClick={() => setExplored(domainInput)}
        >
          Explore stock and capacity actions
        </button>
      )}
    </section>
  );
}

function Frontier({ input }: { input: PeriodInput }) {
  const interventions = useMemo(
    () =>
      interventionFrontier(input, {
        stockIncrements: [10, 20].filter((n) =>
          Number.isSafeInteger(input.stockKits + n),
        ),
        capacityIncrements: input.regions
          .filter((r) => r.capacityKits < r.demandKits)
          .map((r) => ({
            centerId: r.centerId,
            kits: Math.min(20, r.demandKits - r.capacityKits),
          })),
        includeCombined: true,
        maxCandidates: 64,
      }),
    [input],
  );
  if (!interventions?.ok) return null;
  const frontier = interventions.results.filter((r) =>
    interventions.frontierIds.includes(r.id),
  );
  return (
    <section className="mb-5 p-5 rounded-xl border bg-white">
      <h2 className="font-bold">What action helps next?</h2>
      <p className="text-xs text-zinc-500 mt-1">
        Evaluated {interventions.evaluatedCandidateCount} of{" "}
        {interventions.declaredCandidateCount} cases.
        {interventions.familyCounts.map((f) => (
          <span key={f.family}>
            {" "}
            {f.family}: {f.evaluated}/{f.declared}.{" "}
          </span>
        ))}
        Showing all {frontier.length} non-dominated tested actions.
      </p>
      <div className="grid md:grid-cols-3 gap-3 mt-3">
        {frontier.map((r) => (
          <article key={r.id} className="border rounded-lg p-3 text-sm">
            <p className="font-semibold">
              +{r.addedStockKits} food kits
              {r.restoredCapacity
                ? `, +${r.restoredCapacity.kits} capacity at ${r.restoredCapacity.centerId}${input.regions.some((row) => row.centerId === r.restoredCapacity?.centerId && row.status === "closed") ? " (requires reopening)" : ""}`
                : ""}
            </p>
            <p>
              Useful allocation change:{" "}
              {r.usefulAllocationDelta >= 0 ? "+" : ""}
              {r.usefulAllocationDelta} kits
            </p>
            <p>Allocated: {r.result.totalAllocatedKits} kits</p>
            <p>
              Lowest coverage:{" "}
              {r.lowestCoverage
                ? (
                    (100 * Number(r.lowestCoverage.numerator)) /
                    Number(r.lowestCoverage.denominator)
                  ).toFixed(1) + "%"
                : "N/A"}{" "}
              (current:{" "}
              {interventions.baseMinimumCoverage
                ? (
                    (100 *
                      Number(interventions.baseMinimumCoverage.numerator)) /
                    Number(interventions.baseMinimumCoverage.denominator)
                  ).toFixed(1) + "%"
                : "N/A"}
              )
            </p>
            <details className="mt-2">
              <summary>Who gains or loses?</summary>
              {r.regions
                .filter((region) => region.allocationDelta !== 0)
                .map((region) => (
                  <p key={region.regionId}>
                    {region.regionId}: {region.allocationDelta > 0 ? "+" : ""}
                    {region.allocationDelta} kits
                  </p>
                ))}
            </details>
          </article>
        ))}
      </div>
    </section>
  );
}
