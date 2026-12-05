import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {api} from '../lib/api';
import type {BarOut, BardexCity, BardexCollectionOut, BardexRevealOut} from '../types/bardex';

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

/** Collection d'un utilisateur (`me`, id numérique ou `u_<id>`), filtrée par ville. */
export function useBardexCollection(userRef: string | number, city?: string) {
    return useQuery({
        queryKey: ['bardex', 'collection', userRef, city],
        queryFn: async () => {
            const response = await api.get<BardexCollectionOut>(
                `/bardex/users/${encodeURIComponent(String(userRef))}/collection`,
                {params: city ? {city} : undefined},
            );
            return response.data;
        },
    });
}

/** Villes actives et leur total de bars. */
export function useBardexCities() {
    return useQuery({
        queryKey: ['bardex', 'cities'],
        queryFn: async () => {
            const response = await api.get<BardexCity[]>('/bardex/cities');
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
        onSuccess: () =>
            queryClient.invalidateQueries({queryKey: ['bardex', 'pending-reveals']}),
    });
}
