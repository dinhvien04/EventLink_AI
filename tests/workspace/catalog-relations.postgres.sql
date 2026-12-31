-- Only on the isolated, guard-marked rehearsal DB with two public fixture
-- points. Changes take place in a subtransaction which always rolls back.
DO $verify$
DECLARE
  target text;
  initial_count integer;
  blocked boolean := false;
BEGIN
  IF current_database() NOT LIKE 'eventlink_catalog_test_%' OR
     NOT EXISTS(SELECT 1 FROM relations_test_guard WHERE marker='isolated-relations-1230b88')
  THEN RAISE EXCEPTION 'Not a relations rehearsal'; END IF;
  SELECT count(*),min(event_id) INTO initial_count,target FROM workspace_public_session_points;
  IF initial_count<1 THEN RAISE EXCEPTION 'Missing fixture'; END IF;
  BEGIN
    BEGIN
      UPDATE workspace_venue_points SET latitude_e6=latitude_e6+1
        WHERE venue_id=(SELECT venue_id FROM workspace_public_sessions WHERE event_id=target);
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM NOT LIKE 'Reapprove venue point%' THEN RAISE; END IF;
      blocked:=true;
    END;
    IF NOT blocked THEN RAISE EXCEPTION 'Grant transferred to a different coordinate'; END IF;
    UPDATE workspace_session_point_grants SET revoked_at=CURRENT_TIMESTAMP WHERE event_id=target;
    IF EXISTS(SELECT 1 FROM workspace_public_session_points WHERE event_id=target)
    THEN RAISE EXCEPTION 'Revocation bypass'; END IF;
    UPDATE workspace_events SET updated_at=updated_at+interval '1 second' WHERE id=target;
    IF EXISTS(SELECT 1 FROM workspace_public_sessions WHERE event_id=target)
    THEN RAISE EXCEPTION 'Stale link'; END IF;
    RAISE EXCEPTION USING ERRCODE='Z0001', MESSAGE='rollback fixture';
  EXCEPTION WHEN SQLSTATE 'Z0001' THEN NULL;
  END;
  IF (SELECT count(*) FROM workspace_public_session_points)<>initial_count
  THEN RAISE EXCEPTION 'Rollback mismatch'; END IF;
END $verify$;
