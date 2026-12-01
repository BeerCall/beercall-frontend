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
    return useQuery({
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
        staleTime: 15_000,
    });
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
