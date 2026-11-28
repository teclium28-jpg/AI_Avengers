import type { Transaction } from "./repository.ts";

export async function movementPage(
  tx: Transaction,
  period: string,
  cursor: string | undefined,
  limit: number,
) {
  const rows =
    await tx`select id,center_id,reservation_id,reference from fairshare.movements
    where period_id=${period}::uuid and (${cursor ?? null}::uuid is null or (created_at,id) <
      (select created_at,id from fairshare.movements where period_id=${period}::uuid and id=${cursor ?? null}::uuid))
    order by created_at desc,id desc limit ${limit + 1}`;
  return {
    movements: rows.slice(0, limit),
    nextCursor: rows.length > limit ? String(rows[limit - 1].id) : null,
  };
}

export interface CenterBalance {
  centerId: string;
  centerName: string;
  shipments: number;
  receiptReports: number;
  collectionReports: number;
  transitReports: number;
  dispatchedKits: number;
  receivedKits: number | null;
  collectedKits: number | null;
  inTransitKits: number | null;
  transitLossKits: number;
  centerLossKits: number;
  transitReturnKits: number;
  centerReturnKits: number;
  unresolvedKits: number;
  remainingInCenterKits: number;
}

/** Aggregate active originals under the caller's row-level policies, in ledger append order. */
export function periodBalances(tx: Transaction, period: string) {
  return tx<CenterBalance[]>`with events as materialized (
    select id,movement_id,event_type,quantity_kits,append_order,reverses_event_id
    from fairshare.movement_events where period_id=${period}::uuid
  ), active as materialized (
    select e.* from events e where e.reverses_event_id is null
      and not exists(select from events reversal where reversal.reverses_event_id=e.id)
  ), shipment_events as materialized (
    select movement_id,
      sum(quantity_kits) filter(where event_type='dispatch') as dispatched,
      sum(quantity_kits) filter(where event_type='receipt') as received,
      sum(quantity_kits) filter(where event_type='collection') as collected,
      sum(quantity_kits) filter(where event_type='loss_transit') as transit_loss,
      sum(quantity_kits) filter(where event_type='loss_center') as center_loss,
      sum(quantity_kits) filter(where event_type='return') as transit_return,
      sum(quantity_kits) filter(where event_type='return_center') as center_return,
      (array_agg(case when event_type='in_transit' then quantity_kits end order by append_order desc)
        filter(where event_type in ('dispatch','receipt','in_transit','loss_transit','return')))[1] as in_transit
    from active group by movement_id
  ), shipments as materialized (
    select m.id,m.center_id,e.* from fairshare.movements m
    left join shipment_events e on e.movement_id=m.id
    where m.period_id=${period}::uuid
  )
  select c.code as "centerId", c.name as "centerName", count(s.id)::int as shipments,
    count(received)::int as "receiptReports", count(collected)::int as "collectionReports", count(in_transit)::int as "transitReports",
    coalesce(sum(dispatched),0)::float8 as "dispatchedKits", sum(received)::float8 as "receivedKits",
    sum(collected)::float8 as "collectedKits", sum(in_transit)::float8 as "inTransitKits",
    coalesce(sum(transit_loss),0)::float8 as "transitLossKits", coalesce(sum(center_loss),0)::float8 as "centerLossKits",
    coalesce(sum(transit_return),0)::float8 as "transitReturnKits", coalesce(sum(center_return),0)::float8 as "centerReturnKits",
    coalesce(sum(coalesce(dispatched,0)-coalesce(received,0)-coalesce(in_transit,0)-coalesce(transit_loss,0)-coalesce(transit_return,0)),0)::float8 as "unresolvedKits",
    coalesce(sum(coalesce(received,0)-coalesce(collected,0)-coalesce(center_loss,0)-coalesce(center_return,0)),0)::float8 as "remainingInCenterKits"
  from fairshare.period_regions pr join fairshare.centers c on c.id=pr.center_id and c.organization_id=pr.organization_id
  left join shipments s on s.center_id=c.id where pr.period_id=${period}::uuid group by c.code,c.name order by c.code`;
}
