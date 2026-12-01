import {useEffect, useRef, useState} from 'react';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {api} from '../lib/api';
import type {
    InvitationCandidates,
    InvitationCreatePayload,
    InvitationResult,
} from '../types/aperoInvitations';

interface InvitationScope {
    squadId: string;
    beerCallId: string;
}

const basePath = ({squadId, beerCallId}: InvitationScope) =>
    `/squads/${squadId}/beer-calls/${beerCallId}/invitations`;

const candidatesKey = ({squadId, beerCallId}: InvitationScope, query: string) =>
    ['apero-invitations', squadId, beerCallId, query] as const;

export function useInvitationCandidates(
    {squadId, beerCallId}: InvitationScope,
    query: string,
    enabled: boolean,
) {
    const normalized = query.trim();
    const ready = enabled && Boolean(squadId && beerCallId) && normalized.length >= 3;
    const result = useQuery({
        queryKey: candidatesKey({squadId, beerCallId}, normalized),
        queryFn: async ({signal}) => {
            const response = await api.get<InvitationCandidates>(
                `${basePath({squadId, beerCallId})}/candidates`,
                {params: {q: normalized}, signal},
            );
            return response.data;
        },
        enabled: ready,
        retry: false,
        staleTime: 0,
        refetchOnMount: 'always',
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
    });

    const [expired, setExpired] = useState(false);
    const [windowEnded, setWindowEnded] = useState(false);
    const nudged = useRef('');
    const refetch = result.refetch;

    useEffect(() => {
        const data = result.data;
        if (!ready || !data) {
            const reset = window.setTimeout(() => {
                setExpired(false);
                setWindowEnded(false);
            }, 0);
            return () => window.clearTimeout(reset);
        }
        let cancelled = false;
        let timer: number | undefined;
        // Ancrage unique à la réception : l'heure serveur avance ensuite avec le
        // temps client écoulé, même si le cache a été rempli plusieurs secondes avant.
        const anchorServer = Date.parse(data.server_now);
        const anchorClient = result.dataUpdatedAt > 0 ? result.dataUpdatedAt : Date.now();
        const evaluate = () => {
            if (cancelled) return;
            const serverNow = anchorServer + (Date.now() - anchorClient);
            const aperoExpire = Date.parse(data.apero_expires_at);
            const windowEnd = Date.parse(data.window_ends_at);
            const isExpired = serverNow >= aperoExpire;
            const ended = data.window_index === 0 && serverNow >= windowEnd;
            setExpired(isExpired);
            setWindowEnded(ended);
            if (isExpired) return;
            const next = Math.min(windowEnd, aperoExpire) - serverNow;
            if (next > 0) {
                // Réveil à l'échéance serveur (créneau 1 ou fermeture), puis revalidation.
                timer = window.setTimeout(() => {
                    evaluate();
                    void refetch();
                }, Math.min(Math.max(next, 250), 4 * 60 * 60 * 1000));
                return;
            }
            // Échéance déjà franchie : une seule relance par payload serveur, jamais
            // une boucle à délai zéro. La réponse suivante fournit le créneau 1 ou 409.
            const marker = `${data.server_now}:${data.window_index}`;
            if (nudged.current === marker) return;
            nudged.current = marker;
            timer = window.setTimeout(() => {
                evaluate();
                void refetch();
            }, 500);
        };
        timer = window.setTimeout(evaluate, 0);
        return () => {
            cancelled = true;
            if (timer !== undefined) window.clearTimeout(timer);
        };
    }, [ready, result.data, result.dataUpdatedAt, refetch]);

    return {...result, expired, windowEnded};
}

export function useCreateInvitation({squadId, beerCallId}: InvitationScope) {
    const queryClient = useQueryClient();
    return useMutation({
        retry: false,
        mutationFn: async (payload: InvitationCreatePayload) => {
            const response = await api.post<InvitationResult>(
                basePath({squadId, beerCallId}),
                payload,
            );
            return response.data;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({
                queryKey: ['apero-invitations', squadId, beerCallId],
            });
        },
    });
}
