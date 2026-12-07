/**
 * Story 6 — bar fétiche et cartes Bardex de l'année.
 * Affichée si `visit_count ≥ 2` ou `capture_count ≥ 1` ; chaque bloc absent
 * est masqué (contrat §14.9).
 */

import {useState} from 'react';
import type {BarRarity} from '../../../types/bardex';
import type {RecapBardex, RecapFavoritePlace} from '../../../types/recap';
import {FAVORITE_PLACE_COPY, formatDayMonth} from '../../../lib/recapCopy';
import {StoryBody} from './StoryKit';

interface FavoritePlaceStoryProps {
    place: RecapFavoritePlace | null;
    bardex: RecapBardex;
    barCount: number;
    timeZone: string;
    year: number;
}

const RARITY_STYLE: Record<BarRarity, string> = {
    common: 'bg-slate-200 text-slate-800',
    rare: 'bg-sky-300 text-sky-950',
    epic: 'bg-violet-300 text-violet-950',
    legendary: 'bg-amber-300 text-amber-950',
};

export default function FavoritePlaceStory({
    place,
    bardex,
    barCount,
    timeZone,
    year,
}: FavoritePlaceStoryProps) {
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    const showPlace = place !== null && place.visit_count >= 2;
    const showBardex = bardex.capture_count >= 1;
    const card = bardex.best_card;
    const showThumb =
        card !== null && card.thumb_url !== null && failedUrl !== card.thumb_url;

    if (!showPlace && !showBardex) return null;

    return (
        <StoryBody>
            {showPlace && place ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.06] px-3 py-3">
                    <p className="text-sm font-black tracking-[0.22em] text-amber-300 uppercase">
                        {place.kind === 'bar' ? FAVORITE_PLACE_COPY.title : FAVORITE_PLACE_COPY.nameKicker}
                    </p>
                    <p className="mt-1 truncate text-3xl leading-none font-black tracking-tight text-white">
                        <span aria-hidden="true">{place.icon ?? '🍺'} </span>
                        {place.name}
                    </p>
                    {place.city ? (
                        <p className="mt-1 text-sm font-medium text-white/60">{place.city}</p>
                    ) : null}
                    <p className="mt-1 text-base font-bold text-amber-200">
                        {FAVORITE_PLACE_COPY.visits(place.visit_count)}
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-white/70">
                        {place.kind === 'bar'
                            ? FAVORITE_PLACE_COPY.subtitle
                            : FAVORITE_PLACE_COPY.nameKicker}
                    </p>
                </div>
            ) : null}

            {showBardex ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.06] px-3 py-3 text-left">
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-black tracking-[0.22em] text-amber-300 uppercase">
                            {FAVORITE_PLACE_COPY.bardexKicker}
                        </p>
                        <p className="text-sm font-bold text-white/70">
                            {FAVORITE_PLACE_COPY.captures(bardex.capture_count)}
                        </p>
                    </div>

                    {card ? (
                        <div className="mt-2 flex items-center gap-2">
                            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-white/10">
                                {showThumb && card.thumb_url ? (
                                    <img
                                        src={card.thumb_url}
                                        alt=""
                                        draggable={false}
                                        loading="lazy"
                                        decoding="async"
                                        className="h-full w-full object-cover"
                                        onError={() => setFailedUrl(card.thumb_url)}
                                    />
                                ) : (
                                    <span
                                        className="flex h-full w-full items-center justify-center text-2xl"
                                        aria-hidden="true"
                                    >
                                        {card.icon || '🍺'}
                                    </span>
                                )}
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-base font-black text-white">{card.name}</p>
                                <p className="truncate text-sm font-medium text-white/60">
                                    {card.city}
                                </p>
                                <div className="mt-1 flex flex-wrap items-center gap-1">
                                    <span
                                        className={`rounded-full px-2 py-0.5 text-sm font-black uppercase ${RARITY_STYLE[card.rarity]}`}
                                    >
                                        {card.rarity_label}
                                    </span>
                                    <span className="text-sm font-medium text-white/60">
                                        {FAVORITE_PLACE_COPY.capturedOn(
                                            formatDayMonth(card.captured_at, timeZone),
                                        )}
                                    </span>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <p className="mt-2 text-sm font-medium text-white/70">
                            {FAVORITE_PLACE_COPY.bardexTitle}
                        </p>
                    )}
                </div>
            ) : null}

            {barCount > 0 ? (
                <p className="text-sm font-semibold text-amber-200/90">
                    {FAVORITE_PLACE_COPY.bars(barCount)} en {year}
                </p>
            ) : null}
        </StoryBody>
    );
}
