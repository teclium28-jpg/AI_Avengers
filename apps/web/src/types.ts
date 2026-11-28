import type {
  RegionInputRow,
  StockInputRow,
  DataIssue,
  BaselineResult,
  PeriodInput,
  RawRegionRow,
  RawStockRow,
  RegionAllocation,
} from "@fairshare/domain";

export type {
  RegionInputRow,
  StockInputRow,
  DataIssue,
  BaselineResult,
  PeriodInput,
  RawRegionRow,
  RawStockRow,
  RegionAllocation,
};

export type ActiveTab = "practice" | "intake" | "receipts" | "reconciliation";
export type UserRole = "coordinator" | "operator" | "reviewer";
export type AlgorithmType = "srs-progressive-maxmin" | "hamilton-proportional";
export type AllocationAlgorithmType = "srs-progressive-maxmin" | "hamilton-proportional";

export type NavigationPage =
  | "dashboard"
  | "studio"
  | "centers"
  | "intake"
  | "reconciliation"
  | "audit"
  | "community_request";

export type RegionOperatingStatus = "active" | "ineligible";
export type CenterOperatingStatus = "active" | "constrained" | "closed";

export interface RegionEntity {
  provenance?: "reported" | "simulated";
  regionId: string;
  regionName: string;
  assignedCenterId: string;
  demandKits: number;
  status: RegionOperatingStatus;
  subDistrict?: string;
  populationServed?: number;
}

export interface CenterEntity {
  centerId: string;
  centerName: string;
  configuredCapacity: number;     // Physical handling limit (kits)
  committedDispatches: number;    // Already dispatched and committed
  operatingStatus: CenterOperatingStatus;
  address?: string;
  contactPerson?: string;
}

export interface StockBatch {
  batchId: string;
  periodId: string;
  quantityKits: number;
  stockType: "confirmed" | "hypothetical";
  sourceWarehouse: string;
  intakeDate: string;
  notes?: string;
}

export interface CalculatedAllocationItem {
  regionId: string;
  regionName: string;
  assignedCenterId: string;
  centerName: string;
  demandKits: number;
  centerCapacity: number;
  priorDispatchedKits?: number;
  newlyAllocatedKits?: number;
  allocatedKits: number;
  coverageFraction: { numerator: number; denominator: number };
  coveragePercentage: number;
  isCappedByCapacity: boolean;
  isCappedByDemand: boolean;
  status: "full" | "partial" | "capacity_capped" | "unserviceable" | "zero_demand";
}

export type MovementType =
  | "dispatch"       // Central Warehouse -> Center
  | "receipt"        // Arrived at Center
  | "collection"     // Distributed to Family / Community
  | "transit_loss"   // Damaged or stolen in transit
  | "center_damage"  // Spoiled or damaged in center warehouse
  | "return"
  | "return_center"
  | "in_transit";

export interface MovementRecord {
  movementId?: string;
  reservationId?: string;
  recordId: string;
  waybillNumber: string;
  periodId: string;
  centerId: string;
  centerName: string;
  movementType: MovementType;
  quantityKits: number;
  timestampUTC: string;
  timestampIST: string;
  carrierOrAgent: string;
  verifiedBy: string;
  notes: string;
}
