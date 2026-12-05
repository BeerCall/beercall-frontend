import type { AvatarSprites } from './avatar';
import type { BeerCall as ApiBeerCall } from './api';

/** Apéro API enrichi du lien Bardex (F1) ; absent pour un lieu libre. */
export interface BeerCall extends ApiBeerCall {
    bar_id?: string | null;
}

export type { SquadDetails } from './api';

export interface Profile {
    username?: string;
    avatar?: Record<string, unknown>; // assuming it's a generic config object for AvatarCanvas
    /** B04 — sprites 2D de la tenue courante, si l'API les expose. */
    avatar_sprites?: AvatarSprites;
}
