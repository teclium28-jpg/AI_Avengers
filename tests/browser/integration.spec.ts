import { readFile } from "node:fs/promises";
import { parseCsv } from "@fairshare/domain";
import { test, expect, type Page } from "@playwright/test";
import { randomInt } from "node:crypto";
async function login(page: Page, role: string) {
  await page.getByLabel("Staff email").fill(role + "@example.test");
  await page.getByLabel("Password", { exact: true }).fill("demo-only");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Refresh server data" }),
  ).toBeVisible();
}
async function logout(page: Page) {
  await page
    .getByRole("button")
    .filter({ has: page.getByText("Synthetic ", { exact: false }) })
    .last()
    .click();
  await page.getByRole("button", { name: "Lock Terminal & Sign Out" }).click();
  await expect(
    page.getByRole("heading", { name: "Sign in to FairShare" }),
  ).toBeVisible();
}
async function movement(
  page: Page,
  type: string,
  kits: number,
  reference: string,
) {
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Fact type").selectOption(type);
  const select = dialog.getByLabel(
    type === "dispatch" ? "Reservation" : "Shipment",
    { exact: true },
  );
  const option =
    type === "dispatch"
      ? select.locator("option").filter({ hasText: "CTR-B" })
      : select.locator("option").filter({ hasText: reference });
  await select.selectOption((await option.first().getAttribute("value"))!);
  await dialog.getByLabel("Quantity (whole kits)").fill(String(kits));
  await dialog.getByLabel("Waybill / reference").fill(reference);
  await dialog
    .getByLabel("Report source / carrier")
    .fill("Synthetic browser campaign");
  await dialog
    .getByLabel("Reason / explanation")
    .fill("Generated end-to-end physical report");
  await dialog.getByRole("button", { name: "Save movement" }).click();
  await expect(dialog).toHaveCount(0);
}

test("a rename is rejected and a fresh server snapshot retains the registered name", async ({
  page,
}) => {
  const period = await (await page.request.post("/__demo/new-period")).json();
  await page.goto("/");
  await login(page, "coordinator");
  await page.getByLabel("Planning period").selectOption(period.periodId);
  await page.getByRole("button", { name: "Data Intake & Batching" }).click();
  await page
    .getByRole("button", { name: "Load synthetic 3-region example" })
    .click();
  const regions = page.getByLabel("Regions CSV", { exact: true });
  await regions.fill(
    (await regions.inputValue()).replace("Synthetic Region A", "Renamed A"),
  );
  await page.getByRole("button", { name: "Review validated draft" }).click();
  await page.getByLabel(/I confirm these/).check();
  await page
    .getByRole("button", { name: "Save confirmed inputs", exact: true })
    .click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Use the registered name" }),
  ).toContainText("Synthetic Region A");
  await page.reload();
  await page.getByRole("button", { name: "Open allocation studio" }).click();
  await expect(
    page.getByText("Synthetic Region A", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: /Preview statewide/ }).click();
  await expect(page.getByText(/Preview only. This scenario/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Commit Plan/ }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Save confirmed inputs", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Return to current period" }).click();
  await expect(page.getByRole("button", { name: /Commit Plan/ })).toBeEnabled();
});
test("fresh UI intake → verified acceptance → operator reports → review → receipt replay/export → reload", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const stock = randomInt(114, 123),
    capacity = randomInt(21, 31),
    reference = "SYN-" + randomInt(100000, 999999);
  console.log(JSON.stringify({ synthetic: true, stock, capacity, reference }));
  const periodResponse = await page.request.post("/__demo/new-period");
  expect(periodResponse.ok()).toBeTruthy();
  const period = await periodResponse.json();
  await page.goto("/");
  await login(page, "coordinator");
  await page
    .getByRole("combobox", { name: "Planning period" })
    .selectOption(period.periodId);
  await expect(page.locator("aside")).toHaveCSS("display", "flex");
  await page.getByRole("button", { name: "Data Intake & Batching" }).click();
  await page
    .getByLabel("Regions CSV", { exact: true })
    .fill(
      "period_id,region_id,region_name,center_id,demand_kits,capacity_kits,prior_dispatched_kits,status,reported_or_simulated\n" +
        ["A", "B", "C"]
          .map(
            (id) =>
              `${period.code},${id},Synthetic Region ${id},CTR-${id},70,${id === "B" ? capacity : 70},0,open,${id === "A" ? "reported" : "simulated"}`,
          )
          .join("\n"),
    );
  await page
    .getByLabel("Stock CSV", { exact: true })
    .fill(
      `period_id,stock_kits,stock_type,source,as_of_date\n${period.code},${stock},confirmed,Synthetic generated browser case,2024-01-15`,
    );
  await page.getByRole("button", { name: "Review validated draft" }).click();
  await expect(page.getByLabel("Input source", { exact: true })).toHaveValue(
    "Synthetic generated browser case",
  );
  await page.getByLabel(/I confirm these/).check();
  await page
    .getByRole("button", { name: "Save confirmed inputs", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Confirmed inputs saved" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Commit Plan/ }).click();
  await page
    .locator("textarea")
    .fill("Accept freshly generated capacity scenario after review");
  // The server commits, but its first response is lost. The retry must replay it.
  await page.route(
    "**/api/v1/plans/accept",
    async (route) => {
      await route.fetch();
      await route.abort("failed");
    },
    { times: 1 },
  );
  await page
    .getByRole("button", { name: /Publish Revision/ })
    .last()
    .click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Cannot reach the server" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /Publish Revision/ })
    .last()
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Plan accepted by the server" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Record Waybill", exact: true })
    .click();
  await movement(page, "dispatch", capacity, reference);
  await logout(page);
  await login(page, "operator");
  await expect(
    page.getByRole("button", { name: "Data Intake & Batching" }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Confirm Truck Arrival", exact: true })
    .first()
    .click();
  await movement(page, "receipt", capacity - 5, reference);
  await page
    .getByRole("button", { name: "Confirm Truck Arrival", exact: true })
    .first()
    .click();
  await movement(page, "collection", capacity - 10, reference);
  for (const [type, kits] of [
    ["return", 5],
    ["return_center", 2],
  ] as const) {
    await page
      .getByRole("button", { name: "Confirm Truck Arrival", exact: true })
      .first()
      .click();
    await movement(page, type, kits, reference);
  }
  const report = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Safe CSV" }).click();
  const path = await (await report).path();
  const [balance] = parseCsv(await readFile(path!, "utf8"));
  expect(balance["Transit returns"]).toBe("5");
  expect(balance["Center returns"]).toBe("2");
  expect(balance["Unresolved transport"]).toBe("0");
  expect(balance["Center balance"]).toBe("3");
  await expect(page.getByText(/transit returns \+ unresolved/i)).toBeVisible();
  await expect(
    page.getByText("Unknown", { exact: true }).first(),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText(reference, { exact: false }).first(),
  ).toBeVisible();
  await logout(page);
  await login(page, "reviewer");
  await page.getByRole("button", { name: "Review Discrepancies" }).click();
  await page.locator("summary").filter({ hasText: reference }).click();
  await page.getByLabel("Review status").first().selectOption("in_review");
  await page
    .getByLabel("Review reason")
    .first()
    .fill("Carrier contacted about five unresolved kits");
  await page
    .getByRole("button", { name: "Save review", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Review status saved" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Audit Trail & Receipts" }).click();
  await expect(
    page.getByText(
      "Recorded decision replayed exactly; content fingerprint matches.",
    ),
  ).toBeVisible();
  const allocationRows = page.locator("tbody tr");
  await expect(
    page.getByRole("combobox", { name: "Accepted revision" }).locator("option"),
  ).toHaveCount(1);
  await expect(allocationRows).toHaveCount(3);
  await expect(
    allocationRows.filter({
      has: page.getByRole("cell", { name: "B", exact: true }),
    }),
  ).toContainText(String(capacity));
  await page.getByText("Confirmed input evidence", { exact: true }).click();
  await expect(
    page.getByText(/Stock source: Synthetic generated browser case/),
  ).toContainText("2024-01-15");
  await expect(
    page.getByText("Synthetic Region A (A) · reported", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Synthetic Region B (B) · simulated", { exact: true }),
  ).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV", exact: true }).click();
  expect((await downloaded).suggestedFilename()).toMatch(/\.csv$/);
  await page.screenshot({
    path: "test-results/integrated-app.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("new center assignment persists and mobile login remains usable", async ({
  page,
}) => {
  await page.request.post("/__demo/new-period");
  await page.goto("/");
  await login(page, "coordinator");
  await page.getByRole("button", { name: "Distribution Nodes" }).click();
  await page
    .getByRole("button", { name: "Add center and assigned region" })
    .click();
  const code = "NEW-" + randomInt(10000, 99999),
    dialog = page.getByRole("dialog");
  await dialog.getByLabel("Center code", { exact: true }).fill(code);
  await dialog.getByLabel("Region code", { exact: true }).fill(code);
  await dialog
    .getByLabel("Region name", { exact: true })
    .fill("Generated additional region");
  await dialog.getByLabel("Demand (kits)", { exact: true }).fill("17");
  await dialog.getByLabel("Capacity (kits)", { exact: true }).fill("13");
  await dialog.getByRole("button", { name: "Stage node" }).click();
  await page
    .getByLabel("Input source", { exact: true })
    .fill("Synthetic new-center report");
  await page.getByLabel(/I confirm these/).check();
  await page
    .getByRole("button", { name: "Save confirmed inputs", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Confirmed inputs saved" }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Distribution Nodes" }).click();
  await expect(
    page.getByRole("heading", { name: code, exact: true }),
  ).toBeVisible();
  await logout(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});

test("empty period can preview statewide and measure a 100-center target without operational writes", async ({
  page,
}) => {
  const period = await (
    await page.request.post("/__demo/new-period?empty=1")
  ).json();
  await page.goto("/");
  await login(page, "coordinator");
  await page.getByLabel("Planning period").selectOption(period.periodId);
  await page.getByRole("button", { name: "Open allocation studio" }).click();
  await page.getByRole("button", { name: /Preview statewide/ }).click();
  await expect(
    page.getByRole("button", { name: /Commit Plan/ }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Return to current period" }).click();
  await page.getByRole("button", { name: "Data Intake & Batching" }).click();
  for (const [name, label] of [
    ["regions", "Regions CSV"],
    ["stock", "Stock CSV"],
  ]) {
    const lines = (
      await readFile(`data/samples/india-large/${name}.csv`, "utf8")
    )
      .trim()
      .split(/\r?\n/);
    await page
      .getByLabel(label, { exact: true })
      .fill(
        [
          lines[0],
          ...lines
            .filter((l) => l.startsWith("p01,"))
            .map((l) => period.code + l.slice(3)),
        ].join("\n"),
      );
  }
  await page.getByRole("button", { name: "Review validated draft" }).click();
  await page.getByLabel("Allow hypothetical reopening").check();
  const field = page.getByLabel("Minimum coverage (%)", { exact: true });
  // Time input to verified DOM update, then the next painted frame, inside Edge.
  const timings = await field.evaluate(async (element: HTMLInputElement) => {
    const samples: { dom: number; frame: number }[] = [];
    const set = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    for (let i = 0; i < 21; i++) {
      const percent = String(51 + i);
      const start = performance.now();
      set.call(element, percent);
      element.dispatchEvent(new Event("input", { bubbles: true }));
      await Promise.resolve();
      if (
        !document.querySelector("summary") ||
        !Array.from(document.querySelectorAll("summary")).some((el) =>
          el.textContent?.includes("changes at " + percent + "%"),
        )
      )
        throw new Error("Target result did not update");
      const dom = performance.now() - start;
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      if (i) samples.push({ dom, frame: performance.now() - start });
    }
    return samples;
  });
  const p95 = (field: "dom" | "frame") =>
    timings.map((t) => t[field]).sort((a, b) => a - b)[18];
  console.log(
    JSON.stringify({
      workload: "Edge 100-center Studio target, 20 changes",
      domP95Ms: p95("dom"),
      paintFrameP95Ms: p95("frame"),
    }),
  );
  await page
    .getByRole("button", { name: "Explore stock and capacity actions" })
    .click();
  await expect(page.getByText(/Evaluated 64 of 228 cases/)).toBeVisible();
});
