/**
 * Bardex — miroir frontend des schémas backend (plan-bardex §4.4).
 * Les noms restent en snake_case : ils viennent directement de l'API.
 */

export type BarRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface BarOut {
    id: string;
    dex_num: string;
    name: string;
    address: string | null;
    district: string | null;
    city: string;
    type: string;
    icon: string;
    rarity: BarRarity;
    rarity_label: string;
    /** 3 stops hex `#rrggbb` convertis depuis la vitrine (T8). */
    gradient: string[];
    reward_pills: number;
    latitude: number;
    longitude: number;
    captured: boolean;
    /** Champs masqués par l'API tant que l'appelant n'a pas capturé le bar (D9). */
    concept_title?: string | null;
    flavor_text?: string | null;
    artwork_url?: string | null;
    thumb_url?: string | null;
}

/** Carte de collection : bar + métadonnées de capture. */
export interface BardexCardOut extends BarOut {
    captured_at?: string | null;
    active: boolean;
}

/** Progression d'un utilisateur dans une ville. */
export interface BardexCityProgress {
    city: string;
    captured: number;
    total: number;
}

/** Ville active proposée par `GET /api/bardex/cities`. */
export interface BardexCity {
    city: string;
    total: number;
}

export interface BardexCollectionOut {
    user_id: number;
    username: string;
    captured: number;
    total: number;
    cities: BardexCityProgress[];
    cards: BardexCardOut[];
}

/** Capture non encore révélée, rejouée par l'animation d'ouverture (T6). */
export interface BardexRevealOut {
    capture_id: number;
    captured_at: string;
    reward_pills_awarded: number;
    bar: BarOut;
}

/** Sélection d'un bar Bardex, ou lieu libre sans carte (D1). */
export type BarSelection =
    | {kind: 'bar'; bar: BarOut}
    | {kind: 'free'; name: string};
