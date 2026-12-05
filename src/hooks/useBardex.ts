import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {api} from '../lib/api';
import type {
    BarOut,
    BardexBarStatsOut,
    BardexCollectionOut,
    BardexRevealOut,
} from '../types/bardex';

const ONE_HOUR = 60 * 60 * 1000;

/** Catalogue actif d'une ville pour la combobox (T10) : un appel par ville, gardé 1 h. */
export function useBars(city?: string) {
    return useQuery({
        queryKey: ['bardex', 'bars', city],
        queryFn: async () => {
            const response = await api.get<BarOut[]>('/bardex/bars', {
                params: city ? {city} : undefined,
            });
            return response.data;
        },
        staleTime: ONE_HOUR,
    });
}

/** Collection d'un utilisateur (`me`, id numérique ou `u_<id>`). */
export function useBardexCollection(userRef: string | number) {
    return useQuery({
        queryKey: ['bardex', 'collection', userRef],
        queryFn: async () => {
            const response = await api.get<BardexCollectionOut>(
                `/bardex/users/${encodeURIComponent(String(userRef))}/collection`,
            );
            return response.data;
        },
    });
}

/** Statistiques publiques d'un bar : recto « N VIS. / N SOL. » et verso podium (R6). */
export function useBardexBarStats(barId: string | null) {
    return useQuery({
        queryKey: ['bardex', 'bar-stats', barId],
        enabled: Boolean(barId),
        staleTime: 60 * 1000,
        queryFn: async () => {
            const response = await api.get<BardexBarStatsOut>(
                `/bardex/bars/${encodeURIComponent(String(barId))}/stats`,
            );
            return response.data;
        },
    });
}

/** Captures non encore révélées, rejouées au retour au premier plan (T6). */
export function usePendingReveals() {
    return useQuery({
        queryKey: ['bardex', 'pending-reveals'],
        queryFn: async () => {
            const response = await api.get<BardexRevealOut[]>('/bardex/me/pending-reveals');
            return response.data;
        },
    });
}

/** Marque une capture comme révélée (idempotent côté backend). */
export function useMarkRevealed() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (captureId: number) => api.post(`/bardex/captures/${captureId}/revealed`),
        retry: 2,
        onSuccess: () => {
            // La carte vient d'être révélée : rafraîchir l'attente, la collection
            // (compteurs/grille), les stats du bar (podium/visites) et le profil.
            queryClient.invalidateQueries({queryKey: ['bardex', 'pending-reveals']});
            queryClient.invalidateQueries({queryKey: ['bardex', 'collection']});
            queryClient.invalidateQueries({queryKey: ['bardex', 'bar-stats']});
            queryClient.invalidateQueries({queryKey: ['profile']});
        },
    });
}
