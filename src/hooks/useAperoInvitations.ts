import {useEffect, useRef, useState} from 'react';
import {useInfiniteQuery, useMutation, useQueryClient} from '@tanstack/react-query';
import {api} from '../lib/api';
import type {
    InvitationCandidate,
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

const EMPTY_PAGES: InvitationCandidates[] = [];

const uniqueCandidates = (pages: InvitationCandidates[]): InvitationCandidate[] => {    const seen = new Set<number>();
    const items: InvitationCandidate[] = [];
    for (const page of pages) {
        for (const item of page.items) {
            if (seen.has(item.user_id)) continue;
            seen.add(item.user_id);
            items.push(item);
        }
    }
    return items;
};

export function useInvitationCandidates(
    scope: InvitationScope,
    query: string,
    enabled: boolean,
) {
    const normalized = query.trim();
    const ready = enabled && Boolean(scope.squadId && scope.beerCallId);
    const queryClient = useQueryClient();

    const result = useInfiniteQuery({
        queryKey: candidatesKey(scope, normalized),
        queryFn: async ({pageParam, signal}) => {
            const response = await api.get<InvitationCandidates>(
                `${basePath(scope)}/candidates`,
                {params: {q: normalized, offset: pageParam}, signal},
            );
            return response.data;
        },
        initialPageParam: 0,
        getNextPageParam: (lastPage) => lastPage.next_offset ?? undefined,
        enabled: ready,
        retry: false,
        staleTime: 0,
        refetchOnMount: 'always',
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
    });

    const pages = result.data?.pages ?? EMPTY_PAGES;
    const latest = pages.length > 0 ? pages[pages.length - 1] : undefined;
    const items = uniqueCandidates(pages);

    const [expired, setExpired] = useState(false);
    const [windowEnded, setWindowEnded] = useState(false);
    const nudged = useRef('');
    const refetch = result.refetch;

    // Une page plus récente dans un autre créneau ne doit pas être fusionnée :
    // on repart de la page 0 plutôt que d'afficher un mélange incohérent.
    useEffect(() => {
        if (pages.length < 2) return;
        const first = pages[0].window_index;
        if (pages.some((page) => page.window_index !== first)) {
            void queryClient.resetQueries({
                queryKey: ['apero-invitations', scope.squadId, scope.beerCallId, normalized],
            });
        }
    }, [pages, queryClient, scope.squadId, scope.beerCallId, normalized]);

    useEffect(() => {
        const data = latest;
        if (!ready || !data) {
            const reset = window.setTimeout(() => {
                setExpired(false);
                setWindowEnded(false);
            }, 0);
            return () => window.clearTimeout(reset);
        }
        let cancelled = false;
        let timer: number | undefined;
        // Ancrage sur la réponse la plus fraîche (dernière page reçue) : charger
        // une page suivante ne réancre pas l'heure d'une page plus ancienne.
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
                timer = window.setTimeout(() => {
                    evaluate();
                    void refetch();
                }, Math.min(Math.max(next, 250), 4 * 60 * 60 * 1000));
                return;
            }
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
    }, [ready, latest, result.dataUpdatedAt, refetch]);

    return {
        ...result,
        items,
        windowIndex: latest?.window_index ?? null,
        windowEndsAt: latest?.window_ends_at ?? null,
        expired,
        windowEnded,
    };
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
