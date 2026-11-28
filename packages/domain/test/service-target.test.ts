import assert from "node:assert/strict";
import test from "node:test";
import {
  serviceTarget,
  testTargetDisruptions,
  interventionFrontier,
  parseCsv,
  type PeriodInput,
} from "../src/index.ts";

function period(
  stockKits: number,
  demands: number[],
  capacities = demands,
  priors = demands.map(() => 0),
): PeriodInput {
  return {
    periodId: "p",
    stockKits,
    regions: demands.map((d, i) => ({
      periodId: "p",
      regionId: String(i),
      regionName: String(i),
      centerId: String(i),
      status: "open",
      provenance: "reported",
      demandKits: d,
      capacityKits: capacities[i],
      priorDispatchedKits: priors[i],
    })),
  };
}

test("half coverage in the disrupted three-region case needs exactly ten receiving slots", () => {
  const input = period(120, [60, 60, 60], [60, 20, 60]);
  const outcome = serviceTarget(input, 1, 2);
  assert.equal(outcome.status, "verified");
  assert.equal(outcome.addedStock, 0);
  const [disruption] = testTargetDisruptions(outcome);
  assert.equal(disruption.meets, false);
  assert.deepEqual(disruption.minimum, { numerator: "20", denominator: "60" });
  assert.deepEqual(outcome.actions, [
    { centerId: "1", minimumKits: 10, addedKits: 10, reopen: false },
  ]);
  assert.deepEqual(
    outcome.witness.allocations.map((a) => a.allocatedKits),
    [45, 30, 45],
  );
  assert.deepEqual(
    serviceTarget({ ...input, regions: [...input.regions].reverse() }, 1, 2),
    outcome,
  );
});

test("target bounds agree with independent enumeration of feasible two-region allocations", () => {
  for (const d of [1, 2, 3])
    for (const e of [1, 2, 3])
      for (let c = 0; c <= d; c++)
        for (let k = 0; k <= e; k++)
          for (let p = 0; p <= c; p++)
            for (let q = 0; q <= k; q++)
              for (let stock = p + q; stock <= d + e; stock++)
                for (const [a, b] of [
                  [1, 3],
                  [1, 2],
                  [2, 3],
                  [1, 1],
                ]) {
                  const outcome = serviceTarget(
                    period(stock, [d, e], [c, k], [p, q]),
                    a,
                    b,
                  );
                  assert.equal(outcome.status, "verified");
                  const costs: number[][] = [];
                  for (let x = p; x <= d; x++)
                    for (let y = q; y <= e; y++)
                      if (x * b >= a * d && y * b >= a * e)
                        costs.push([
                          Math.max(0, x + y - stock),
                          Math.max(0, x - c),
                          Math.max(0, y - k),
                        ]);
                  assert.deepEqual(
                    [
                      outcome.addedStock,
                      ...["0", "1"].map(
                        (id) =>
                          outcome.actions.find((r) => r.centerId === id)
                            ?.addedKits ?? 0,
                      ),
                    ],
                    [0, 1, 2].map((i) =>
                      Math.min(...costs.map((cost) => cost[i])),
                    ),
                  );
                }
});

test("closures, restricted increments, input conflicts, no demand and large integers", () => {
  const input = period(0, [7, 7], [0, 0]);
  input.regions[0].status = "closed";
  assert.equal(serviceTarget(input, 1, 2).status, "restricted");
  assert.equal(
    serviceTarget(input, 1, 2, { allowReopening: true, maxChangedCenters: 1 })
      .status,
    "restricted",
  );
  const allowed = serviceTarget(input, 1, 2, {
    allowReopening: true,
    stockStep: 3,
    capacityStep: 3,
  });
  assert.equal(allowed.status, "verified");
  assert.equal(allowed.minimumExtraStock, 8);
  assert.equal(allowed.addedStock, 9);
  assert.deepEqual(
    allowed.actions.map((a) => a.addedKits),
    [6, 6],
  );
  assert.equal(serviceTarget(period(0, [0]), 1, 2).status, "empty");
  assert.equal(
    serviceTarget(period(0, [3], [3], [1]), 1, 2).status,
    "input_conflict",
  );
  assert.equal(serviceTarget(period(-1, [3]), 1, 2).status, "validation");
  assert.equal(serviceTarget(input, 1, 0).status, "invalid_target");
  const max = Number.MAX_SAFE_INTEGER;
  const big = serviceTarget(period(0, [max]), max - 1, max);
  assert.equal(big.status, "verified");
  assert.equal(big.addedStock, max - 1);
  assert.equal(
    serviceTarget(period(0, [max, max]), 1, 1).status,
    "unsupported",
  );
});

test("limited frontier includes a joint intervention and discloses each family", () => {
  const result = interventionFrontier(period(1, [5, 5], [2, 2]), {
    stockIncrements: [1, 2],
    capacityIncrements: [
      { centerId: "0", kits: 1 },
      { centerId: "1", kits: 1 },
    ],
    includeCombined: true,
    maxCandidates: 4,
  });
  assert.ok(result.ok);
  assert.equal(result.declaredCandidateCount, 9);
  assert.deepEqual(
    result.familyCounts.map((f) => f.evaluated),
    [1, 1, 1, 1],
  );
});

test("spreadsheet CSV handles commas, quotes, extra named columns and embedded newlines", () => {
  assert.deepEqual(
    parseCsv(
      'name,source,note\r\n"District, East","Count ""A""","line 1\nline 2"',
    ),
    [{ name: "District, East", source: 'Count "A"', note: "line 1\nline 2" }],
  );
  assert.throws(() => parseCsv('a,b\n"unclosed'));
  assert.throws(() => parseCsv("a,b\n1,2,3"));
});
