import type {CSSProperties} from 'react';

/** Rayon de capture imposé par le backend (D2). */
export const BARDEX_CAPTURE_RADIUS_METERS = 500;

const EARTH_RADIUS_METERS = 6_371_000;
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const FALLBACK_GRADIENT = ['#0f172a', '#334155', '#64748b'];

/**
 * Dégradé inline de carte. Les stops invalides sont ignorés ; s'il en reste
 * moins de deux, un dégradé de repli est appliqué (T8, aucune dépendance
 * à la détection Tailwind).
 */
export function gradientStyle(stops: string[]): CSSProperties {
    const valid = Array.isArray(stops)
        ? stops.filter((stop) => typeof stop === 'string' && HEX_COLOR.test(stop.trim()))
        : [];
    const colors = valid.length >= 2 ? valid.map((stop) => stop.trim()) : FALLBACK_GRADIENT;
    return {backgroundImage: `linear-gradient(135deg, ${colors.join(', ')})`};
}

/** Recherche insensible aux accents et à la casse (NFD, marques retirées). */
export function normalizeSearch(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Distance haversine en mètres entre deux points géographiques. */
export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const dLat = toRadians(lat2 - lat1);
    const dLng = toRadians(lng2 - lng1);
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a)));
}
