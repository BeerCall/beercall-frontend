/**
 * Story 10 — personnalité apéro (règles pures de `recapPersonality.ts`).
 * Affichée si `totals.apero_count ≥ 1` (contrat §14.9).
 */

import type {RecapTotals} from '../../../types/recap';
import type {Personality} from '../../../lib/recapPersonality';
import {PERSONALITY_COPY} from '../../../lib/recapCopy';
import {StoryBody} from './StoryKit';

interface PersonalityStoryProps {
    personality: Personality;
    totals: RecapTotals;
}

export default function PersonalityStory({personality, totals}: PersonalityStoryProps) {
    const chips = [
        PERSONALITY_COPY.chips.joined(totals.apero_count),
        PERSONALITY_COPY.chips.hosted(totals.hosted_count),
        PERSONALITY_COPY.chips.declined(totals.declined_count),
    ];

    return (
        <StoryBody>
            <div>
                <p className="text-sm font-black tracking-[0.22em] text-amber-300 uppercase">
                    {PERSONALITY_COPY.title}
                </p>
                <p className="mt-2 text-7xl leading-none" aria-hidden="true">
                    {personality.emoji}
                </p>
                <p className="mt-1 text-3xl leading-tight font-black tracking-tight text-white">
                    {personality.name}
                </p>
                <p className="mt-2 text-sm font-semibold leading-snug text-white/80">
                    {personality.phrase}
                </p>
            </div>

            <div className="flex flex-wrap justify-center gap-1.5">
                {chips.map((chip) => (
                    <span
                        key={chip}
                        className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-sm font-bold text-white/80"
                    >
                        {chip}
                    </span>
                ))}
            </div>
        </StoryBody>
    );
}
