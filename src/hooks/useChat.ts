// src/hooks/useChat.ts
import {useEffect, useRef, useState, useCallback} from 'react';
import {onValue, push, orderByChild, query, limitToLast} from 'firebase/database';
import {squadChatRef, beerCallChatRef} from '../lib/firebase';
import {notifyChatMessage} from '../lib/chatMessageNotify';
import type {ChatMessage} from '../types/chat';

interface ChatState {
    scope: string;
    messages: ChatMessage[];
    loading: boolean;
    error: string | null;
}

// 📡 Hook de chat temps réel pour un squad ou un apéro
// - Si `beerCallId` est fourni, on écoute la conversation dédiée de l'apéro.
// - Sinon on retombe sur la conversation globale du squad.
// - `enabled` attend la session Firebase autorisée (UID + ACL) avant toute lecture.
export function useChat(squadId: string | undefined, beerCallId?: string | undefined, enabled = true) {
    const scope = `${squadId ?? ''}|${beerCallId ?? ''}|${enabled ? 'ready' : 'closed'}`;
    const loadingWhenReady = Boolean(
        enabled && squadId && (beerCallId === undefined || beerCallId),
    );
    const [state, setState] = useState<ChatState>(() => ({
        scope,
        messages: [],
        loading: loadingWhenReady,
        error: null,
    }));

    const mountedRef = useRef(true);
    const scopeRef = useRef(scope);
    scopeRef.current = scope;
    const notifyControllers = useRef<Set<AbortController>>(new Set());

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    // Un changement de conversation ou un démontage annule les POST de
    // notification encore en vol : aucune tentative ne part pour l'ancien scope.
    useEffect(() => () => {
        notifyControllers.current.forEach((controller) => controller.abort());
        notifyControllers.current.clear();
    }, [scope]);

    // Un changement de scope/session rend immédiatement l'ancien état invisible,
    // sans setState synchrone dans l'effet : aucune fuite d'un autre compte.
    const current = state.scope === scope
        ? state
        : {scope, messages: [], loading: loadingWhenReady, error: null};

    useEffect(() => {
        if (!enabled || !squadId || (beerCallId !== undefined && !beerCallId)) {
            return;
        }

        try {
            // Requête : triée par timestamp, on garde les 50 derniers messages
            const chatRef = beerCallId
                ? beerCallChatRef(squadId, beerCallId)
                : squadChatRef(squadId);
            const q = query(
                chatRef,
                orderByChild('timestamp'),
                limitToLast(50)
            );

            const unsubscribe = onValue(
                q,
                (snapshot) => {
                    const data = (snapshot.val() ?? {}) as Record<string, Omit<ChatMessage, 'id'>>;
                    const list: ChatMessage[] = Object.entries(data).map(([id, value]) => ({
                        ...value,
                        id,
                    }));
                    setState({scope, messages: list, loading: false, error: null});
                },
                (err) => {
                    console.error('❌ Erreur chat Firebase:', err);
                    setState({
                        scope,
                        messages: [],
                        loading: false,
                        error: err.message || 'Impossible de charger les messages.',
                    });
                }
            );

            return () => unsubscribe();
        } catch (e) {
            console.error('❌ Exception init chat Firebase:', e);
            const timer = window.setTimeout(() => {
                setState({
                    scope,
                    messages: [],
                    loading: false,
                    error: (e as Error)?.message || 'Erreur d\'initialisation du chat',
                });
            }, 0);
            return () => window.clearTimeout(timer);
        }
    }, [squadId, beerCallId, enabled, scope]);

    // ✉️ Envoie un message et renvoie true si l'écriture a réussi
    const sendMessage = useCallback(async (payload: Omit<ChatMessage, 'id' | 'timestamp'> & { timestamp?: number }) => {
        if (!squadId || !enabled) return false;
        try {
            const target = beerCallId
                ? beerCallChatRef(squadId, beerCallId)
                : squadChatRef(squadId);
            const message: Record<string, unknown> = {
                ...payload,
                timestamp: Date.now(),
            };
            const linkedBeerCallId = beerCallId || payload.beerCallId;
            if (linkedBeerCallId) message.beerCallId = linkedBeerCallId;
            const created = await push(target, message);

            // Notification best-effort après le push RTDB réussi : le serveur
            // relit le message et ne rejoue jamais l'écriture. Un échec de
            // notification ne change jamais le résultat de l'envoi.
            const messageId = created.key;
            if (messageId) {
                const notifyPath = beerCallId
                    ? `/squads/${squadId}/beer-calls/${encodeURIComponent(beerCallId)}/messages/${encodeURIComponent(messageId)}/message-notify`
                    : `/squads/${squadId}/messages/${encodeURIComponent(messageId)}/message-notify`;
                const sendScope = scope;
                void notifyChatMessage(
                    notifyPath,
                    () => mountedRef.current && scopeRef.current === sendScope,
                    notifyControllers.current,
                ).catch(() => undefined);
            }
            return true;
        } catch (e) {
            console.error('❌ Échec envoi message:', e);
            return false;
        }
    }, [squadId, beerCallId, enabled, scope]);

    return {
        messages: current.messages,
        sendMessage,
        loading: current.loading,
        error: current.error,
    };
}
