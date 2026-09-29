# Performance Test Kit - External Server V34

## 1. Safety boundary

This kit is for an isolated UAT stack only. Before enabling it:

1. Back up PostgreSQL and record the Redis/spool state.
2. Confirm no real user is using the stack.
3. Add `docker-compose.performance.yml` to the Dockhand stack.
4. Set `COMPOSE_PROFILES=performance`.
5. Set `FRESHDESK_API_KEY=performance-only` and verify every app/worker log uses
   `FRESHDESK_BASE_URL=http://freshdesk-mock:8080`.
6. Never expose `freshdesk-mock` publicly.
7. Never run `03-cleanup.sql` outside the reserved ticket range.

The production default remains unchanged: when `FRESHDESK_BASE_URL` is empty,
the application uses `https://<FRESHDESK_DOMAIN>`.

## 2. Dockhand variables

Set these variables before starting the performance profile:

```text
COMPOSE_PROFILES=performance
PERF_FRESHDESK_BASE_URL=http://freshdesk-mock:8080
PERF_BASE_URL=http://webserver
PERF_RUN_ID=uat-YYYYMMDD-01
PERF_BASE_TICKET_ID=9000000000
PERF_TICKET_TYPE=VVIP SLA
PERF_GROUP_ID=
PERF_TEST_CASE=ticket_created
PERF_LOAD_PROFILE=smoke
PERF_RATE=1
PERF_DURATION=1m
PERF_STEP_DURATION=5m
PERF_FLOW_WAIT_SECONDS=5
PERF_DUPLICATE_COUNT=5
PERF_MOCK_MODE=fast
```

`FRESHDESK_WEBHOOK_USER` and `FRESHDESK_WEBHOOK_PASSWORD` must contain the
same Basic Auth credentials already used by the UAT webhook.

Use these rate-limit settings for the two profiles:

| Profile | Setting |
|---|---|
| Internal capacity | `FRESHDESK_API_RATE_LIMIT_ENABLED=false` |
| Production representative | `FRESHDESK_API_RATE_LIMIT_ENABLED=true`, limit `50`, window `60` |

After changing app/worker environment values, recreate those containers so
Laravel reads the new configuration. Check their startup logs before sending load.

## 3. Running without CMD or PowerShell

The `k6` service executes `/scripts/webhook.js` when started. In Dockhand:

1. Update `PERF_RUN_ID`, `PERF_BASE_TICKET_ID`, `PERF_TEST_CASE`,
   `PERF_LOAD_PROFILE` and load variables.
2. Deploy/recreate only the `k6` service.
3. Follow the `k6` service log until the summary is printed and it exits normally.
4. Download the corresponding JSON file from `performance/results` when the
   Dockhand deployment mounts the repository directory persistently.
5. Wait for all queues to drain, run `02-results.sql` in Adminer, and complete
   `REPORT_TEMPLATE.md` before increasing load.

Because this k6 container runs on the same Docker host as the application, its
results are a **same-host baseline**, suitable for comparing builds and finding
bottlenecks but not for publishing the absolute server capacity. For the final
capacity certification, run the same script from a separate load-generator host
and keep this Dockhand k6 service stopped.

For an administrator with terminal access, the equivalent command is:

```text
docker compose -f docker-compose.yml -f docker-compose.performance.yml --profile performance run --rm k6
```

## 4. Load profiles

| `PERF_LOAD_PROFILE` | Behavior |
|---|---|
| `smoke` | One flow, validates credentials/payload/connectivity |
| `constant` | `PERF_RATE` flows/second for `PERF_DURATION` |
| `staircase` | 1, 5, 10, 20, 50 flows/second; each step uses `PERF_STEP_DURATION` |
| `burst` | 50% baseline, burst to 200%, recover to 50% |
| `soak` | Constant rate; default duration 8h |

One flow may contain several HTTP requests. Convert flow rate before reporting:

| Test case | Requests per flow |
|---|---:|
| `ticket_created` | 1 |
| `status_changed` | 2 |
| `priority_changed` | 3 |
| `system_due_date` | 4 |
| `agent_replied` or `mixed` | 5 |
| `app_due_date` | 5, including one App Timer action |
| `duplicate` | `PERF_DUPLICATE_COUNT` |
| `out_of_order` | 3 |
| `same_ticket` | 1 per iteration plus one setup request |

Example: `system_due_date` at 10 flows/second creates approximately 40 HTTP
requests/second. The report must record both numbers.

## 5. Execution gates

### Gate 0 - Baseline

1. Keep the `k6` service stopped for 10 minutes.
2. Capture Dockhand CPU/RAM/network/disk for every service.
3. Run `01-baseline.sql` in Adminer.
4. Confirm Redis queues and durable spool are empty.

Redis keys to inspect from the Redis container console when available:

```text
LLEN queues:freshdesk-ingest
LLEN queues:ticket-logic
LLEN queues:freshdesk-outbound
ZCARD queues:freshdesk-ingest:reserved
ZCARD queues:ticket-logic:reserved
ZCARD queues:freshdesk-outbound:reserved
ZCARD queues:freshdesk-ingest:delayed
ZCARD queues:ticket-logic:delayed
ZCARD queues:freshdesk-outbound:delayed
```

### Gate 1 - Smoke

Run every required test case once with `PERF_LOAD_PROFILE=smoke`. Stop if any
request is 401/422/500, if the mock is not receiving outbound calls, or if SQL
reconciliation returns an invariant violation.

### Gate 2 - Ingress and ingest isolation

**Ingress only:** stop `durable-dispatcher`, `freshdesk-ingest-worker`,
`ticket-logic-worker` and `freshdesk-outbound-worker` from Dockhand. Run
`ticket_created` at 1, 5, 10, 20 and 50 flows/second. Compare k6 latency with
spool `ready` file growth. HTTP success proves durable acceptance only; it does
not prove that PostgreSQL or SLA logic kept up.

After ingress measurement, start `durable-dispatcher` and
`freshdesk-ingest-worker` while keeping logic/outbound stopped. Measure
`ready -> committed`, ingest queue depth and new `ticket_events`. Do not start
the next gate until spool and ingest queue are empty.

### Gate 3 - Constant SLA logic load

Run `ticket_created`, `priority_changed`, `system_due_date`, `agent_replied`,
`duplicate`, `out_of_order` and `same_ticket` separately. Use 1, 5, 10, 20 and
50 flows/second, 10 minutes per level. Use a new ticket range per run.

For `app_due_date`, start at 1 flow/second. Its App Timer action requires the
asynchronous `ticket_created` event to be processed first; increase
`PERF_FLOW_WAIT_SECONDS` if the action returns 404. Do not include this wait in
the SLA logic processing latency conclusion.

### Gate 4 - Freshdesk outbound

1. Use `PERF_MOCK_MODE=fast` and disable the application rate limit to find
   internal outbound capacity.
2. Recreate the mock with `PERF_MOCK_MODE=mixed` and enable 50 requests/60s.
3. Read mock totals at `http://freshdesk-mock:8080/__stats` from an internal
   container or its Dockhand health/log view.
4. Verify 429/503 operations return to ready/delayed state and eventually finish.

### Gate 5 - End-to-end, burst and soak

Use `agent_replied` as the representative full flow. Start at 10%, 25%, 50%,
75% and 100% of the lowest sustainable subsystem capacity. Only then run
`burst`, followed by an eight-hour `soak` at 50-70% sustainable capacity.

## 6. Pass/fail and drain rule

- Unexpected HTTP error rate must be at most 0.1%.
- Ingress p95 must be at most 500ms and p99 at most 1s.
- Internal SLA logic p95 must be at most 5s.
- No lost/duplicate business event or invalid SLA stage is allowed.
- After load stops, queues must reach zero within twice the load duration.
- Do not increase load until `02-results.sql` returns no invariant violations.
- The highest sustainable rate is the highest level passing three consecutive runs.

## 7. Cleanup

Use a new ticket range whenever possible. If cleanup is necessary:

1. Take a new backup.
2. Stop k6 and wait for all queues/outbound operations to drain.
3. Run `03-cleanup.sql` in Adminer with the exact reserved range.
4. Clean only performance spool receipts associated with the same run after DB
   reconciliation; never delete the entire shared storage volume.
5. Reset/recreate `freshdesk-mock` before the next measured run.
