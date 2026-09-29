# PERFORMANCE TEST REPORT

## Run metadata

| Field | Value |
|---|---|
| Run ID | |
| Git commit/image | |
| Started/finished | |
| Test case/profile | |
| Base ticket ID/range | |
| Flow rate | |
| HTTP requests per flow | |
| Worker counts | |
| Freshdesk mock mode | |
| Freshdesk rate limit | |
| Host CPU/RAM/disk | |

## Results

| Metric | Baseline | During load | Drain/end | Pass/Fail |
|---|---:|---:|---:|---|
| HTTP success | | | | |
| HTTP p95 | | | | |
| HTTP p99 | | | | |
| Ingest queue peak | | | | |
| Ticket logic queue peak | | | | |
| Outbound queue peak | | | | |
| Logic latency p95 | | | | |
| Outbound latency p95 | | | | |
| CPU peak | | | | |
| RAM peak | | | | |
| Drain time | | | | |

## Correctness reconciliation

- [ ] No lost webhook receipts/events.
- [ ] No event remains pending/queued/processing/failed after drain.
- [ ] No ticket has more than one open SLA stage.
- [ ] Stage sequence is contiguous.
- [ ] Only initial/priority stages have `priority_stage_number`.
- [ ] System Due Date creates no stage/history.
- [ ] Duplicate input creates no duplicate business event.
- [ ] Failed metrics and `overdue_at` are consistent.
- [ ] Mock Freshdesk received no unexpected request.

## Bottleneck conclusion

- First saturated component:
- Evidence:
- Highest sustainable flow rate:
- Equivalent webhook request rate:
- Burst recovery time:
- Recommended next change:
- Re-test case after change:
