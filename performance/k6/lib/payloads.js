import { config } from './config.js';

function iso(epochMs) {
    return new Date(epochMs).toISOString();
}

function commonTicket(ticketId, timestamp, overrides = {}) {
    const ticket = {
        id: ticketId,
        subject: `[PERF:${config.runId}] Ticket ${ticketId}`,
        status: 'Open',
        priority: 'High',
        ticket_type: config.ticketType,
        created_at: iso(timestamp),
        updated_at: iso(timestamp),
        due_by: iso(timestamp + 86400 * 1000),
        fr_due_by: iso(timestamp + 28800 * 1000),
        custom_fields: { cf_processing_mode: 'priority-driven' },
        ...overrides,
    };
    if (config.groupId) {
        ticket.group_id = config.groupId;
    }
    return ticket;
}

export function ticketCreated(ticketId, timestamp) {
    return {
        ticket_id: ticketId,
        event_type: 'ticket_created',
        event_timestamp: iso(timestamp),
        ticket_data: commonTicket(ticketId, timestamp),
        changes: [],
    };
}

export function statusChanged(
    ticketId,
    timestamp,
    createdAt,
    oldStatus = 'Open',
    newStatus = 'Processing',
) {
    return {
        ticket_id: ticketId,
        event_type: 'status_changed',
        event_timestamp: iso(timestamp),
        ticket_data: commonTicket(ticketId, createdAt, { status: newStatus, updated_at: iso(timestamp) }),
        changes: [{ field: 'status', old_value: oldStatus, new_value: newStatus }],
    };
}

export function priorityChanged(ticketId, timestamp, createdAt) {
    return {
        ticket_id: ticketId,
        event_type: 'priority_changed',
        event_timestamp: iso(timestamp),
        ticket_data: commonTicket(ticketId, createdAt, {
            priority: 'Urgent',
            updated_at: iso(timestamp),
        }),
        changes: [{ field: 'priority', old_value: 'High', new_value: 'Urgent' }],
    };
}

export function systemDueDateChanged(ticketId, timestamp, createdAt) {
    const newDue = iso(createdAt + 14400 * 1000);
    return {
        ticket_id: ticketId,
        event_type: 'due_date_changed',
        event_timestamp: iso(timestamp),
        ticket_data: commonTicket(ticketId, createdAt, {
            priority: 'Urgent',
            updated_at: iso(timestamp),
            due_by: newDue,
            fr_due_by: iso(createdAt + 3600 * 1000),
        }),
        changes: [{
            field: 'due_by',
            old_value: iso(createdAt + 86400 * 1000),
            new_value: newDue,
        }],
    };
}

export function appDueDateChanged(ticketId, timestamp, createdAt, newDue) {
    return {
        ticket_id: ticketId,
        event_type: 'due_date_changed',
        event_timestamp: iso(timestamp),
        ticket_data: commonTicket(ticketId, createdAt, {
            updated_at: iso(timestamp),
            due_by: newDue,
            custom_fields: {
                cf_processing_mode: 'due-driven',
                cf_processing_phase: 'Performance Test',
                cf_change_due_reason: 'Performance Test',
            },
        }),
        changes: [
            { field: 'due_by', old_value: iso(createdAt + 86400 * 1000), new_value: newDue },
            { field: 'cf_processing_mode', old_value: 'priority-driven', new_value: 'due-driven' },
        ],
    };
}

export function agentReplied(ticketId, timestamp, createdAt) {
    return {
        ticket_id: ticketId,
        event_type: 'agent_replied',
        event_timestamp: iso(timestamp),
        ticket_data: commonTicket(ticketId, createdAt, { updated_at: iso(timestamp) }),
        conversation_data: {
            actor_id: ticketId + 1000,
            actor_type: 'agent',
            updated_at: iso(timestamp),
        },
        changes: [],
    };
}
