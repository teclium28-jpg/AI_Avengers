import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomInt } from "node:crypto";
import { generateKeyPair, createLocalJWKSet, exportJWK, SignJWT } from "jose";
import { startDatabase } from "./postgres.mjs";
import { Repository } from "../../apps/api/src/repository.ts";
import { DecisionService } from "../../apps/api/src/service.ts";
import { createApp } from "../../apps/api/src/index.ts";
import type {
  RequestContext,
  ImportRequest,
  EventRequest,
} from "../../apps/api/src/contracts.ts";
import { responseSchemas } from "../../scripts/generate-openapi.ts";

const seed = Number(process.env.FAIRSHARE_SEED ?? randomInt(1, 2147483647));
let state = seed;
const int = (a: number, b: number) => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return a + (state % (b - a + 1));
};
function barrier(n: number) {
  let release!: () => void;
  const ready = new Promise<void>((r) => (release = r));
  return async () => {
    if (--n === 0) release();
    await ready;
  };
}

test("fresh native PostgreSQL backend campaign", async (t) => {
  console.log(
    JSON.stringify({
      generator: "backend-native/1",
      seed,
      postgres: "17.11",
      synthetic: true,
    }),
  );
  const db = await startDatabase(),
    sql = db.connect(),
    sql2 = db.connect();
  const repo = new Repository(sql),
    service = new DecisionService(repo),
    service2 = new DecisionService(new Repository(sql2));
  const { privateKey, publicKey } = await generateKeyPair("ES256");
  const issuer = "https://synthetic.invalid/auth/v1";
  const jwk = await exportJWK(publicKey);
  const app = createApp({
    service,
    issuer,
    getKey: createLocalJWKSet({
      keys: [{ ...jwk, kid: "test", alg: "ES256" }],
    }),
  });
  const token = async (actor: string, claims: Record<string, unknown> = {}) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: "ES256", kid: "test" })
      .setSubject(actor)
      .setIssuer(issuer)
      .setAudience("authenticated")
      .setIssuedAt()
      .setExpirationTime("10m")
      .sign(privateKey);
  const latency: number[] = [];
  async function fixture(centerCount = 1) {
    const organizationId = randomUUID(),
      actorId = randomUUID(),
      periodId = randomUUID(),
      member = randomUUID(),
      code = "fresh-" + randomUUID();
    await db.admin`insert into auth.users values(${actorId})`;
    await db.admin`insert into fairshare.organizations(id,name,provenance) values(${organizationId},'SYNTHETIC generated campaign','simulated')`;
    await db.admin`insert into fairshare.memberships(organization_id,id,user_id,display_name,role,provenance) values(${organizationId},${member},${actorId},'SYNTHETIC test identity','coordinator','reported')`;
    await db.admin`insert into fairshare.planning_periods(organization_id,id,code,starts_at,ends_at,provenance) values(${organizationId},${periodId},${code},now(),now()+interval '1 day','simulated')`;
    const c: RequestContext = {
      organizationId,
      actorId,
      requestId: randomUUID(),
    };
    const demand = int(37, 83),
      stock = int(19, 35);
    const request: ImportRequest = {
      periodId,
      expectedRevision: 0,
      provenance: "simulated",
      stock: {
        period_id: code,
        stock_kits: String(stock),
        stock_type: "confirmed",
        source: "SYNTHETIC fresh generator " + seed,
        as_of_date: new Date().toISOString(),
      },
      regions: [
        {
          period_id: code,
          region_id: "region-" + randomUUID(),
          region_name: "SYNTHETIC generated region",
          center_id: "center-" + randomUUID(),
          demand_kits: String(demand),
          capacity_kits: String(demand),
          prior_dispatched_kits: "0",
          status: "open",
          reported_or_simulated: "simulated",
        },
      ],
    };
    for (let i = 1; i < centerCount; i++)
      request.regions.push({
        ...request.regions[0],
        region_id: "region-" + randomUUID(),
        center_id: "center-" + randomUUID(),
        demand_kits: String(int(37, 83)),
        capacity_kits: String(int(19, 35)),
      });
    const bearer = await token(actorId);
    async function call(
      path: string,
      body?: unknown,
      method = body ? "POST" : "GET",
      headers: Record<string, string> = {},
    ) {
      const start = performance.now();
      const response = await app.request("/api/v1" + path, {
        method,
        headers: {
          Authorization: "Bearer " + bearer,
          "X-Organization-Id": organizationId,
          "Idempotency-Key": randomUUID(),
          "Content-Type": "application/json",
          ...headers,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      latency.push(performance.now() - start);
      return response;
    }
    const imported = await service.import(c, randomUUID(), request);
    assert.equal(imported.status, 201);
    const snapshot = await service.snapshot(c, periodId);
    responseSchemas.Snapshot.parse(snapshot);
    return {
      c,
      periodId,
      member,
      request,
      call,
      stock,
      choice: {
        periodId,
        expectedRevision: snapshot.revision,
        algorithm: "srs-progressive-maxmin" as const,
        reason: "SYNTHETIC campaign verified acceptance",
      },
    };
  }
  try {
    await t.test(
      "mixed evidence, explicit warning confirmation and rename rollback survive replay",
      async () => {
        const f = await fixture(2);
        const request = {
          ...f.request,
          expectedRevision: f.choice.expectedRevision,
          stock: {
            ...f.request.stock,
            source: "Warehouse, East",
            as_of_date: "2024-01-15",
          },
          regions: f.request.regions.map((r, i) => ({
            ...r,
            demand_kits: "100001",
            reported_or_simulated: i ? "simulated" : "reported",
          })),
        };
        assert.equal((await f.call("/imports", request)).status, 422);
        assert.equal(
          (
            await f.call("/imports", {
              ...request,
              confirmMagnitudeWarnings: true,
            })
          ).status,
          201,
        );
        const snapshot = await service2.snapshot(f.c, f.periodId);
        const stock = snapshot.sources.stock as {
          source: string;
          observed_at: string;
          recorded_at: string;
          recorded_by: string;
        };
        assert.equal(stock.source, request.stock.source);
        assert.equal(
          new Date(stock.observed_at).toISOString(),
          "2024-01-15T00:00:00.000Z",
        );
        assert.equal(stock.recorded_by, f.member);
        assert.ok(
          Date.parse(stock.recorded_at) > Date.parse(stock.observed_at),
        );
        for (const row of request.regions)
          assert.equal(
            snapshot.input.regions.find((r) => r.regionId === row.region_id)
              ?.provenance,
            row.reported_or_simulated,
          );
        const accepted = await service.accept(f.c, randomUUID(), {
          ...f.choice,
          expectedRevision: snapshot.revision,
        });
        const before = await service2.snapshot(f.c, f.periodId);
        const bad = await f.call("/imports", {
          ...request,
          confirmMagnitudeWarnings: true,
          expectedRevision: before.revision,
          regions: request.regions.map((r) => ({
            ...r,
            region_name: "Renamed",
          })),
        });
        assert.equal(bad.status, 422);
        assert.equal((await bad.json()).error.code, "REGION_NAME_MISMATCH");
        assert.deepEqual(await service2.snapshot(f.c, f.periodId), before);
        const replay = await service2.replay(
          f.c,
          String(accepted.body.receiptId),
        );
        assert.equal(replay.status, "exact");
        assert.deepEqual(replay.replayed.snapshot, snapshot);
      },
    );
    await t.test(
      "whole-period reconciliation, paging and scoped reads at 0, 10, 100 and 101 shipments",
      async () => {
        const f = await fixture(2);
        await service.import(f.c, randomUUID(), {
          ...f.request,
          expectedRevision: f.choice.expectedRevision,
          stock: { ...f.request.stock, stock_kits: "1000" },
          regions: f.request.regions.map((r) => ({
            ...r,
            demand_kits: "500",
            capacity_kits: "500",
          })),
        });
        const initial = await service.snapshot(f.c, f.periodId);
        await service.accept(f.c, randomUUID(), {
          ...f.choice,
          expectedRevision: initial.revision,
        });
        const reservations = (await service.workspace(f.c, f.periodId))
          .reservations;
        const old = randomUUID();
        let commands = 0;
        const measured = db.connect({ debug: () => commands++ });
        const reader = new DecisionService(new Repository(measured));
        const profile = async (count: number) => {
          const timings: number[] = [],
            counts: number[] = [];
          let bytes = 0;
          for (let i = 0; i < 21; i++) {
            commands = 0;
            const start = performance.now();
            const w = await reader.workspace(f.c, f.periodId);
            if (i) {
              timings.push(performance.now() - start);
              counts.push(commands);
            }
            bytes = Buffer.byteLength(JSON.stringify(w));
            assert.equal(
              w.balances.reduce((n, r) => n + r.shipments, 0),
              count,
            );
            if (count) {
              const older = w.balances.find(
                (r) =>
                  r.centerId ===
                  w.centers.find((c) => c.id === reservations[0].center_id)
                    ?.code,
              )!;
              assert.equal(older.dispatchedKits, 40);
              assert.equal(older.receivedKits, 35);
              assert.equal(older.transitReturnKits, 5);
              assert.equal(older.centerReturnKits, 2);
              assert.equal(older.remainingInCenterKits, 33);
              assert.equal(older.unresolvedKits, 0);
              assert.equal(
                w.balances.reduce((n, r) => n + r.dispatchedKits, 0),
                39 + count,
              );
            }
          }
          console.log(
            JSON.stringify({
              workspaceShipments: count,
              queries: counts.at(-1),
              bytes,
              p95Ms: timings.sort((a, b) => a - b)[18],
            }),
          );
          assert.equal(new Set(counts.slice(1)).size, 1);
        };
        try {
          await profile(0);
          const event = (
            type: EventRequest["eventType"],
            quantity: number,
            reservationId: string,
          ) => ({
            eventKey: randomUUID(),
            eventType: type,
            quantityKits: quantity,
            reservationId,
            reference: "Synthetic waybill",
            reason: "Test period reconciliation",
            source: "Synthetic ledger",
            provenance: "simulated" as const,
            occurredAt: new Date().toISOString(),
          });
          await service.event(
            f.c,
            old,
            event("dispatch", 40, reservations[0].id),
          );
          await service.event(
            f.c,
            old,
            event("receipt", 35, reservations[0].id),
          );
          await service.event(f.c, old, event("return", 5, reservations[0].id));
          await service.event(
            f.c,
            old,
            event("return_center", 2, reservations[0].id),
          );
          const loss = event("loss_center", 1, reservations[0].id);
          const recorded = await service.event(f.c, old, loss);
          await service.event(f.c, old, {
            ...loss,
            eventKey: randomUUID(),
            reversesEventId: String(recorded.body.eventId),
          });
          const detail = await reader.movement(f.c, old);
          assert.equal(detail.balances.unexplainedTransportKits, 0);
          assert.equal(detail.balances.centerBalanceKits, 33);
          for (let i = 2; i <= 101; i++) {
            await service.event(
              f.c,
              randomUUID(),
              event("dispatch", 1, reservations[1].id),
            );
            if ([10, 100, 101].includes(i)) await profile(i);
          }
          const first = await reader.movements(f.c, f.periodId, undefined, 100);
          assert.equal(first.movements.length, 100);
          assert.ok(first.nextCursor);
          assert.deepEqual(
            (
              await reader.movements(f.c, f.periodId, first.nextCursor, 100)
            ).movements.map((m) => m.id),
            [old],
          );
          const operatorId = randomUUID(),
            member = randomUUID();
          await db.admin`insert into auth.users values(${operatorId})`;
          await db.admin`insert into fairshare.memberships(organization_id,id,user_id,display_name,role,provenance) values(${f.c.organizationId},${member},${operatorId},'Scoped operator','operator','reported')`;
          await db.admin`insert into fairshare.center_operators values(${f.c.organizationId},${reservations[0].center_id},${member})`;
          const operator = { ...f.c, actorId: operatorId };
          const visible = await reader.workspace(operator, f.periodId);
          assert.equal(visible.balances.length, 1);
          assert.equal(visible.balances[0].shipments, 1);
          assert.deepEqual(
            (
              await reader.movements(operator, f.periodId, undefined, 25)
            ).movements.map((m) => m.id),
            [old],
          );
          await assert.rejects(
            reader.movement(operator, first.movements[0].id),
          );
        } finally {
          await measured.end();
        }
      },
    );
    await t.test(
      "session and workspace bootstrap preserve role and organization isolation",
      async () => {
        const a = await fixture(),
          b = await fixture();
        const session = await a.call("/session");
        assert.equal(session.status, 200);
        const identity = await session.json();
        assert.equal(identity.actorId, a.c.actorId);
        assert.equal(identity.role, "coordinator");
        assert.ok(identity.periods.some((p: any) => p.id === a.periodId));
        responseSchemas.Session.parse(identity);
        const workspace = await a.call(`/periods/${a.periodId}/workspace`);
        assert.equal(workspace.status, 200);
        const workspaceBody = await workspace.json();
        responseSchemas.Workspace.parse(workspaceBody);
        assert.equal(workspaceBody.snapshot.input.stockKits, a.stock);
        assert.equal(
          (await b.call(`/periods/${a.periodId}/workspace`)).status,
          404,
        );
        const user = randomUUID(),
          membership = randomUUID();
        await db.admin`insert into auth.users values(${user})`;
        await db.admin`insert into fairshare.memberships(organization_id,id,user_id,display_name,role,provenance) values(${a.c.organizationId},${membership},${user},'SYNTHETIC reviewer','reviewer','reported')`;
        const reviewerToken = await token(user);
        assert.equal(
          (
            await a.call(`/periods/${a.periodId}/workspace`, undefined, "GET", {
              Authorization: "Bearer " + reviewerToken,
            })
          ).status,
          200,
        );
        assert.equal(
          (
            await a.call("/plans/accept", a.choice, "POST", {
              Authorization: "Bearer " + reviewerToken,
            })
          ).status,
          403,
        );
      },
    );
    await t.test(
      "fresh multi-center histories conserve balances and competing dispatches cannot overspend",
      async () => {
        let histories = 0,
          transitions = 0;
        for (let campaign = 0; campaign < 6; campaign++) {
          const f = await fixture(int(2, 5));
          await service.accept(f.c, randomUUID(), f.choice);
          const reservations = (
            await service.summary(f.c, f.periodId, undefined, 100)
          ).reservations;
          let dispatched = 0;
          for (const r of reservations) {
            const kits = Number(r.reserved_kits);
            if (!kits) continue;
            const movement = randomUUID();
            const event = (eventType: any, quantityKits: number) => ({
              reservationId: r.id,
              eventKey: randomUUID(),
              eventType,
              quantityKits,
              reason: "SYNTHETIC generated state transition",
              source: "campaign " + seed,
              reference: randomUUID(),
              provenance: "simulated" as const,
              occurredAt: new Date().toISOString(),
            });
            const gate = barrier(2);
            const dispatch = (s: DecisionService) => async () => {
              await gate();
              return s.event(f.c, movement, event("dispatch", kits));
            };
            const races = await Promise.allSettled([
              dispatch(service)(),
              dispatch(service2)(),
            ]);
            assert.equal(
              races.filter(
                (r) => r.status === "fulfilled" && r.value.status === 201,
              ).length,
              1,
            );
            assert.equal(
              races.filter((r) => r.status === "rejected").length,
              1,
            );
            dispatched += kits;
            histories++;
            let transport = kits,
              center = 0,
              received = 0,
              collected = 0;
            for (let step = 0; step < 12; step++) {
              const receipt = center === 0 || int(0, 1) === 0;
              const amount = int(0, receipt ? transport : center);
              const result = await service.event(
                f.c,
                movement,
                event(receipt ? "receipt" : "collection", amount),
              );
              assert.equal(result.status, 201);
              if (receipt) {
                transport -= amount;
                center += amount;
                received += amount;
              } else {
                center -= amount;
                collected += amount;
              }
              const actual = (await service.movement(f.c, movement)).balances;
              assert.equal(actual.dispatchedKits, kits);
              assert.equal(actual.transportBalanceKits, transport);
              assert.equal(actual.centerBalanceKits, center);
              assert.equal(kits, transport + center + collected);
              assert.equal(actual.receiptReportedKits, received);
              transitions++;
            }
          }
          assert.equal(
            (await service.snapshot(f.c, f.periodId)).input.regions.reduce(
              (s, r) => s + r.priorDispatchedKits,
              0,
            ),
            dispatched,
          );
          const [totals] =
            await db.admin`select sum(fulfilled_kits)::int fulfilled from fairshare.reservations where period_id=${f.periodId}`;
          assert.equal(totals.fulfilled, dispatched);
          assert.ok(dispatched <= f.stock);
        }
        console.log(
          JSON.stringify({
            generator: "multi-center-state/1",
            seed,
            campaigns: 6,
            histories,
            transitions,
          }),
        );
      },
    );
    await t.test(
      "closure after dispatch preserves ledger and blocks infeasible acceptance",
      async () => {
        const f = await fixture();
        await service.accept(f.c, randomUUID(), f.choice);
        const [r] = (await service.summary(f.c, f.periodId, undefined, 25))
          .reservations;
        await service.event(f.c, randomUUID(), {
          reservationId: r.id,
          eventKey: randomUUID(),
          eventType: "dispatch",
          quantityKits: f.stock,
          reason: "synthetic commitment",
          source: "campaign",
          reference: randomUUID(),
          provenance: "simulated",
          occurredAt: new Date().toISOString(),
        });
        const changed = structuredClone(f.request);
        changed.expectedRevision = (
          await service.snapshot(f.c, f.periodId)
        ).revision;
        changed.regions[0].prior_dispatched_kits = String(f.stock);
        changed.regions[0].capacity_kits = "0";
        changed.regions[0].status = "closed";
        await service.import(f.c, randomUUID(), changed);
        const snap = await service.snapshot(f.c, f.periodId);
        assert.equal(snap.input.regions[0].priorDispatchedKits, f.stock);
        await assert.rejects(
          service.accept(f.c, randomUUID(), {
            ...f.choice,
            expectedRevision: snap.revision,
          }),
          (e: any) => e.status === 422 && e.details.kind === "input_conflict",
        );
      },
    );
    await t.test(
      "import snapshot acceptance partial movement review replay and safe exports",
      async () => {
        const f = await fixture();
        const accepted = await f.call("/plans/accept", f.choice);
        assert.equal(accepted.status, 201, await accepted.clone().text());
        const saved = await accepted.json();
        responseSchemas.Acceptance.parse(saved);
        const summary = await f.call(`/periods/${f.periodId}/summary`);
        assert.equal(summary.status, 200);
        const [r] = (await summary.json()).reservations;
        assert.equal(Number(r.reserved_kits), f.stock);
        const movement = randomUUID(),
          received = int(7, 14),
          collected = int(1, 6);
        const event = (type: string, quantity: number) => ({
          reservationId: r.id,
          eventKey: randomUUID(),
          eventType: type,
          quantityKits: quantity,
          reason: "SYNTHETIC generated report",
          source: "campaign " + seed,
          reference: randomUUID(),
          provenance: "simulated",
          occurredAt: new Date().toISOString(),
        });
        let review: string;
        const dispatch = event("dispatch", f.stock);
        const first = await f.call(`/movements/${movement}/events`, dispatch);
        assert.equal(first.status, 201, await first.clone().text());
        const firstBody = await first.json();
        review = firstBody.reviewId;
        assert.equal(firstBody.balances.receiptReportedKits, null);
        assert.equal(
          Number(
            (await service.summary(f.c, f.periodId, undefined, 25))
              .reservations[0].fulfilled_kits,
          ),
          f.stock,
        );
        const duplicate = await f.call(
          `/movements/${movement}/events`,
          dispatch,
        );
        assert.deepEqual(await duplicate.json(), firstBody);
        for (const [type, n] of [
          ["receipt", received],
          ["collection", collected],
        ] as const) {
          const res = await f.call(
            `/movements/${movement}/events`,
            event(type, n),
          );
          assert.equal(res.status, 201, await res.clone().text());
        }
        const ledger = await service.movement(f.c, movement);
        assert.equal(ledger.balances.transportBalanceKits, f.stock - received);
        assert.equal(ledger.balances.centerBalanceKits, received - collected);
        responseSchemas.Movement.parse(JSON.parse(JSON.stringify(ledger)));
        const invalid = await f.call(
          `/movements/${movement}/events`,
          event("collection", f.stock + 1),
        );
        assert.equal(invalid.status, 422);
        assert.equal(
          (await service.movement(f.c, movement)).balances.centerBalanceKits,
          received - collected,
        );
        const reviewed = await f.call(
          "/reviews/" + review,
          {
            periodId: f.periodId,
            status: "resolved",
            reason: "SYNTHETIC carrier confirmed remaining kits in transit",
            provenance: "simulated",
          },
          "PATCH",
        );
        assert.equal(reviewed.status, 200, await reviewed.clone().text());
        const replay = await f.call("/receipts/" + saved.receiptId + "/replay");
        assert.equal(replay.status, 200);
        assert.equal((await replay.json()).status, "exact");
        responseSchemas.Replay.parse(
          await service.replay(f.c, saved.receiptId),
        );
        responseSchemas.Summary.parse(
          JSON.parse(
            JSON.stringify(
              await service.summary(f.c, f.periodId, undefined, 25),
            ),
          ),
        );
        for (const format of ["csv", "html"])
          assert.equal(
            (
              await f.call(
                "/receipts/" + saved.receiptId + "/export?format=" + format,
              )
            ).status,
            200,
          );
        const updated = await service.snapshot(f.c, f.periodId);
        assert.equal(updated.input.regions[0].priorDispatchedKits, f.stock);
      },
    );
    await t.test(
      "different-key race on same revision has one winner",
      async () => {
        const f = await fixture(),
          gate = barrier(2);
        service.hooks.afterCompute = gate;
        service2.hooks.afterCompute = gate;
        try {
          const results = await Promise.allSettled([
            service.accept(f.c, randomUUID(), f.choice),
            service2.accept(f.c, randomUUID(), f.choice),
          ]);
          assert.equal(
            results.filter((r) => r.status === "fulfilled").length,
            1,
          );
          assert.equal(
            results.filter((r) => r.status === "rejected").length,
            1,
          );
          assert.equal(
            (
              await db.admin`select count(*)::int n from fairshare.plans where period_id=${f.periodId}`
            )[0].n,
            1,
          );
        } finally {
          service.hooks = {};
          service2.hooks = {};
        }
      },
    );
    await t.test(
      "same-key race, lost response replay, changed payload and stale rejection",
      async () => {
        const f = await fixture(),
          gate = barrier(2),
          key = randomUUID();
        service.hooks.afterCompute = gate;
        service2.hooks.afterCompute = gate;
        let results;
        try {
          results = await Promise.all([
            service.accept(f.c, key, f.choice),
            service2.accept(f.c, key, f.choice),
          ]);
        } finally {
          service.hooks = {};
          service2.hooks = {};
        }
        assert.deepEqual(results[0], results[1]);
        assert.deepEqual(await service.accept(f.c, key, f.choice), results[0]);
        await assert.rejects(
          service.accept(f.c, key, {
            ...f.choice,
            reason: "Different content",
          }),
        );
        await assert.rejects(service.accept(f.c, randomUUID(), f.choice));
        assert.equal(
          (
            await db.admin`select count(*)::int n from fairshare.reservations where period_id=${f.periodId}`
          )[0].n,
          1,
        );
      },
    );
    await t.test(
      "failure after all writes rolls back plan reservations receipt audit and idempotency",
      async () => {
        const f = await fixture(),
          key = randomUUID();
        service.hooks.beforeCommit = async () => {
          throw new Error("deliberate pre-commit fault");
        };
        try {
          await assert.rejects(service.accept(f.c, key, f.choice));
        } finally {
          service.hooks = {};
        }
        for (const table of [
          "plans",
          "allocations",
          "reservations",
          "decision_receipts",
        ])
          assert.equal(
            (
              await db.admin.unsafe(
                `select count(*)::int n from fairshare.${table} where period_id=$1`,
                [f.periodId],
              )
            )[0].n,
            0,
          );
        assert.equal(
          (
            await db.admin`select count(*)::int n from fairshare.idempotency_records where request_key=${key}`
          )[0].n,
          0,
        );
        assert.equal(
          (await service.snapshot(f.c, f.periodId)).revision,
          f.choice.expectedRevision,
        );
      },
    );
    await t.test(
      "cross-organization API and direct SQL, missing context, revoked membership and bad JWT",
      async () => {
        const a = await fixture(),
          b = await fixture(),
          accepted = await service.accept(a.c, randomUUID(), a.choice),
          receipt = accepted.body.receiptId;
        for (const path of [
          `/periods/${a.periodId}/snapshot`,
          `/periods/${a.periodId}/summary`,
          `/receipts/${receipt}/replay`,
          `/receipts/${receipt}/export?format=csv`,
        ])
          assert.equal((await b.call(path)).status, 404, path);
        assert.equal((await b.call("/plans/accept", a.choice)).status, 404);
        await repo.transaction(b.c, async (tx) => {
          assert.equal(
            (
              await tx`select * from fairshare.plans where period_id=${a.periodId}::uuid`
            ).length,
            0,
          );
        });
        await assert.rejects(
          repo.transaction(
            b.c,
            (tx) => tx`select fairshare.lock_period(${a.periodId}::uuid)`,
          ),
          (e: any) => e.code === "P0002",
        );
        await assert.rejects(
          repo.transaction(
            b.c,
            (tx) =>
              tx`update fairshare.planning_periods set revision=99 where id=${a.periodId}::uuid`,
          ),
          (e: any) => e.code === "42501",
        );
        assert.equal((await sql`select * from fairshare.plans`).length, 0);
        assert.equal(
          (
            await a.call(`/periods/${a.periodId}/snapshot`, undefined, "GET", {
              "X-Organization-Id": "",
            })
          ).status,
          403,
        );
        assert.equal(
          (
            await a.call(`/periods/${a.periodId}/snapshot`, undefined, "GET", {
              Authorization: "Bearer corrupted",
            })
          ).status,
          401,
        );
        await db.admin`update fairshare.memberships set active=false where organization_id=${a.c.organizationId}`;
        assert.equal(
          (await a.call(`/periods/${a.periodId}/snapshot`)).status,
          403,
        );
      },
    );
    await t.test("bounded payloads and pagination", async () => {
      const f = await fixture();
      assert.equal(
        (await f.call("/imports", { huge: "a".repeat(262145) })).status,
        413,
      );
      assert.equal(
        (await f.call(`/periods/${f.periodId}/summary?limit=101`)).status,
        422,
      );
    });
    await t.test(
      "capacity change invalidates concurrent acceptance and old dispatch reservation",
      async () => {
        const f = await fixture();
        let resume!: () => void, computed!: () => void;
        const reached = new Promise<void>((r) => (computed = r)),
          hold = new Promise<void>((r) => (resume = r));
        service.hooks.afterCompute = async () => {
          computed();
          await hold;
        };
        const accepting = service.accept(f.c, randomUUID(), f.choice);
        await reached;
        const changed = structuredClone(f.request);
        changed.expectedRevision = f.choice.expectedRevision;
        changed.regions[0].capacity_kits = String(int(8, 17));
        await service2.import(f.c, randomUUID(), changed);
        resume();
        await assert.rejects(accepting);
        service.hooks = {};
        const snap = await service.snapshot(f.c, f.periodId);
        await service.accept(f.c, randomUUID(), {
          ...f.choice,
          expectedRevision: snap.revision,
        });
        const [res] = (await service.summary(f.c, f.periodId, undefined, 25))
          .reservations;
        changed.expectedRevision = (
          await service.snapshot(f.c, f.periodId)
        ).revision;
        changed.regions[0].capacity_kits = "0";
        changed.regions[0].status = "closed";
        await service.import(f.c, randomUUID(), changed);
        await assert.rejects(
          service2.event(f.c, randomUUID(), {
            reservationId: res.id,
            eventKey: randomUUID(),
            eventType: "dispatch",
            quantityKits: 1,
            reason: "synthetic stale dispatch",
            source: "synthetic",
            reference: "synthetic",
            provenance: "simulated",
            occurredAt: new Date().toISOString(),
          }),
        );
        assert.equal(
          (await service.snapshot(f.c, f.periodId)).input.regions[0]
            .priorDispatchedKits,
          0,
        );
      },
    );
    await t.test(
      "operator center scope, confirmed zero, delayed reports and exact correction",
      async () => {
        const f = await fixture();
        await service.accept(f.c, randomUUID(), f.choice);
        const [r] = (await service.summary(f.c, f.periodId, undefined, 25))
          .reservations;
        const user = randomUUID(),
          membership = randomUUID();
        await db.admin`insert into auth.users values(${user})`;
        await db.admin`insert into fairshare.memberships(organization_id,id,user_id,display_name,role,provenance) values(${f.c.organizationId},${membership},${user},'SYNTHETIC operator','operator','reported')`;
        const operator = { ...f.c, actorId: user },
          movement = randomUUID();
        const event = (eventType: any, quantityKits: number) => ({
          reservationId: r.id,
          eventKey: randomUUID(),
          eventType,
          quantityKits,
          reason: "SYNTHETIC fresh history",
          source: "synthetic",
          reference: randomUUID(),
          provenance: "simulated" as const,
          occurredAt: new Date(Date.now() - int(1000, 90000)).toISOString(),
        });
        await service.event(f.c, movement, event("dispatch", f.stock));
        await assert.rejects(
          service.event(operator, movement, event("receipt", 0)),
        );
        await repo.transaction(operator, async (tx) => {
          assert.equal(
            (
              await tx`select * from fairshare.movement_events where movement_id=${movement}::uuid`
            ).length,
            0,
          );
          assert.equal(
            (
              await tx`select * from fairshare.reviews where movement_id=${movement}::uuid`
            ).length,
            0,
          );
        });
        await db.admin`insert into fairshare.center_operators values(${f.c.organizationId},${r.center_id},${membership})`;
        const operatorWorkspace = await service.workspace(operator, f.periodId);
        assert.equal(operatorWorkspace.snapshot, null);
        assert.equal(operatorWorkspace.receipts.length, 0);
        assert.equal(operatorWorkspace.centers.length, 1);
        assert.equal(operatorWorkspace.centers[0].id, r.center_id);
        await service.event(operator, movement, event("receipt", 0));
        assert.equal(
          (await service.movement(operator, movement)).balances
            .receiptReportedKits,
          0,
        );
        const quantity = int(5, 11),
          received = await service.event(
            operator,
            movement,
            event("receipt", quantity),
          );
        await assert.rejects(
          service.event(operator, movement, {
            ...event("receipt", quantity),
            reversesEventId: received.body.eventId as string,
          }),
        );
        await service.event(f.c, movement, {
          ...event("receipt", quantity),
          reversesEventId: received.body.eventId as string,
        });
        assert.equal(
          (await service.movement(operator, movement)).balances
            .centerBalanceKits,
          0,
        );
        const conflict = await service.event(
          operator,
          movement,
          event("collection", 1),
        );
        assert.equal(conflict.status, 422);
        const transit = int(1, f.stock - 1);
        await service.event(operator, movement, event("in_transit", transit));
        assert.equal(
          (await service.movement(operator, movement)).balances
            .unexplainedTransportKits,
          f.stock - transit,
        );
        const operatorToken = await token(user);
        assert.equal(
          (
            await f.call("/plans/accept", f.choice, "POST", {
              Authorization: "Bearer " + operatorToken,
            })
          ).status,
          403,
        );
      },
    );
  } finally {
    await sql.end();
    await sql2.end();
    await db.stop();
  }
  latency.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      workload: "native PG + in-process Hono, generated API calls",
      samples: latency.length,
      p50Ms: latency[Math.floor(latency.length * 0.5)],
      p95Ms: latency[Math.floor(latency.length * 0.95)],
      seed,
    }),
  );
});
