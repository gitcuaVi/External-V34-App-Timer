SELECT now() AS captured_at,
       current_database() AS database_name,
       version() AS postgres_version;

SELECT state, count(*) AS connections
FROM pg_stat_activity
WHERE datname = current_database()
GROUP BY state
ORDER BY state;

SELECT status, count(*) AS events
FROM ticket_events
GROUP BY status
ORDER BY status;

SELECT state, count(*) AS logic_outboxes
FROM ticket_logic_outboxes
GROUP BY state
ORDER BY state;

SELECT state, count(*) AS outbound_operations
FROM freshdesk_outbound_operations
GROUP BY state
ORDER BY state;

SELECT count(*) FILTER (WHERE checkpoint_at IS NULL) AS open_stages,
       count(*) AS total_stages
FROM ticket_sla_stages;

SELECT relname,
       n_live_tup,
       n_dead_tup,
       pg_size_pretty(pg_total_relation_size(relid)) AS total_size
FROM pg_stat_user_tables
WHERE relname IN (
    'tickets', 'ticket_events', 'ticket_logic_outboxes',
    'freshdesk_outbound_operations', 'ticket_sla_stages',
    'ticket_sla_stage_metrics'
)
ORDER BY relname;
