import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  compareAllocations,
  type StockInputRow,
  type PeriodInput,
  type LedgerEvent,
} from "@fairshare/domain";
import { useAuth } from "./AuthContext";
import { BackendError, type Workspace } from "../lib/backend-client";
import type {
  RegionEntity,
  CenterEntity,
  CalculatedAllocationItem,
  MovementRecord,
  AllocationAlgorithmType,
  NavigationPage,
} from "../types";

const ist = (date: string) =>
  new Date(date).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " IST";
const centersFrom = (input: PeriodInput): CenterEntity[] =>
  input.regions.map((r) => ({
    centerId: r.centerId,
    centerName: r.centerId,
    configuredCapacity: r.capacityKits,
    committedDispatches: r.priorDispatchedKits,
    operatingStatus: r.status === "closed" ? "closed" : "active",
  }));
const regionsFrom = (input: PeriodInput): RegionEntity[] =>
  input.regions.map((r) => ({
    regionId: r.regionId,
    regionName: r.regionName,
    provenance: r.provenance,
    assignedCenterId: r.centerId,
    demandKits: r.demandKits,
    status: "active",
  }));
function useOperationalState() {
  const { api, session, currentUser, organizationId } = useAuth();
  const apiRef = useRef(api);
  apiRef.current = api;
  const [activePage, setActivePage] = useState<NavigationPage>("dashboard");
  const [periodId, setPeriodId] = useState<string>(
    () => session?.periods[0]?.id ?? "",
  );
  const currentPeriod = useRef(periodId);
  currentPeriod.current = periodId;
  const [workspace, setWorkspace] = useState<Workspace | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<string | null>(null),
    [notice, setNotice] = useState<string | null>(null);
  const [stagedStock, setStagedStock] = useState(0),
    [stagedCenters, setStagedCenters] = useState<CenterEntity[]>([]),
    [stagedRegions, setStagedRegions] = useState<RegionEntity[]>([]);
  const [csvStock, setCsvStock] = useState<StockInputRow | null>(null);
  const [previewOnly, setPreviewOnly] = useState(false);
  function clearDraftEvidence() {
    setCsvStock(null);
    setPreviewOnly(false);
  }
  const [selectedAlgorithm, setSelectedAlgorithm] =
    useState<AllocationAlgorithmType>("srs-progressive-maxmin");
  const sequence = useRef(0),
    pending = useRef(new Map<string, string>());
  const periodCode =
    workspace?.period.code ??
    session?.periods.find((p) => p.id === periodId)?.code ??
    "";
  const input = workspace?.snapshot?.input;
  const authoritativeStock = input?.stockKits ?? 0,
    authoritativeRevision = workspace?.period.revision ?? 0;
  const authoritativeCenters = useMemo(
    () =>
      input
        ? centersFrom(input)
        : (workspace?.centers ?? []).map((c) => ({
            centerId: c.code,
            centerName: c.name,
            configuredCapacity: 0,
            committedDispatches: 0,
            operatingStatus: "active" as const,
          })),
    [input, workspace?.centers],
  );
  const authoritativeRegions = useMemo(
    () => (input ? regionsFrom(input) : []),
    [input],
  );
  function applyWorkspace(value: Workspace) {
    clearDraftEvidence();
    setWorkspace(value);
    setStagedStock(value.snapshot?.input.stockKits ?? 0);
    setStagedCenters(value.snapshot ? centersFrom(value.snapshot.input) : []);
    setStagedRegions(value.snapshot ? regionsFrom(value.snapshot.input) : []);
  }
  const refresh = useCallback(async () => {
    if (currentPeriod.current !== periodId) return;
    if (!periodId) {
      setLoading(false);
      return;
    }
    const id = ++sequence.current;
    setLoading(true);
    try {
      const value = await apiRef.current.workspace(periodId);
      if (id === sequence.current && currentPeriod.current === periodId) {
        applyWorkspace(value);
        setError(null);
      }
    } catch (e) {
      if (id === sequence.current)
        setError(e instanceof Error ? e.message : "Unable to load workspace.");
      throw e;
    } finally {
      if (id === sequence.current) setLoading(false);
    }
  }, [periodId]);
  useEffect(() => {
    clearDraftEvidence();
    setWorkspace(null);
    setNotice(null);
    setStagedCenters([]);
    setStagedRegions([]);
    setStagedStock(0);
    void refresh().catch(() => {});
    return () => {
      sequence.current++;
    };
  }, [refresh]);
  const domainInput = useMemo<PeriodInput>(
    () => ({
      periodId: periodCode,
      stockKits: stagedStock,
      regions: stagedRegions.map((r) => {
        const c = stagedCenters.find((c) => c.centerId === r.assignedCenterId);
        return {
          periodId: periodCode,
          regionId: r.regionId,
          regionName: r.regionName,
          centerId: r.assignedCenterId,
          demandKits: r.demandKits,
          capacityKits:
            c?.operatingStatus === "closed" ? 0 : (c?.configuredCapacity ?? 0),
          priorDispatchedKits: c?.committedDispatches ?? 0,
          status: c?.operatingStatus === "closed" ? "closed" : "open",
          provenance:
            r.provenance ?? workspace?.period.provenance ?? "reported",
        };
      }),
    }),
    [
      periodCode,
      stagedStock,
      stagedCenters,
      stagedRegions,
      workspace?.period.provenance,
    ],
  );
  // Compare semantic input fields: mapping may legitimately reorder object keys.
  const inputsChanged =
    csvStock !== null ||
    previewOnly ||
    (!input
      ? stagedRegions.length > 0
      : stagedStock !== input.stockKits ||
        domainInput.regions.length !== input.regions.length ||
        domainInput.regions.some((r) => {
          const a = input.regions.find((a) => a.regionId === r.regionId);
          return (
            !a ||
            a.regionName !== r.regionName ||
            a.provenance !== r.provenance ||
            a.demandKits !== r.demandKits ||
            a.capacityKits !== r.capacityKits ||
            a.priorDispatchedKits !== r.priorDispatchedKits ||
            a.status !== r.status ||
            a.centerId !== r.centerId
          );
        }));
  const comparison = useMemo(
    () => (stagedRegions.length ? compareAllocations(domainInput) : null),
    [domainInput, stagedRegions.length],
  );
  const previewError =
    comparison && !comparison.ok
      ? comparison.findings.map((f) => f.message).join(" ")
      : null;
  const enrich = (
    rows: {
      regionId: string;
      allocatedKits: number;
      newlyAllocatedKits: number;
      coverage: number | null;
      boundByCapacity: boolean;
    }[],
  ): CalculatedAllocationItem[] =>
    rows.map((a) => {
      const r = domainInput.regions.find((r) => r.regionId === a.regionId)!;
      const c = stagedCenters.find((c) => c.centerId === r.centerId);
      return {
        regionId: r.regionId,
        regionName: r.regionName,
        assignedCenterId: r.centerId,
        centerName: c?.centerName ?? r.centerId,
        demandKits: r.demandKits,
        centerCapacity: r.capacityKits,
        priorDispatchedKits: r.priorDispatchedKits,
        newlyAllocatedKits: a.newlyAllocatedKits,
        allocatedKits: a.allocatedKits,
        coverageFraction: {
          numerator: a.allocatedKits,
          denominator: r.demandKits,
        },
        coveragePercentage: (a.coverage ?? 0) * 100,
        isCappedByCapacity: a.boundByCapacity,
        isCappedByDemand: a.allocatedKits >= r.demandKits,
        status:
          r.demandKits === 0
            ? "zero_demand"
            : r.status === "closed"
              ? "unserviceable"
              : a.allocatedKits >= r.demandKits
                ? "full"
                : a.boundByCapacity
                  ? "capacity_capped"
                  : "partial",
      };
    });
  const currentPlan = comparison?.ok
    ? enrich(
        selectedAlgorithm === "srs-progressive-maxmin"
          ? comparison.fairness.allocations
          : comparison.baseline.allocations,
      )
    : [];
  const totalAllocatedKits = currentPlan.reduce(
      (s, r) => s + r.allocatedKits,
      0,
    ),
    totalUnmetKits = currentPlan.reduce(
      (s, r) => s + r.demandKits - r.allocatedKits,
      0,
    );
  const coverages = currentPlan
    .filter((r) => r.demandKits > 0)
    .map((r) => r.coveragePercentage);
  const receipts = (workspace?.receipts ?? [])
    .slice()
    .reverse()
    .map((row) => {
      return {
        receiptId: row.id,
        periodId,
        revision: row.accepted_revision,
        timestampIST: ist(String(row.created_at)),
        algorithmVersion: row.engine_version,
        changeJustification: row.reason,
        canonicalPayloadHash: row.fingerprint,
      };
    });
  async function loadMoreMovements() {
    const cursor = workspace?.nextCursor;
    if (!cursor) return;
    const page = await api.movements(periodId, cursor);
    setWorkspace((current) =>
      current?.period.id === periodId && current.nextCursor === cursor
        ? {
            ...current,
            movements: [...current.movements, ...page.movements],
            nextCursor: page.nextCursor,
          }
        : current,
    );
  }
  function retryKey(payload: unknown) {
    const signature = JSON.stringify(payload);
    let key = pending.current.get(signature);
    if (!key) {
      key = crypto.randomUUID();
      pending.current.set(signature, key);
    }
    return key;
  }
  async function afterWrite(message: string) {
    if (currentPeriod.current !== periodId) return;
    setNotice(message);
    try {
      await refresh();
    } catch {
      setNotice(
        message + " Saved on the server; refresh to load the latest state.",
      );
    }
  }
  async function saveInputs(
    source: string,
    provenance: "reported" | "simulated",
    confirmedWarnings: boolean,
  ) {
    if (currentUser?.role !== "admin")
      throw new Error("Coordinator access required.");
    if (!workspace || workspace.period.id !== periodId || loading)
      throw new Error("Load the current period before saving.");
    if (previewOnly)
      throw new Error("This synthetic scenario is preview-only.");
    if (!source.trim()) throw new Error("Enter the input source.");
    const request = {
      periodId,
      expectedRevision: authoritativeRevision,
      provenance,
      ...(confirmedWarnings ? { confirmMagnitudeWarnings: true } : {}),
      stock: {
        period_id: periodCode,
        stock_kits: String(stagedStock),
        stock_type: "confirmed" as const,
        source,
        as_of_date: csvStock?.asOfDate ?? new Date().toISOString(),
      },
      regions: domainInput.regions.map((r) => ({
        period_id: periodCode,
        region_id: r.regionId,
        region_name: r.regionName,
        center_id: r.centerId,
        demand_kits: String(r.demandKits),
        capacity_kits: String(r.capacityKits),
        prior_dispatched_kits: String(r.priorDispatchedKits),
        status: r.status,
        reported_or_simulated:
          stagedRegions.find((region) => region.regionId === r.regionId)
            ?.provenance ?? provenance,
      })),
    };
    // Keep the observation timestamp stable across retries of the same draft.
    const signature = JSON.stringify({
      ...request,
      stock: { ...request.stock, as_of_date: csvStock?.asOfDate ?? "" },
    });
    const saved = pendingImports.current.get(signature) ?? request;
    pendingImports.current.set(signature, saved);
    await api.import(saved, retryKey(saved));
    await afterWrite(
      "Confirmed inputs saved. Review the refreshed plan before accepting.",
    );
  }
  const pendingImports = useRef(
    new Map<string, Parameters<typeof api.import>[0]>(),
  );
  async function publishAuthoritativePlan(justification: string) {
    if (inputsChanged)
      throw new Error(
        "Save confirmed inputs first, then review and accept the refreshed plan.",
      );
    if (previewError || !input)
      throw new Error(previewError ?? "Import planning inputs first.");
    const request = {
      periodId,
      expectedRevision: authoritativeRevision,
      algorithm: selectedAlgorithm,
      reason: justification,
    };
    await api.accept(request, retryKey(request));
    await afterWrite("Plan accepted by the server.");
  }
  async function recordMovementEvent(
    event: Omit<MovementRecord, "recordId" | "timestampUTC" | "timestampIST">,
  ) {
    if (!event.reservationId) throw new Error("Select a server reservation.");
    if (event.movementType !== "dispatch" && !event.movementId)
      throw new Error("Select an existing shipment.");
    const signature = JSON.stringify(event);
    const old = pendingEvents.current.get(signature);
    const movementId =
      old?.movementId ?? event.movementId ?? crypto.randomUUID();
    const names = {
      dispatch: "dispatch",
      receipt: "receipt",
      collection: "collection",
      transit_loss: "loss_transit",
      center_damage: "loss_center",
      return: "return",
      return_center: "return_center",
      in_transit: "in_transit",
    } as const;
    const request = old?.request ?? {
      reservationId: event.reservationId,
      eventKey: crypto.randomUUID(),
      eventType: names[event.movementType],
      quantityKits: event.quantityKits,
      reason: event.notes,
      source: event.carrierOrAgent,
      reference: event.waybillNumber,
      provenance: workspace?.period.provenance ?? "reported",
      occurredAt: new Date().toISOString(),
    };
    pendingEvents.current.set(signature, { movementId, request });
    try {
      await api.event(movementId, request);
      await afterWrite("Movement saved.");
    } catch (e) {
      if (e instanceof BackendError && e.code === "CONFLICTING_REPORT") {
        await afterWrite(
          "Conflicting report preserved for review; ledger balances unchanged.",
        );
      }
      throw e;
    }
  }
  const pendingEvents = useRef(
    new Map<
      string,
      { movementId: string; request: Parameters<typeof api.event>[1] }
    >(),
  );
  async function reviewDiscrepancy(
    id: string,
    status: "open" | "in_review" | "resolved" | "dismissed",
    reason: string,
  ) {
    const request = {
      periodId,
      status,
      reason,
      provenance: workspace?.period.provenance ?? "reported",
    };
    await api.review(id, request, retryKey({ id, ...request }));
    await afterWrite("Review status saved.");
  }
  async function reverseEvent(
    movementId: string,
    event: LedgerEvent,
    reason: string,
  ) {
    const shipment = workspace?.movements.find((m) => m.id === movementId);
    if (!shipment) throw new Error("Shipment not found.");
    const signature = JSON.stringify({ movementId, eventId: event.id, reason });
    const old = pendingEvents.current.get(signature);
    const request = old?.request ?? {
      reservationId: shipment.reservation_id,
      eventKey: crypto.randomUUID(),
      eventType: event.eventType,
      quantityKits: event.quantityKits,
      reversesEventId: event.id,
      reason,
      source: "Coordinator correction",
      reference: shipment.reference,
      provenance: workspace!.period.provenance,
      occurredAt: new Date().toISOString(),
    };
    pendingEvents.current.set(signature, { movementId, request });
    await api.event(movementId, request);
    await afterWrite("Correction recorded.");
  }
  function resetStudioToAuthoritative() {
    clearDraftEvidence();
    setStagedStock(authoritativeStock);
    setStagedCenters(authoritativeCenters);
    setStagedRegions(authoritativeRegions);
  }
  function applyBatchIntake(draft: PeriodInput, stock: StockInputRow | null) {
    setCsvStock(stock);
    setPreviewOnly(stock === null);
    setStagedStock(draft.stockKits);
    setStagedRegions(regionsFrom(draft));
    setStagedCenters(centersFrom(draft));
    setActivePage("studio");
  }
  return {
    activePage,
    setActivePage,
    organizationName: session?.organizationName ?? "",
    organizationId,
    periodName: periodCode,
    periodId,
    setPeriodId,
    periodCode,
    userRole: session?.role ?? "",
    userName: session?.displayName ?? "",
    authoritativeRevision,
    authoritativeStock,
    authoritativeCenters,
    authoritativeRegions,
    receipts,
    loadMoreMovements,
    stagedStock,
    setStagedStock: (value: number) => {
      setCsvStock(null);
      setStagedStock(value);
    },
    stagedCenters,
    stagedRegions,
    selectedAlgorithm,
    setSelectedAlgorithm,
    hasStagedChanges: inputsChanged,
    currentPlan,
    totalAllocatedKits,
    totalUnmetKits,
    averageCoveragePct: coverages.length
      ? coverages.reduce((a, b) => a + b, 0) / coverages.length
      : 0,
    balances: workspace?.balances ?? [],
    workspace,
    loading,
    error,
    notice,
    previewError,
    refresh,
    saveInputs,
    domainInput,
    comparisonPreview: comparison,
    csvStock,
    previewOnly,
    updateCenterCapacity: (id: string, n: number) =>
      setStagedCenters((rows) =>
        rows.map((c) =>
          c.centerId === id ? { ...c, configuredCapacity: n } : c,
        ),
      ),
    toggleCenterStatus: (id: string) =>
      setStagedCenters((rows) =>
        rows.map((c) =>
          c.centerId === id
            ? {
                ...c,
                operatingStatus:
                  c.operatingStatus === "closed" ? "active" : "closed",
              }
            : c,
        ),
      ),
    updateRegionDemand: (id: string, n: number) =>
      setStagedRegions((rows) =>
        rows.map((r) => (r.regionId === id ? { ...r, demandKits: n } : r)),
      ),
    addNewCenter: (
      center: Omit<CenterEntity, "committedDispatches"> & {
        region: RegionEntity;
      },
    ) => {
      const { region, ...node } = center;
      setStagedCenters((rows) => [
        ...rows,
        { ...node, committedDispatches: 0 },
      ]);
      setStagedRegions((rows) => [...rows, region]);
    },
    publishAuthoritativePlan,
    recordMovementEvent,
    reviewDiscrepancy,
    reverseEvent,
    applyBatchIntake,
    resetStudioToAuthoritative,
  };
}
const Context = createContext<ReturnType<typeof useOperationalState> | null>(
  null,
);
export const OperationalProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => (
  <Context.Provider value={useOperationalState()}>{children}</Context.Provider>
);
export function useOperational() {
  const value = useContext(Context);
  if (!value) throw new Error("OperationalProvider required");
  return value;
}
