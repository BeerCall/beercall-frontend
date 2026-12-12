/**
 * Briques visuelles communes aux cartes de stories du récap.
 *
 * Aucun état métier : compteur animé, podium d'avatars portrait, ligne de
 * classement surlignée et bloc de texte taquin. Les cartes restent pures et
 * reçoivent leurs données du registre (`recapStories.tsx`).
 */

import {useEffect, useState, type ReactNode} from 'react';
import {AvatarImage} from '../../Avatar/AvatarImage';
import type {AvatarSprites} from '../../../types/avatar';

interface CounterProps {
    value: number;
    reducedMotion: boolean;
    className?: string;
}

/**
 * Gros chiffre en compteur animé. `reducedMotion` affiche directement la
 * valeur finale (aucune animation de mouvement, WCAG 2.2.2).
 */
export function Counter({value, reducedMotion, className}: CounterProps) {
    const [display, setDisplay] = useState(0);

    useEffect(() => {
        if (reducedMotion) return;
        let frame = 0;
        let start: number | null = null;
        const duration = 900;
        const tick = (now: number) => {
            if (start === null) start = now;
            const progress = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - progress, 3);
            setDisplay(Math.round(value * eased));
            if (progress < 1) frame = window.requestAnimationFrame(tick);
        };
        frame = window.requestAnimationFrame(tick);
        return () => window.cancelAnimationFrame(frame);
    }, [value, reducedMotion]);

    return <span className={className}>{reducedMotion ? value : display}</span>;
}

interface StoryBodyProps {
    children: ReactNode;
}

/** Corps centré d'une carte, dans la zone laissée par `StoryFrame`. */
export function StoryBody({children}: StoryBodyProps) {
    return (
        <div className="flex min-h-0 flex-1 flex-col justify-center gap-2.5 text-center">
            {children}
        </div>
    );
}

interface TauntProps {
    children: ReactNode;
}

/** Phrase taquine et bienveillante sous un chiffre. */
export function Taunt({children}: TauntProps) {
    return (
        <p className="mx-auto max-w-[19rem] text-sm font-semibold leading-snug text-amber-200/90">
            {children}
        </p>
    );
}

export interface PodiumEntry {
    key: string;
    rankLabel: string;
    username: string;
    sprites: AvatarSprites;
    /** Valeur principale, déjà formatée (« 15 », « 1010 pts », « 47 j »). */
    value: ReactNode;
    caption?: ReactNode;
    isMe?: boolean;
}

interface PodiumProps {
    entries: PodiumEntry[];
}

/**
 * Podium d'avatars portrait, ordre visuel 2-1-3. Avec deux entrées, pas de
 * troisième place fabriquée. L'entrée du lecteur est cerclée d'ambre.
 */
export function Podium({entries}: PodiumProps) {
    const top = entries.slice(0, 3);
    if (top.length === 0) return null;
    const ordered = top.length === 3 ? [top[1], top[0], top[2]] : top;
    const firstKey = top[0].key;

    return (
        <div className="flex items-end justify-center gap-2">
            {ordered.map((entry) => {
                const isFirst = entry.key === firstKey;
                return (
                    <div key={entry.key} className="flex min-w-0 flex-1 basis-0 flex-col items-center">
                        <span
                            className={`rounded-full px-2 py-0.5 text-sm font-black ${
                                entry.isMe
                                    ? 'bg-amber-300 text-slate-950'
                                    : 'bg-white/10 text-white/80'
                            }`}
                        >
                            {entry.rankLabel}
                        </span>
                        <div
                            className={`mt-1.5 rounded-full p-0.5 ${
                                entry.isMe ? 'bg-amber-300' : 'bg-white/15'
                            }`}
                        >
                            <AvatarImage
                                sprites={entry.sprites}
                                username={entry.username}
                                kind="portrait"
                                sizePx={isFirst ? 64 : 54}
                                className="rounded-full bg-white/10"
                                eager
                            />
                        </div>
                        <p className="mt-1 w-full truncate text-center text-sm font-bold text-white">
                            {entry.username}
                        </p>
                        <p className="text-xl leading-none font-black text-amber-200">
                            {entry.value}
                        </p>
                        {entry.caption ? (
                            <p className="mt-0.5 w-full text-center text-sm leading-tight text-white/70">
                                {entry.caption}
                            </p>
                        ) : null}
                    </div>
                );
            })}
        </div>
    );
}

export interface RankRowData {
    key: string;
    rankLabel?: string;
    username: string;
    sprites: AvatarSprites;
    value?: ReactNode;
    caption?: ReactNode;
    isMe?: boolean;
    muted?: boolean;
}

interface RankRowProps {
    row: RankRowData;
}

/** Ligne de classement compacte (ma ligne, dormeurs, membres hors podium). */
export function RankRow({row}: RankRowProps) {
    const tone = row.isMe
        ? 'border-amber-300/70 bg-amber-300/10'
        : row.muted
            ? 'border-white/10 bg-white/[0.03]'
            : 'border-white/10 bg-white/[0.06]';
    return (
        <div className={`flex items-center gap-2 rounded-xl border px-2 py-1.5 ${tone}`}>
            {row.rankLabel ? (
                <span className="w-20 shrink-0 text-sm font-black text-amber-200">
                    {row.rankLabel}
                </span>
            ) : null}
            <AvatarImage
                sprites={row.sprites}
                username={row.username}
                kind="portrait"
                sizePx={32}
                className="shrink-0 rounded-full bg-white/10"
            />
            <div className="min-w-0 flex-1 text-left">
                <p className="truncate text-sm font-bold text-white">
                    {row.username}
                    {row.isMe ? ' · toi' : ''}
                </p>
                {row.caption ? (
                    <p className="truncate text-sm leading-tight text-white/60">{row.caption}</p>
                ) : null}
            </div>
            {row.value ? (
                <span className="shrink-0 text-sm font-black text-amber-200">{row.value}</span>
            ) : null}
        </div>
    );
}
