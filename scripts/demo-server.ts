/** Explicit loopback-only synthetic rehearsal. Never imported by the production Worker. */
import { createServer } from "vite";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { generateKeyPair, exportJWK, createLocalJWKSet, SignJWT } from "jose";
import { startDatabase } from "../tests/backend/postgres.mjs";
import { Repository } from "../apps/api/src/repository.ts";
import { DecisionService } from "../apps/api/src/service.ts";
import { createApp } from "../apps/api/src/index.ts";

const db = await startDatabase(),
  sql = db.connect(),
  service = new DecisionService(new Repository(sql));
const organizationId = randomUUID();
const { privateKey, publicKey } = await generateKeyPair("ES256");
const issuer = "http://127.0.0.1:5173/synthetic-auth",
  jwk = await exportJWK(publicKey);
const app = createApp({
  service,
  issuer,
  getKey: createLocalJWKSet({
    keys: [{ ...jwk, kid: "synthetic-demo", alg: "ES256" }],
  }),
});
const users = new Map<string, { id: string; member: string; role: string }>();
await db.admin`insert into fairshare.organizations(id,name,provenance) values(${organizationId},'SYNTHETIC FairShare rehearsal','simulated')`;
for (const role of ["coordinator", "operator", "reviewer"]) {
  const id = randomUUID(),
    member = randomUUID();
  users.set(role + "@example.test", { id, member, role });
  await db.admin`insert into auth.users values(${id})`;
  await db.admin`insert into fairshare.memberships(organization_id,id,user_id,display_name,role,provenance) values(${organizationId},${member},${id},${"Synthetic " + role},${role},'reported')`;
}
const coordinator = users.get("coordinator@example.test")!;
async function newPeriod(code: string, empty = false) {
  const periodId = randomUUID();
  await db.admin`insert into fairshare.planning_periods(organization_id,id,code,starts_at,ends_at,provenance) values(${organizationId},${periodId},${code},now(),now()+interval '1 day','simulated')`;
  if (empty) return { periodId, code };
  await service.import(
    { organizationId, actorId: coordinator.id, requestId: randomUUID() },
    randomUUID(),
    {
      periodId,
      expectedRevision: 0,
      provenance: "simulated",
      stock: {
        period_id: code,
        stock_kits: "120",
        stock_type: "confirmed",
        source: "SYNTHETIC rehearsal",
        as_of_date: new Date().toISOString(),
      },
      regions: ["A", "B", "C"].map((id) => ({
        period_id: code,
        region_id: id,
        region_name: "Synthetic Region " + id,
        center_id: "CTR-" + id,
        demand_kits: "60",
        capacity_kits: id === "B" ? "40" : "60",
        prior_dispatched_kits: "0",
        status: "open",
        reported_or_simulated: "simulated",
      })),
    },
  );
  return { periodId, code };
}
await newPeriod("2026-W46");
await db.admin`insert into fairshare.center_operators select organization_id,id,${users.get("operator@example.test")!.member}::uuid from fairshare.centers where organization_id=${organizationId} and code='CTR-B'`;
const vite = await createServer({
  root: resolve("apps/web"),
  configFile: resolve("apps/web/vite.config.ts"),
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  define: { "import.meta.env.VITE_LOCAL_DEMO": "true" },
  plugins: [
    {
      name: "synthetic-loopback-backend",
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (!req.url?.startsWith("/api/") && !req.url?.startsWith("/__demo/"))
            return next();
          try {
            // Reject DNS-rebinding/non-loopback Host requests as well as external binds.
            if (
              !["127.0.0.1:5173", "localhost:5173"].includes(
                req.headers.host ?? "",
              )
            ) {
              res.statusCode = 403;
              res.end();
              return;
            }
            res.setHeader("Cache-Control", "no-store");
            if (
              req.headers.origin &&
              !["http://127.0.0.1:5173", "http://localhost:5173"].includes(
                req.headers.origin,
              )
            ) {
              res.statusCode = 403;
              res.end();
              return;
            }
            if (req.url === "/__demo/config") {
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ organizationId, synthetic: true }));
              return;
            }
            const chunks: Buffer[] = [];
            let size = 0;
            for await (const chunk of req) {
              size += chunk.length;
              if (size > 262144) {
                res.statusCode = 413;
                res.end();
                return;
              }
              chunks.push(Buffer.from(chunk));
            }
            const body = Buffer.concat(chunks);
            if (
              ["/__demo/new-period", "/__demo/new-period?empty=1"].includes(
                req.url!,
              ) &&
              req.method === "POST"
            ) {
              const period = await newPeriod(
                "synthetic-" + randomUUID().slice(0, 8),
                req.url.endsWith("?empty=1"),
              );
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify(period));
              return;
            }
            if (req.url === "/__demo/login" && req.method === "POST") {
              const data = JSON.parse(body.toString()),
                user = users.get(String(data.email).toLowerCase());
              if (!user || data.password !== "demo-only") {
                res.statusCode = 401;
                res.end(
                  JSON.stringify({
                    error: "Use the displayed synthetic rehearsal credentials.",
                  }),
                );
                return;
              }
              const token = await new SignJWT({})
                .setProtectedHeader({ alg: "ES256", kid: "synthetic-demo" })
                .setSubject(user.id)
                .setIssuer(issuer)
                .setAudience("authenticated")
                .setIssuedAt()
                .setExpirationTime("2h")
                .sign(privateKey);
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ token, organizationId }));
              return;
            }
            const headers = new Headers();
            for (const [key, value] of Object.entries(req.headers))
              if (value)
                headers.set(
                  key,
                  Array.isArray(value) ? value.join(",") : value,
                );
            const response = await app.request(
              "http://127.0.0.1:5173" + req.url,
              { method: req.method, headers, ...(body.length ? { body } : {}) },
            );
            res.statusCode = response.status;
            response.headers.forEach((value, key) => res.setHeader(key, value));
            res.end(Buffer.from(await response.arrayBuffer()));
          } catch {
            res.statusCode = 500;
            res.end(
              JSON.stringify({ error: "Synthetic rehearsal server error" }),
            );
          }
        });
      },
    },
  ],
});
await vite.listen();
console.log(
  "Synthetic FairShare rehearsal: http://127.0.0.1:5173 — coordinator@example.test / operator@example.test / reviewer@example.test; password demo-only. No hosted data is used.",
);
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await vite.close();
  await sql.end();
  await db.stop();
  process.exit(0);
}
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
