-- Destructive. Run only on the isolated UAT database after taking a backup.
-- Edit this range before pasting into Adminer.
BEGIN;

CREATE TEMP TABLE perf_cleanup_scope AS
SELECT 9000000000::bigint AS min_ticket,
       9000999999::bigint AS max_ticket;

DO $$
DECLARE
    scope record;
BEGIN
    SELECT * INTO scope FROM perf_cleanup_scope;
    IF scope.min_ticket < 9000000000
       OR scope.max_ticket < scope.min_ticket
       OR scope.max_ticket - scope.min_ticket > 10000000 THEN
        RAISE EXCEPTION 'Unsafe performance cleanup range: %..%', scope.min_ticket, scope.max_ticket;
    END IF;
END $$;

DELETE FROM freshdesk_outbound_operations
WHERE ticket_id BETWEEN (SELECT min_ticket FROM perf_cleanup_scope)
                    AND (SELECT max_ticket FROM perf_cleanup_scope);

DELETE FROM ticket_logic_outboxes
WHERE ticket_id BETWEEN (SELECT min_ticket FROM perf_cleanup_scope)
                    AND (SELECT max_ticket FROM perf_cleanup_scope);

DELETE FROM freshdesk_webhook_receipts
WHERE ticket_id BETWEEN (SELECT min_ticket FROM perf_cleanup_scope)
                    AND (SELECT max_ticket FROM perf_cleanup_scope);

DELETE FROM tickets
WHERE ticket_id BETWEEN (SELECT min_ticket FROM perf_cleanup_scope)
                    AND (SELECT max_ticket FROM perf_cleanup_scope);

COMMIT;
