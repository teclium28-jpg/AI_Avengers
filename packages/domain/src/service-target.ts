import { compareCoverage, minimumCoverage } from "./interventions.ts";
import type { PeriodInput } from "./types.ts";
import {
  compareIds,
  isQuantity,
  validateOptimizationInput,
} from "./optimization-contract.ts";
import { optimizeAllocation } from "./optimization.ts";
import { evaluateAllocation } from "./optimization-evaluator.ts";

export interface TargetOptions {
  allowReopening?: boolean;
  maxChangedCenters?: number;
  stockStep?: number;
  capacityStep?: number;
}

/** Inclusive stock and capacity bounds for independent centers with one assigned region each. */
export function serviceTarget(
  input: PeriodInput,
  numerator: number,
  denominator: number,
  options: TargetOptions = {},
) {
  const invalid = validateOptimizationInput(input);
  if (invalid)
    return {
      status: invalid.kind,
      message: invalid.findings.map((f) => f.message).join(" "),
    } as const;
  const {
    stockStep = 1,
    capacityStep = 1,
    maxChangedCenters = input.regions.length,
    allowReopening = false,
  } = options;
  if (
    ![numerator, denominator, stockStep, capacityStep, maxChangedCenters].every(
      isQuantity,
    ) ||
    !denominator ||
    numerator > denominator ||
    !stockStep ||
    !capacityStep
  )
    return {
      status: "invalid_target",
      message:
        "Enter a fraction from zero to one and positive whole-kit increments.",
    } as const;
  if (!input.regions.some((r) => r.demandKits > 0))
    return {
      status: "empty",
      message: "N/A — no regions have positive demand.",
    } as const;

  const ceilDiv = (n: bigint, d: bigint) => (n + d - 1n) / d;
  const roundUp = (n: bigint, step: number) =>
    ceilDiv(n, BigInt(step)) * BigInt(step);
  const rows = [...input.regions].sort((a, b) =>
    compareIds(a.regionId, b.regionId),
  );
  let requiredStock = 0n;
  const actions = rows.flatMap((r) => {
    const required = Math.max(
      r.priorDispatchedKits,
      Number(
        ceilDiv(BigInt(numerator) * BigInt(r.demandKits), BigInt(denominator)),
      ),
    );
    requiredStock += BigInt(required);
    const deficit = required - r.capacityKits;
    return deficit > 0
      ? [
          {
            centerId: r.centerId,
            minimumKits: deficit,
            addedKits: Number(roundUp(BigInt(deficit), capacityStep)),
            reopen: r.status === "closed",
          },
        ]
      : [];
  });
  const deficit =
    requiredStock > BigInt(input.stockKits)
      ? requiredStock - BigInt(input.stockKits)
      : 0n;
  const stock = BigInt(input.stockKits) + roundUp(deficit, stockStep);
  const actionByCenter = new Map(actions.map((a) => [a.centerId, a]));
  const changed: PeriodInput = {
    ...input,
    stockKits: Number(stock),
    regions: rows.map((r) => {
      const a = actionByCenter.get(r.centerId);
      return a
        ? { ...r, capacityKits: r.capacityKits + a.addedKits, status: "open" }
        : r;
    }),
  };
  if (
    !isQuantity(changed.stockKits) ||
    changed.regions.some((r) => !isQuantity(r.capacityKits))
  )
    return {
      status: "unsupported",
      message: "The required scenario exceeds the engine's safe integer range.",
    } as const;
  const bounds = {
    minimumExtraStock: Number(deficit),
    addedStock: Number(stock - BigInt(input.stockKits)),
    actions,
  };
  const restrictions: string[] = [];
  if (!allowReopening && actions.some((a) => a.reopen))
    restrictions.push("A closed center must reopen.");
  if (actions.length > maxChangedCenters)
    restrictions.push(
      "The number of centers needing action exceeds the selected limit.",
    );
  if (restrictions.length)
    return {
      status: "restricted",
      ...bounds,
      message: restrictions.join(" "),
    } as const;
  const witness = optimizeAllocation(changed);
  if (witness.ok) {
    const checked = evaluateAllocation(changed, witness);
    if (
      checked.feasible &&
      checked.policy.status === "conforms" &&
      witness.allocations.every(
        (r) =>
          BigInt(r.allocatedKits) * BigInt(denominator) >=
          BigInt(r.demandKits) * BigInt(numerator),
      )
    )
      return {
        status: "verified",
        ...bounds,
        numerator,
        denominator,
        scenario: changed,
        witness,
      } as const;
  }
  return {
    status: "unverified",
    message: "The allocation failed the independent target check.",
  } as const;
}

/** Named sensitivity checks for a proposed action. Prior shipments remain fixed. */
export function testTargetDisruptions(
  target: Extract<ReturnType<typeof serviceTarget>, { status: "verified" }>,
) {
  const scenarios: { name: string; input: PeriodInput }[] = [];
  if (target.addedStock)
    scenarios.push({
      name: "Extra stock arrives after this period",
      input: {
        ...target.scenario,
        stockKits: target.scenario.stockKits - target.addedStock,
      },
    });
  const largest = [...target.actions].sort(
    (a, b) => b.addedKits - a.addedKits || compareIds(a.centerId, b.centerId),
  )[0];
  if (largest)
    scenarios.push({
      name: `Capacity increase at ${largest.centerId} is unavailable`,
      input: {
        ...target.scenario,
        regions: target.scenario.regions.map((r) =>
          r.centerId === largest.centerId
            ? {
                ...r,
                capacityKits: r.capacityKits - largest.addedKits,
                status: largest.reopen ? "closed" : r.status,
              }
            : r,
        ),
      },
    });
  const results = scenarios.map(({ name, input }) => {
    const allocation = optimizeAllocation(input);
    if (
      !allocation.ok ||
      evaluateAllocation(input, allocation).policy.status !== "conforms"
    )
      throw new Error("Disruption failed allocation validation");
    const minimum = minimumCoverage(allocation)!;
    return {
      name,
      minimum,
      meets:
        BigInt(minimum.numerator) * BigInt(target.denominator) >=
        BigInt(target.numerator) * BigInt(minimum.denominator),
    };
  });
  return results.sort((a, b) => compareCoverage(a.minimum, b.minimum));
}
