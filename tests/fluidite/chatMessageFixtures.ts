import {lastJsonLine, runPython} from './backendState';
import type {APIRequestContext} from '@playwright/test';
import * as notifications from './notificationFixtures';

export const CHAT_NOTIFICATION_KIND = 'chat_message_notify_v1';
export const SQUAD_ID = 2;

export interface SquadMemberRow {
    id: number;
    username: string;
    push_token: string | null;
}

export interface ChatMessageEventRow {
    id: string;
    dispatched_at: string | null;
    payload: Record<string, unknown>;
}

function dbJson<T>(script: string): T {
    return JSON.parse(lastJsonLine(runPython(script))) as T;
}

export function squadMembers(squadId: number = SQUAD_ID): SquadMemberRow[] {
    return dbJson<SquadMemberRow[]>(`
import json
from db.database import SessionLocal
from models.squad import Squad
db = SessionLocal()
try:
    squad = db.get(Squad, ${squadId})
    if squad is None:
        raise LookupError('Squad introuvable')
    print(json.dumps([
        {'id': member.id, 'username': member.username, 'push_token': member.push_token}
        for member in sorted(squad.members, key=lambda member: member.id)
    ]))
finally:
    db.close()
`);
}

export function otherSquadId(exceptId: number = SQUAD_ID): number {
    return dbJson<{id: number}>(`
import json
from db.database import SessionLocal
from models.squad import Squad
db = SessionLocal()
try:
    squad = db.query(Squad).filter(Squad.id != ${exceptId}).order_by(Squad.id).first()
    if squad is None:
        raise LookupError('Aucune autre squad')
    print(json.dumps({'id': squad.id}))
finally:
    db.close()
`).id;
}

export function createAperoInSquad(squadId: number, ownerUsername: string, label: string): number {
    return dbJson<{aperoId: number}>(`
import json
from datetime import datetime, timezone, timedelta
from db.database import SessionLocal
from models.apero import Apero, AperoParticipant, AperoStatus, ParticipationStatus
from models.user import User
db = SessionLocal()
try:
    owner = db.query(User).filter_by(username=${JSON.stringify(ownerUsername)}).one()
    now = datetime.now(timezone.utc)
    apero = Apero(
        squad_id=${squadId}, creator_id=owner.id, location_name=${JSON.stringify(label)},
        latitude=48.8566, longitude=2.3522, status=AperoStatus.ACTIVE,
        started_at=now, ended_at=now + timedelta(hours=4),
    )
    db.add(apero)
    db.flush()
    db.add(AperoParticipant(
        apero_id=apero.id, user_id=owner.id, status=ParticipationStatus.JOINED,
        created_at=now,
    ))
    db.commit()
    print(json.dumps({'aperoId': apero.id}))
except Exception:
    db.rollback()
    raise
finally:
    db.close()
`).aperoId;
}

export function messageLedgerCount(targetRef: string): number {
    return dbJson<{count: number}>(`
import json
from db.database import SessionLocal
from models.chat_message_notification import ChatMessageNotificationLedger
db = SessionLocal()
try:
    count = db.query(ChatMessageNotificationLedger).filter(
        ChatMessageNotificationLedger.target_ref == ${JSON.stringify(targetRef)},
    ).count()
    print(json.dumps({'count': count}))
finally:
    db.close()
`).count;
}

export function messageNotificationEvents(targetRef: string): ChatMessageEventRow[] {
    return dbJson<ChatMessageEventRow[]>(`
import json
from db.database import SessionLocal
from models.realtime_event import RealtimeEvent
db = SessionLocal()
try:
    matched = []
    for row in db.query(RealtimeEvent).order_by(RealtimeEvent.created_at).all():
        payload = row.payload if isinstance(row.payload, dict) else {}
        if payload.get('push_kind') != ${JSON.stringify(CHAT_NOTIFICATION_KIND)}:
            continue
        if payload.get('target_ref') != ${JSON.stringify(targetRef)}:
            continue
        matched.append({
            'id': str(row.id),
            'dispatched_at': row.dispatched_at.isoformat() if row.dispatched_at else None,
            'payload': payload,
        })
    print(json.dumps(matched))
finally:
    db.close()
`);
}

export function cleanupMessageNotifications(targetRefs: string[]): void {
    if (targetRefs.length === 0) return;
    dbJson<{ok: boolean}>(`
import json
from db.database import SessionLocal
from models.chat_message_notification import ChatMessageNotificationLedger
from models.realtime_event import RealtimeEvent
refs = set(${JSON.stringify(targetRefs)})
db = SessionLocal()
try:
    for row in db.query(RealtimeEvent).all():
        payload = row.payload if isinstance(row.payload, dict) else {}
        if payload.get('target_ref') in refs:
            db.delete(row)
    db.query(ChatMessageNotificationLedger).filter(
        ChatMessageNotificationLedger.target_ref.in_(refs)
    ).delete(synchronize_session=False)
    db.commit()
    print(json.dumps({'ok': True}))
finally:
    db.close()
`);
}

export function postMessageNotify(
    request: APIRequestContext,
    accessToken: string,
    squadId: number,
    messageId: string,
) {
    return request.post(`/api/squads/${squadId}/messages/${messageId}/message-notify`, {
        headers: {Authorization: `Bearer ${accessToken}`},
    });
}

export function postBeerCallMessageNotify(
    request: APIRequestContext,
    accessToken: string,
    squadId: number,
    beerCallId: string,
    messageId: string,
) {
    return request.post(
        `/api/squads/${squadId}/beer-calls/${beerCallId}/messages/${messageId}/message-notify`,
        {headers: {Authorization: `Bearer ${accessToken}`}},
    );
}

export function chatScopeRef(squadId: number, messageId: string): string {
    return `global:${squadId}:${messageId}`;
}

export function beerCallScopeRef(squadId: number, aperoId: number, messageId: string): string {
    return `bc:${squadId}:${aperoId}:${messageId}`;
}

export function messagePayload(event: ChatMessageEventRow): {
    title: string;
    body: string;
    data: Record<string, string>;
} {
    return event.payload.push_message as {
        title: string;
        body: string;
        data: Record<string, string>;
    };
}

export async function waitForEventTokens(
    eventId: string,
    expectedTokens: string[],
    timeoutMs = 90_000,
): Promise<notifications.SinkRecord[]> {
    const records = await notifications.waitForRecords((all) => {
        const found = notifications.recordsForEvent(all, eventId);
        return expectedTokens.every((tokenValue) =>
            found.some((record) => record.token === tokenValue));
    }, timeoutMs);
    return notifications.recordsForEvent(records, eventId);
}
