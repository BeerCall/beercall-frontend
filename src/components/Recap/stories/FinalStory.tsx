/**
 * Story 15 — carte finale interactive : Rejouer et Classements de la squad.
 * Pas de bouton Partager en v1 (R5 hors première livraison).
 */

import {useEffect, useRef} from 'react';
import {Loader2, RotateCcw, Trophy} from 'lucide-react';
import {Link} from 'react-router-dom';
import type {PersonalRecap, SquadRecap} from '../../../types/recap';
import type {Personality} from '../../../lib/recapPersonality';
import {FINAL_COPY, partialLabel} from '../../../lib/recapCopy';
import SquadIcon from '../../UI/SquadIcon';
import {Counter, StoryBody} from './StoryKit';

interface FinalStoryProps {
    personal: PersonalRecap;
    squad: SquadRecap | null;
    squadError: boolean;
    /** Une reprise des classements est en vol après un échec. */
    squadRetrying: boolean;
    personality: Personality;
    reducedMotion: boolean;
    onReplay: () => void;
    onRetrySquad: () => void;
}

function numericSquadId(squadId: string): number | null {
    const value = Number(squadId.replace(/^sq_/, ''));
    return Number.isInteger(value) && value > 0 ? value : null;
}

export default function FinalStory({
    personal,
    squad,
    squadError,
    squadRetrying,
    personality,
    reducedMotion,
    onReplay,
    onRetrySquad,
}: FinalStoryProps) {
    const {period, totals, me} = personal;
    const partial = period.is_partial ? partialLabel(period.as_of, period.timezone) : '';
    const bestFriend = personal.best_friends[0] ?? null;
    const place = personal.favorite_place;
    const hasSquadStory =
        squad !== null &&
        squad.member_count >= 2 &&
        (squad.apero_count >= 1 || squad.spenders.some((entry) => entry.capsules > 0));
    const squadId =
        squad !== null && hasSquadStory ? numericSquadId(squad.squad.id) : null;
    const hasInvitableSquad =
        personal.squads.length > 0 && personal.squads.every((item) => item.member_count < 2);

    // Focus rendu au contenu utile quand la reprise se termine : le lien des
    // classements, ou le bloc d'erreur si elle échoue à nouveau. Pendant la
    // reprise, le focus reste dans le dialogue sur l'annonce de chargement.
    const statusRef = useRef<HTMLDivElement>(null);
    const rankingsRef = useRef<HTMLAnchorElement>(null);
    const errorRef = useRef<HTMLDivElement>(null);
    const wasRetrying = useRef(false);

    useEffect(() => {
        if (squadRetrying) {
            wasRetrying.current = true;
            statusRef.current?.focus();
            return;
        }
        if (!wasRetrying.current) return;
        wasRetrying.current = false;
        if (squadError) errorRef.current?.focus();
        else rankingsRef.current?.focus();
    }, [squadRetrying, squadError]);

    return (
        <StoryBody>
            <div>
                <p className="text-sm font-black tracking-[0.22em] text-amber-300 uppercase">
                    {FINAL_COPY.kicker}
                </p>
                <p className="text-4xl leading-none font-black tracking-tight text-white">
                    {period.year}
                </p>
                <p className="mt-2 text-6xl leading-none font-black tracking-tight text-amber-200">
                    <Counter value={totals.apero_count} reducedMotion={reducedMotion}/>
                </p>
                <p className="mt-1 text-sm font-bold text-white/80">
                    {FINAL_COPY.totalLabel(totals.apero_count)}
                </p>
                <p className="mt-1 text-sm font-medium text-white/60">{me.username}</p>
            </div>

            <div className="flex flex-wrap justify-center gap-1.5">
                <span className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-sm font-bold text-white/80">
                    <span aria-hidden="true">{personality.emoji} </span>
                    {personality.name}
                </span>
                {squad ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-sm font-bold text-white/80">
                        <SquadIcon squadKey={squad.squad.icon} size={14}/>
                        {squad.squad.name}
                    </span>
                ) : null}
                {bestFriend ? (
                    <span className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-sm font-bold text-white/80">
                        {FINAL_COPY.bestFriend(bestFriend.user.username)}
                    </span>
                ) : null}
                {place ? (
                    <span className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-sm font-bold text-white/80">
                        {FINAL_COPY.favoritePlace(place.name)}
                    </span>
                ) : null}
            </div>

            <div className="flex flex-col gap-2">
                <button
                    type="button"
                    onClick={onReplay}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-2.5 text-sm font-extrabold text-slate-950 shadow-lg shadow-orange-500/25 transition motion-safe:active:scale-[0.98] hover:from-amber-300 hover:to-orange-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                >
                    <RotateCcw className="h-4 w-4" aria-hidden="true"/>
                    {FINAL_COPY.replay}
                </button>

                {squadId !== null ? (
                    <Link
                        ref={rankingsRef}
                        to={`/recap/squad/${squadId}?year=${period.year}`}
                        replace
                        className="flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/20 bg-white/5 px-5 py-2.5 text-sm font-extrabold text-white transition motion-safe:active:scale-[0.98] hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                    >
                        <Trophy className="h-4 w-4" aria-hidden="true"/>
                        {FINAL_COPY.rankings}
                    </Link>
                ) : null}

                {squadRetrying ? (
                    <div
                        ref={statusRef}
                        role="status"
                        aria-live="polite"
                        tabIndex={-1}
                        className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-sm font-bold text-white/80 focus:outline-none"
                    >
                        <Loader2 className="h-4 w-4 text-amber-300 motion-safe:animate-spin" aria-hidden="true"/>
                        {FINAL_COPY.squadLoading}
                    </div>
                ) : squadError ? (
                    <div
                        ref={errorRef}
                        tabIndex={-1}
                        className="rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                    >
                        <p className="text-sm font-medium text-white/70">{FINAL_COPY.squadError}</p>
                        <button
                            type="button"
                            onClick={onRetrySquad}
                            className="mt-1.5 flex min-h-11 w-full items-center justify-center rounded-full border border-white/20 bg-white/5 px-4 py-2 text-sm font-extrabold text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                        >
                            {FINAL_COPY.retry}
                        </button>
                    </div>
                ) : null}

                {!squadError && !squadRetrying && hasInvitableSquad ? (
                    <p className="text-sm font-medium text-white/60">{FINAL_COPY.noSquad}</p>
                ) : null}
            </div>

            <div>
                {partial ? (
                    <p className="text-sm font-medium text-white/50">{partial}</p>
                ) : null}
                <p className="text-sm font-semibold text-amber-200/90">{FINAL_COPY.taunt}</p>
            </div>
        </StoryBody>
    );
}
