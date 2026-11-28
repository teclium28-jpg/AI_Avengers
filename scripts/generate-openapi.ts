// Generate OpenAPI from the same request schemas used by Hono.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  acceptRequest,
  acceptRequestShape,
  importRequest,
  eventRequest,
  reviewRequest,
} from "../apps/api/src/contracts.ts";

const uuid = z.string().uuid(),
  text = z.string(),
  kit = z.number().int().nonnegative();
const nullableKit = kit.nullable(),
  provenance = z.enum(["reported", "simulated"]);
const json = z.json(),
  date = z
    .string()
    .describe("UTC timestamp serialized by PostgreSQL or ISO 8601");
const finding = z.object({ code: text, eventId: uuid, message: text });
const event = z.object({
  id: uuid,
  eventType: z.enum([
    "dispatch",
    "receipt",
    "collection",
    "in_transit",
    "loss_transit",
    "loss_center",
    "return",
    "return_center",
  ]),
  quantityKits: kit,
  reversesEventId: uuid.nullable().optional(),
  occurredAt: date,
  recordedAt: date,
  reason: text,
  source: text,
});
const balances = z.object({
  valid: z.boolean(),
  findings: z.array(finding),
  dispatchedKits: kit,
  receiptReportedKits: nullableKit,
  collectionReportedKits: nullableKit,
  transportBalanceKits: z.number(),
  centerBalanceKits: z.number(),
  reportedInTransitKits: nullableKit,
  unexplainedTransportKits: z.number(),
  knownLossKits: kit,
  returnedKits: kit,
  timeline: z.array(
    event.extend({ state: z.enum(["correction", "reversed", "active"]) }),
  ),
});
const region = z.object({
  periodId: text,
  regionId: text,
  regionName: text,
  centerId: text,
  demandKits: kit,
  capacityKits: kit,
  priorDispatchedKits: kit,
  status: z.enum(["open", "closed"]),
  provenance,
});
const snapshot = z.object({
  organizationId: uuid,
  periodId: uuid,
  revision: kit,
  input: z.object({ periodId: text, stockKits: kit, regions: z.array(region) }),
  provenance,
  assumptions: z.array(text),
  sources: z.object({ stock: json, regions: z.array(json) }),
});
const allocation = z
  .object({
    regionId: text,
    allocatedKits: kit,
    newlyAllocatedKits: kit,
    coverage: z.number().nullable(),
    boundByCapacity: z.boolean(),
  })
  .passthrough();
const result = z
  .object({
    periodId: text,
    totalStockKits: kit,
    totalAllocatedKits: kit,
    unallocatedKits: kit,
    allocations: z.array(allocation),
  })
  .passthrough();
const evaluation = z
  .object({
    feasible: z.boolean(),
    feasibility: z.array(json),
    policy: z.object({ status: text, findings: z.array(json) }),
  })
  .passthrough();
const comparison = z.object({
  ok: z.literal(true),
  fairness: result,
  baseline: result,
  equalAllocations: z.boolean(),
  differences: z.array(
    z.object({ regionId: text, fairnessMinusBaselineKits: z.number() }),
  ),
  metrics: z.object({ fairness: json, baseline: json }),
  evaluation: z.object({ fairness: evaluation, baseline: evaluation }),
});
const record = z.object({
  ok: z.literal(true),
  formatVersion: text,
  snapshot,
  choice: acceptRequestShape.pick({
    algorithm: true,
    reason: true,
    overrides: true,
  }),
  policyVersion: text,
  engineVersion: text,
  result,
  comparison,
  validation: evaluation,
});
const failure = z
  .object({ ok: z.literal(false), kind: text, findings: z.array(json) })
  .passthrough();
const write = z.object({
  revision: kit,
  planId: uuid.nullable(),
  receiptId: uuid.nullable(),
  reviewId: uuid.nullable(),
});
const error = z
  .object({
    error: z.object({
      code: text,
      message: text,
      requestId: uuid,
      details: json.optional(),
    }),
  })
  .passthrough();
const reservation = z.object({
  organization_id: uuid,
  id: uuid,
  period_id: uuid,
  plan_id: uuid,
  region_id: uuid,
  center_id: uuid,
  reserved_kits: z.string(),
  fulfilled_kits: z.string(),
  released_kits: z.string(),
  created_at: date,
});
const movement = z.object({
  organization_id: uuid,
  id: uuid,
  period_id: uuid,
  reservation_id: uuid,
  region_id: uuid,
  center_id: uuid,
  reference: text,
  provenance,
  created_by: uuid,
  created_at: date,
});
const review = z.object({
  organization_id: uuid,
  id: uuid,
  period_id: uuid,
  movement_id: uuid.nullable(),
  plan_id: uuid.nullable(),
  status: z.enum(["open", "in_review", "resolved", "dismissed"]),
  reason: text,
  resolution_reason: text.nullable(),
  created_by: uuid,
  resolved_by: uuid.nullable(),
  provenance,
  created_at: date,
  updated_at: date,
  resolved_at: date.nullable(),
});
// JSONB evidence is intentionally extensible; scalar wire fields are explicit.
const audit = z.object({
  organization_id: uuid,
  id: uuid,
  period_id: uuid,
  actor_id: uuid,
  action: text,
  request_id: uuid,
  details: json,
  provenance,
  occurred_at: date,
});
const center = z.object({ id: uuid, code: text, name: text });
const period = z.object({
  id: uuid,
  code: text,
  status: z.enum(["open", "closed"]),
  revision: kit,
});
const movementEvidence = z.object({
  movement,
  balances,
  reviews: z.array(review),
  conflictingReports: z.array(
    z.object({
      id: uuid,
      organization_id: uuid,
      period_id: uuid,
      movement_id: uuid,
      event_key: uuid,
      actor_id: uuid,
      payload: json,
      findings: json,
      recorded_at: date,
    }),
  ),
  reviewHistory: z.array(audit),
});
const movementSummary = movement.pick({
  id: true,
  center_id: true,
  reservation_id: true,
  reference: true,
});
const movementPage = z.object({
  movements: z.array(movementSummary),
  nextCursor: uuid.nullable(),
});
const centerBalance = z.object({
  centerId: text,
  centerName: text,
  shipments: kit,
  receiptReports: kit,
  collectionReports: kit,
  transitReports: kit,
  dispatchedKits: kit,
  receivedKits: nullableKit,
  collectedKits: nullableKit,
  inTransitKits: nullableKit,
  transitLossKits: kit,
  centerLossKits: kit,
  transitReturnKits: kit,
  centerReturnKits: kit,
  unresolvedKits: kit,
  remainingInCenterKits: kit,
});
export const responseSchemas = {
  Session: z.object({
    actorId: uuid,
    organizationId: uuid,
    organizationName: text,
    role: z.enum(["coordinator", "operator", "reviewer"]),
    displayName: text,
    centers: z.array(center),
    periods: z.array(period),
  }),
  Workspace: z.object({
    period: period.extend({ provenance }),
    snapshot: snapshot.nullable(),
    centers: z.array(center),
    reservations: z.array(reservation),
    receipts: z.array(
      z.object({
        id: uuid,
        fingerprint: text,
        algorithm: text,
        engine_version: text,
        reason: text,
        created_at: date,
        accepted_revision: kit,
        accepted_by: uuid,
      }),
    ),
    ...movementPage.shape,
    balances: z.array(centerBalance),
    truncated: z.object({
      reservations: z.boolean(),
      receipts: z.boolean(),
      movements: z.boolean(),
    }),
    limits: z.object({ reservations: kit, receipts: kit, movements: kit }),
  }),
  AcceptRequest: acceptRequest,
  ImportRequest: importRequest,
  EventRequest: eventRequest,
  ReviewRequest: reviewRequest,
  Error: error,
  Snapshot: snapshot,
  WriteResult: write,
  Acceptance: write.extend({ fingerprint: z.string().regex(/^[a-f0-9]{64}$/) }),
  EventResult: write.extend({ eventId: uuid, movementId: uuid, balances }),
  Summary: z.object({
    reservations: z.array(reservation),
    nextCursor: uuid.nullable(),
  }),
  Movement: movementEvidence,
  MovementPage: movementPage,
  Replay: z.union([
    z.object({ status: z.literal("tampered") }),
    z.object({ status: z.literal("mismatch") }),
    z.object({
      status: z.literal("engine_unavailable"),
      recordedEngineVersion: text,
    }),
    z.object({
      status: z.literal("exact"),
      replayed: record,
      current: z.union([record, failure]).nullable().optional(),
      changed: z.boolean().optional(),
      changes: z
        .array(
          z.object({
            code: text,
            whyItMatters: text,
            regionIds: z.array(text),
            before: json,
            after: json,
          }),
        )
        .optional(),
      differences: z
        .array(
          z.object({ regionId: text, before: nullableKit, after: nullableKit }),
        )
        .optional(),
      currentUnavailable: z.object({ code: text, message: text }).optional(),
    }),
  ]),
};
const ref = (name: string) => ({ $ref: "#/components/schemas/" + name });
const response = (name: string, description = name) => ({
  description,
  content: { "application/json": { schema: ref(name) } },
});
const responses = (name: string, status = "200") => ({
  [status]: response(name),
  default: { $ref: "#/components/responses/error" },
});
const body = (name: string) => ({
  required: true,
  content: { "application/json": { schema: ref(name) } },
});
const id = { $ref: "#/components/parameters/id" },
  key = { $ref: "#/components/parameters/key" };
const paths = {
  "/session": { get: { responses: responses("Session") } },
  "/periods/{id}/workspace": {
    parameters: [id],
    get: { responses: responses("Workspace", "200") },
  },
  "/health": {
    get: {
      security: [],
      responses: {
        "200": {
          description: "Liveness only",
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["status", "stage"],
                properties: {
                  status: { const: "ok" },
                  stage: { const: "scaffold" },
                },
              },
            },
          },
        },
      },
    },
  },
  "/periods/{id}/snapshot": {
    parameters: [id],
    get: { responses: responses("Snapshot") },
  },
  "/imports": {
    post: {
      parameters: [key],
      requestBody: body("ImportRequest"),
      responses: responses("WriteResult", "201"),
    },
  },
  "/plans/accept": {
    post: {
      parameters: [key],
      requestBody: body("AcceptRequest"),
      responses: responses("Acceptance", "201"),
    },
  },
  "/movements/{id}/events": {
    parameters: [id],
    post: {
      requestBody: body("EventRequest"),
      responses: {
        ...responses("EventResult", "201"),
        "422": response(
          "Error",
          "Validation error or immutable conflicting report; ledger unchanged",
        ),
      },
    },
  },
  "/movements/{id}": {
    parameters: [id],
    get: { responses: responses("Movement") },
  },
  "/reviews/{id}": {
    parameters: [id],
    patch: {
      parameters: [key],
      requestBody: body("ReviewRequest"),
      responses: responses("WriteResult"),
    },
  },
  "/periods/{id}/summary": {
    parameters: [id],
    get: {
      parameters: [
        {
          name: "cursor",
          in: "query",
          schema: { type: "string", format: "uuid" },
        },
        {
          name: "limit",
          in: "query",
          schema: { type: "integer", minimum: 1, maximum: 100, default: 25 },
        },
      ],
      responses: responses("Summary"),
    },
  },
  "/periods/{id}/movements": {
    parameters: [id],
    get: {
      parameters: [
        {
          name: "cursor",
          in: "query",
          schema: { type: "string", format: "uuid" },
        },
        {
          name: "limit",
          in: "query",
          schema: { type: "integer", minimum: 1, maximum: 100, default: 25 },
        },
      ],
      responses: responses("MovementPage"),
    },
  },
  "/receipts/{id}/replay": {
    parameters: [id],
    get: { responses: responses("Replay") },
  },
  "/receipts/{id}/export": {
    parameters: [id],
    get: {
      parameters: [
        {
          name: "format",
          in: "query",
          required: true,
          schema: { type: "string", enum: ["csv", "html"] },
        },
      ],
      responses: {
        "200": {
          description: "Escaped downloadable receipt",
          headers: { "Content-Disposition": { schema: { type: "string" } } },
          content: {
            "text/csv": { schema: { type: "string" } },
            "text/html": { schema: { type: "string" } },
          },
        },
        default: { $ref: "#/components/responses/error" },
      },
    },
  },
};
const document = {
  openapi: "3.1.0",
  info: {
    title: "FairShare backend",
    version: "1.0.0",
    description:
      "Generated by scripts/generate-openapi.ts. Inclusive period totals; database numeric kit quantities are strings in raw rows. JSONB evidence and engine detail objects retain versioned extension fields. See backend-handoff.md for authorization and accounting.",
  },
  servers: [{ url: "/api/v1" }],
  security: [{ bearerAuth: [], organization: [] }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      organization: { type: "apiKey", in: "header", name: "X-Organization-Id" },
    },
    parameters: {
      id: {
        name: "id",
        in: "path",
        required: true,
        schema: { type: "string", format: "uuid" },
      },
      key: {
        name: "Idempotency-Key",
        in: "header",
        required: true,
        schema: { type: "string", format: "uuid" },
      },
    },
    responses: {
      error: response(
        "Error",
        "Structured 401/403/404/409/413/422/429/503 error; 429 includes Retry-After: 60",
      ),
    },
    schemas: Object.fromEntries(
      Object.entries(responseSchemas).map(([name, schema]) => {
        const { $schema, ...value } = z.toJSONSchema(schema);
        // Zod's recursive JSON definitions are relative to an individual schema root.
        // Rebase them when embedding that schema inside OpenAPI components.
        const embedded = JSON.parse(
          JSON.stringify(value, (key, v) =>
            key === "$ref" && typeof v === "string" && v.startsWith("#/$defs/")
              ? "#/components/schemas/" + name + v.slice(1)
              : v,
          ),
        );
        return [name, embedded];
      }),
    ),
  },
  paths,
};
// JSON is valid YAML 1.2; retain the established documentation path.
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  writeFileSync(
    new URL("../docs/openapi.yaml", import.meta.url),
    JSON.stringify(document, null, 2) + "\n",
  );
  console.log("Generated docs/openapi.yaml");
}
