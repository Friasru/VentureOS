-- Keep automatic policy decisions distinct from operator decisions in the audit trail.
ALTER TABLE approvals ADD COLUMN decision_source TEXT NOT NULL DEFAULT 'operator'
  CHECK (decision_source IN ('operator', 'autopilot'));

DROP TRIGGER approvals_use_once;
CREATE TRIGGER approvals_use_once BEFORE UPDATE ON approvals
WHEN OLD.used_at IS NOT NULL
  OR NEW.decision IS NOT OLD.decision OR NEW.payload_hash IS NOT OLD.payload_hash
  OR NEW.operator_id IS NOT OLD.operator_id OR NEW.decided_at IS NOT OLD.decided_at
  OR NEW.reason IS NOT OLD.reason OR NEW.proposal_id IS NOT OLD.proposal_id
  OR NEW.decision_source IS NOT OLD.decision_source
BEGIN SELECT RAISE(ABORT, 'approvals are immutable once decided; used_at may be set once'); END;
