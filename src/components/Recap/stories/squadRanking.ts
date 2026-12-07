/**
 * Petites règles d'affichage des classements de squad.
 *
 * Le backend trie et fournit les rangs (contrat §14.3/§14.5) : ces helpers ne
 * retrient jamais, ils découpent le top 3 et repèrent la ligne du lecteur.
 */

import {formatRankLabel} from '../../../lib/recapCopy';

/** Égalité partagée : au moins deux entrées au même rang. */
export function isTiedRank<T extends {rank: number}>(entries: readonly T[], rank: number): boolean {
    return entries.filter((entry) => entry.rank === rank).length > 1;
}

/** Rang formaté, avec « ex æquo » si le rang est partagé. */
export function rankLabel<T extends {rank: number}>(entries: readonly T[], entry: T): string {
    return formatRankLabel(entry.rank, isTiedRank(entries, entry.rank));
}

/**
 * Top 3 déjà ordonné par l'API + la ligne du lecteur si elle est plus bas.
 * `isMe` identifie l'entrée du lecteur ; `meSource` permet de retrouver sa
 * ligne même quand le top est filtré (ex. refus à 0 hors podium).
 */
export function splitTopThree<T>(
    entries: readonly T[],
    isMe: (entry: T) => boolean,
    meSource: readonly T[] = entries,
): {top: T[]; me: T | null} {
    const top = entries.slice(0, 3);
    const me = meSource.find(isMe) ?? null;
    const meInTop = me !== null && top.some((entry) => isMe(entry));
    return {top, me: meInTop ? null : me};
}
