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
    /**
     * Date de capture ISO-8601. Pour le profil d'autrui, le backend renvoie une
     * date seule (minuit UTC) : la formater en `timeZone: 'UTC'` pour éviter un
     * décalage J-1 dans les fuseaux négatifs.
     */
    captured_at?: string | null;
    active: boolean;
}

/** Progression d'un utilisateur dans une ville. */
export interface BardexCityProgress {
    city: string;
    captured: number;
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

/**
 * Entrée du podium public d'un bar (R6, endpoint `/bardex/bars/{id}/stats`).
 * `user_id` vaut `null` et `username` « Anonyme » pour un visiteur qui ne
 * partage aucune squad avec le lecteur (S-1) : aucun lien, style discret.
 */
export interface BardexPodiumEntry {
    user_id: number | null;
    username: string;
    visits: number;
}

/**
 * Statistiques publiques d'un bar pour le verso « PODIUM PILIERS ».
 * `my_visits` = mes apéros validés dans ce bar ; `total_visitors` = visiteurs
 * distincts ; `podium` = top 3 trié par visites décroissantes.
 */
export interface BardexBarStatsOut {
    bar_id: string;
    my_visits: number;
    total_visitors: number;
    podium: BardexPodiumEntry[];
    /**
     * Rang du lecteur sur ce bar (1 = maire). Ajouté par le backend B10 ;
     * absent tant que la migration n'est pas déployée, d'où l'optionnel.
     */
    my_rank?: number | null;
}

/** Capture non encore révélée, rejouée par l'animation d'ouverture (T6). */
export interface BardexRevealOut {
    capture_id: number;
    captured_at: string;
    reward_pills_awarded: number;
    /**
     * Trophées gagnés par le BeerCall qui a débloqué la carte (B10, persistés
     * sur la capture). Absent avant la migration : traité comme 0.
     */
    trophies_awarded?: number;
    bar: BarOut;
}
