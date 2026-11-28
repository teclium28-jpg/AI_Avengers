BEGIN;

-- Evaluate tenant and staff membership once per query. Operator visibility still
-- comes exclusively from the caller's assigned centers under row-level security.
ALTER POLICY tenant_member ON fairshare.movements USING (
  organization_id = (SELECT fairshare.current_organization_id())
  AND (
    (SELECT fairshare.actor_role()) IN ('coordinator','reviewer')
    OR ((SELECT fairshare.actor_role()) = 'operator' AND center_id IN (
      SELECT assignment.center_id FROM fairshare.center_operators assignment
      WHERE assignment.organization_id = (SELECT fairshare.current_organization_id())
        AND assignment.membership_id = (SELECT fairshare.actor_membership())
    ))
  )
);
ALTER POLICY tenant_member ON fairshare.movement_events USING (
  organization_id = (SELECT fairshare.current_organization_id())
  AND (
    (SELECT fairshare.actor_role()) IN ('coordinator','reviewer')
    OR movement_id IN (
      SELECT shipment.id FROM fairshare.movements shipment
      WHERE shipment.organization_id = (SELECT fairshare.current_organization_id())
    )
  )
);
-- The original explicit WITH CHECK clauses continue to govern writer operations.
CREATE INDEX movements_period_page_idx
  ON fairshare.movements (organization_id, period_id, created_at DESC, id DESC);

COMMIT;
