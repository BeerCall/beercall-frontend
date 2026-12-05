// src/hooks/useChat.ts
import {useEffect, useState, useCallback} from 'react';
import {onValue, push, orderByChild, query, limitToLast} from 'firebase/database';
import {squadChatRef, beerCallChatRef} from '../lib/firebase';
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
            await push(target, message);
            return true;
        } catch (e) {
            console.error('❌ Échec envoi message:', e);
            return false;
        }
    }, [squadId, beerCallId, enabled]);

    return {
        messages: current.messages,
        sendMessage,
        loading: current.loading,
        error: current.error,
    };
}
