/**
 * Story 2 — chiffres clés : apéros, potes, squads, bars (+ villes).
 * Affichée si `totals.apero_count ≥ 1` (contrat §14.9).
 */

import type {RecapTotals} from '../../../types/recap';
import {KEY_NUMBERS_COPY} from '../../../lib/recapCopy';
import {Counter, StoryBody} from './StoryKit';

interface KeyNumbersStoryProps {
    totals: RecapTotals;
    reducedMotion: boolean;
}

interface StatTileProps {
    value: number;
    label: string;
    reducedMotion: boolean;
}

function StatTile({value, label, reducedMotion}: StatTileProps) {
    return (
        <div className="rounded-2xl border border-white/10 bg-white/[0.06] px-3 py-3">
            <Counter
                value={value}
                reducedMotion={reducedMotion}
                className="block text-4xl leading-none font-black tracking-tight text-amber-200"
            />
            <p className="mt-1 text-sm font-bold text-white/70">{label}</p>
        </div>
    );
}

export default function KeyNumbersStory({totals, reducedMotion}: KeyNumbersStoryProps) {
    const {labels} = KEY_NUMBERS_COPY;

    return (
        <StoryBody>
            <div>
                <p className="text-5xl" aria-hidden="true">📊</p>
                <p className="mt-2 text-sm font-bold text-white/70">{KEY_NUMBERS_COPY.subtitle}</p>
            </div>

            <div className="grid grid-cols-2 gap-2">
                <StatTile
                    value={totals.apero_count}
                    label={labels.aperos}
                    reducedMotion={reducedMotion}
                />
                <StatTile
                    value={totals.hosted_count}
                    label={labels.hosted}
                    reducedMotion={reducedMotion}
                />
                <StatTile
                    value={totals.friend_count}
                    label={labels.friends}
                    reducedMotion={reducedMotion}
                />
                <StatTile
                    value={totals.squad_count}
                    label={labels.squads}
                    reducedMotion={reducedMotion}
                />
                <StatTile
                    value={totals.bar_count}
                    label={labels.bars}
                    reducedMotion={reducedMotion}
                />
                <StatTile
                    value={totals.city_count}
                    label={labels.cities}
                    reducedMotion={reducedMotion}
                />
            </div>
        </StoryBody>
    );
}
