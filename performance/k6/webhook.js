import http from 'k6/http';
import { check, sleep } from 'k6';
import exec from 'k6/execution';
import { Counter, Rate, Trend } from 'k6/metrics';
import { config, requestParams, scenarioOptions } from './lib/config.js';
import {
    agentReplied,
    appDueDateChanged,
    priorityChanged,
    statusChanged,
    systemDueDateChanged,
    ticketCreated,
} from './lib/payloads.js';

const accepted = new Rate('webhook_accepted');
const acceptedDuration = new Trend('webhook_accepted_duration', true);
const flowFailures = new Counter('flow_failures');

export const options = {
    scenarios: { performance: scenarioOptions() },
    thresholds: {
        http_req_failed: ['rate<0.001'],
        http_req_duration: ['p(95)<500', 'p(99)<1000'],
        webhook_accepted: ['rate>0.999'],
        flow_failures: ['count==0'],
    },
    summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

export function setup() {
    if (config.testCase !== 'same_ticket') return null;
    const createdAt = Date.now() - 5 * 60 * 1000;
    sendWebhook(ticketCreated(config.baseTicketId, createdAt), 'shared_ticket_created');
    sleep(Math.max(5, config.flowWaitSeconds));
    return { sharedCreatedAt: createdAt };
}

function ticketId() {
    if (config.testCase === 'same_ticket') {
        return config.baseTicketId;
    }
    return config.baseTicketId + exec.scenario.iterationInTest;
}

function sendWebhook(payload, label) {
    const response = http.post(
        `${config.baseUrl}/api/webhooks/freshdesk`,
        JSON.stringify(payload),
        { ...requestParams, tags: { endpoint: 'freshdesk_webhook', event_type: payload.event_type, step: label } },
    );
    const ok = check(response, {
        [`${label}: HTTP 200`]: (result) => result.status === 200,
        [`${label}: accepted`]: (result) => {
            try {
                return result.json('accepted') === true || result.json('success') === true;
            } catch (_) {
                return false;
            }
        },
    });
    accepted.add(ok);
    acceptedDuration.add(response.timings.duration);
    if (!ok) flowFailures.add(1);
    return response;
}

function sendAction(path, payload, label, idempotencyKey) {
    const response = http.post(
        `${config.baseUrl}${path}`,
        JSON.stringify(payload),
        {
            ...requestParams,
            headers: { ...requestParams.headers, 'Idempotency-Key': idempotencyKey },
            tags: { endpoint: 'app_timer_action', step: label },
        },
    );
    const ok = check(response, { [`${label}: HTTP 202`]: (result) => result.status === 202 });
    if (!ok) flowFailures.add(1);
    return response;
}

export default function (setupData) {
    const id = ticketId();
    const createdAt = setupData?.sharedCreatedAt || Date.now() - 5 * 60 * 1000;
    const priorityAt = createdAt + 60 * 1000;
    const dueAt = priorityAt;
    const replyAt = createdAt + 120 * 1000;

    if (config.testCase === 'duplicate') {
        const payload = ticketCreated(id, createdAt);
        for (let index = 0; index < config.duplicateCount; index += 1) {
            sendWebhook(payload, `duplicate_${index + 1}`);
        }
        return;
    }

    if (config.testCase === 'out_of_order') {
        sendWebhook(ticketCreated(id, createdAt), 'created');
        sendWebhook(systemDueDateChanged(id, dueAt + 60 * 1000, createdAt), 'future_due');
        sleep(config.flowWaitSeconds);
        sendWebhook(priorityChanged(id, priorityAt, createdAt), 'late_priority');
        return;
    }

    if (config.testCase === 'same_ticket') {
        const eventAt = Date.now() + (__VU * 100000) + __ITER;
        const even = (__VU + __ITER) % 2 === 0;
        sendWebhook(
            statusChanged(
                id,
                eventAt,
                createdAt,
                even ? 'Open' : 'Processing',
                even ? 'Processing' : 'Open',
            ),
            'same_ticket_status',
        );
        return;
    }

    sendWebhook(ticketCreated(id, createdAt), 'created');
    if (config.testCase === 'ticket_created') return;

    sendWebhook(statusChanged(id, createdAt + 30 * 1000, createdAt), 'status');
    if (config.testCase === 'status_changed') return;

    sendWebhook(priorityChanged(id, priorityAt, createdAt), 'priority');
    if (config.testCase === 'priority_changed') return;

    if (config.testCase === 'app_due_date') {
        sleep(config.flowWaitSeconds);
        const newDue = new Date(createdAt + 2 * 86400 * 1000).toISOString();
        sendAction('/api/tickets/change-due-date', {
            ticket_id: id,
            new_due_date: newDue,
            processing_phase: 'Performance Test',
            reason: 'Performance Test',
            agent_name: 'k6',
            agent_id: 900001,
        }, 'change_due_date_action', `${config.runId}:${id}:change-due-date`);
        sendWebhook(appDueDateChanged(id, dueAt + 1000, createdAt, newDue), 'app_due_date');
        return;
    }

    sendWebhook(systemDueDateChanged(id, dueAt, createdAt), 'system_due_date');
    if (config.testCase === 'system_due_date') return;

    sendWebhook(agentReplied(id, replyAt, createdAt), 'agent_replied');
}

export function handleSummary(data) {
    const name = `${config.runId}-${config.testCase}-${config.profile}`.replace(/[^a-zA-Z0-9_.-]/g, '_');
    return {
        stdout: JSON.stringify({
            run_id: config.runId,
            test_case: config.testCase,
            profile: config.profile,
            metrics: data.metrics,
        }, null, 2),
        [`/results/${name}.json`]: JSON.stringify(data, null, 2),
    };
}
