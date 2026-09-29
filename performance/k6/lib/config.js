import encoding from 'k6/encoding';

function integer(name, fallback) {
    const value = Number.parseInt(__ENV[name] || `${fallback}`, 10);
    if (!Number.isFinite(value) || value < 0) {
        throw new Error(`${name} must be a non-negative integer`);
    }
    return value;
}

export const config = {
    baseUrl: (__ENV.BASE_URL || 'http://webserver').replace(/\/$/, ''),
    username: __ENV.WEBHOOK_USER || 'admin',
    password: __ENV.WEBHOOK_PASSWORD || '',
    runId: __ENV.RUN_ID || 'local',
    testCase: __ENV.TEST_CASE || 'ticket_created',
    profile: __ENV.LOAD_PROFILE || 'smoke',
    rate: integer('RATE', 1),
    duration: __ENV.DURATION || ((__ENV.LOAD_PROFILE || 'smoke') === 'soak' ? '8h' : '1m'),
    stepDuration: __ENV.STEP_DURATION || '5m',
    baseTicketId: integer('BASE_TICKET_ID', 9000000000),
    ticketType: __ENV.TICKET_TYPE || 'VVIP SLA',
    groupId: __ENV.GROUP_ID || '',
    flowWaitSeconds: Number.parseFloat(__ENV.FLOW_WAIT_SECONDS || '2'),
    duplicateCount: integer('DUPLICATE_COUNT', 5),
};

if (!config.password) {
    throw new Error('WEBHOOK_PASSWORD is required');
}

export const requestParams = {
    headers: {
        Authorization: `Basic ${encoding.b64encode(`${config.username}:${config.password}`)}`,
        'Content-Type': 'application/json',
        'X-Performance-Run': config.runId,
    },
    timeout: '30s',
};

export function scenarioOptions() {
    const common = {
        gracefulStop: '30s',
        tags: { run_id: config.runId, test_case: config.testCase, profile: config.profile },
    };

    if (config.profile === 'constant') {
        return {
            executor: 'constant-arrival-rate',
            rate: config.rate,
            timeUnit: '1s',
            duration: config.duration,
            preAllocatedVUs: Math.max(10, config.rate * 2),
            maxVUs: Math.max(50, config.rate * 10),
            ...common,
        };
    }
    if (config.profile === 'staircase') {
        return {
            executor: 'ramping-arrival-rate',
            startRate: 1,
            timeUnit: '1s',
            preAllocatedVUs: 100,
            maxVUs: 1000,
            stages: [1, 5, 10, 20, 50].map((target) => ({ target, duration: config.stepDuration })),
            ...common,
        };
    }
    if (config.profile === 'burst') {
        const baseline = Math.max(1, Math.floor(config.rate / 2));
        return {
            executor: 'ramping-arrival-rate',
            startRate: baseline,
            timeUnit: '1s',
            preAllocatedVUs: Math.max(50, config.rate * 2),
            maxVUs: Math.max(200, config.rate * 10),
            stages: [
                { target: baseline, duration: '5m' },
                { target: config.rate * 2, duration: '30s' },
                { target: config.rate * 2, duration: '2m' },
                { target: baseline, duration: '30s' },
                { target: baseline, duration: '5m' },
            ],
            ...common,
        };
    }
    if (config.profile === 'soak') {
        return {
            executor: 'constant-arrival-rate',
            rate: config.rate,
            timeUnit: '1s',
            duration: config.duration || '8h',
            preAllocatedVUs: Math.max(20, config.rate * 2),
            maxVUs: Math.max(100, config.rate * 10),
            ...common,
        };
    }

    return {
        executor: 'per-vu-iterations',
        vus: 1,
        iterations: 1,
        maxDuration: '1m',
        ...common,
    };
}
