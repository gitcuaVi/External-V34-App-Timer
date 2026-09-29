-- The range must be empty before a new performance run.
-- Edit these three values before pasting into Adminer.
CREATE TEMP TABLE perf_scope AS
SELECT 9000000000::bigint AS min_ticket,
       9000999999::bigint AS max_ticket,
       'VVIP SLA'::text AS ticket_type;

SELECT count(*) AS existing_performance_tickets
FROM tickets
WHERE ticket_id BETWEEN (SELECT min_ticket FROM perf_scope)
                    AND (SELECT max_ticket FROM perf_scope);

SELECT ticket_type, priority, version, total_seconds, rt_seconds
FROM sla_policies
WHERE ticket_type = (SELECT ticket_type FROM perf_scope)
ORDER BY priority, version DESC;

SELECT group_id, name, main_layer, is_active
FROM freshdesk_groups
WHERE is_active = true
ORDER BY main_layer, group_id;

SELECT status, count(*)
FROM ticket_events
GROUP BY status
ORDER BY status;

SELECT state, count(*)
FROM ticket_logic_outboxes
GROUP BY state
ORDER BY state;

SELECT state, count(*)
FROM freshdesk_outbound_operations
GROUP BY state
ORDER BY state;
