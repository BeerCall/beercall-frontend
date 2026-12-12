/**
 * Story 14 — hibernation de la squad. « Personne » sans entrée classée ;
 * les membres avec moins de deux apéros finissent en « jamais réveillé ».
 */

import type {RecapHibernationRank, SquadRecap} from '../../../types/recap';
import {SQUAD_COPY, formatDayMonth} from '../../../lib/recapCopy';
import {Podium, RankRow, StoryBody, Taunt, type PodiumEntry} from './StoryKit';
import {rankLabel, splitTopThree} from './squadRanking';

interface SquadHibernationStoryProps {
    squad: SquadRecap;
    timeZone: string;
}

type RankedHibernation = RecapHibernationRank & {rank: number; days: number};

export default function SquadHibernationStory({squad, timeZone}: SquadHibernationStoryProps) {
    const isMe = (entry: {user: {id: string}}) => entry.user.id === squad.me_id;
    const ranked = squad.hibernation.filter(
        (entry): entry is RankedHibernation =>
            entry.state === 'ranked' && entry.rank !== null && entry.days !== null,
    );
    const dormeurs = squad.hibernation.filter((entry) => entry.state !== 'ranked');

    if (ranked.length === 0) {
        return (
            <StoryBody>
                <div className="text-5xl" aria-hidden="true">😴</div>
                <p className="text-sm font-black tracking-[0.22em] text-amber-300 uppercase">
                    {SQUAD_COPY.hibernationTitle}
                </p>
                <p className="text-2xl font-black tracking-tight text-white">
                    {SQUAD_COPY.emptyTitle}
                </p>
                <Taunt>{SQUAD_COPY.hibernationEmpty}</Taunt>
                {dormeurs.length > 0 ? (
                    <div className="flex flex-col gap-1.5 text-left">
                        <p className="text-sm font-black tracking-[0.18em] text-white/50 uppercase">
                            {SQUAD_COPY.dormeursTitle}
                        </p>
                        {dormeurs.slice(0, 3).map((entry) => (
                            <RankRow
                                key={entry.user.id}
                                row={{
                                    key: entry.user.id,
                                    username: entry.user.username,
                                    sprites: entry.user.avatar_sprites,
                                    caption:
                                        entry.state === 'single_apero'
                                            ? SQUAD_COPY.dormeurSingle
                                            : SQUAD_COPY.dormeurNever,
                                    value: SQUAD_COPY.dormeur,
                                    isMe: entry.user.id === squad.me_id,
                                    muted: entry.user.id !== squad.me_id,
                                }}
                            />
                        ))}
                        {dormeurs.length > 3 ? (
                            <p className="text-sm font-medium text-white/50">
                                {SQUAD_COPY.moreDormeurs(dormeurs.length - 3)}
                            </p>
                        ) : null}
                    </div>
                ) : null}
            </StoryBody>
        );
    }

    const {top, me} = splitTopThree(ranked, isMe);

    const entries: PodiumEntry[] = top.map((entry) => ({
        key: entry.user.id,
        rankLabel: rankLabel(ranked, entry),
        username: entry.user.username,
        sprites: entry.user.avatar_sprites,
        value: SQUAD_COPY.hibernationDays(entry.days),
        caption:
            entry.from_at && entry.to_at
                ? SQUAD_COPY.hibernationRange(
                      formatDayMonth(entry.from_at, timeZone),
                      formatDayMonth(entry.to_at, timeZone),
                  )
                : undefined,
        isMe: entry.user.id === squad.me_id,
    }));

    // Deux dormeurs suffisent sous un podium dans la zone visible iPhone SE ;
    // la ligne du lecteur est ajoutée si elle n'y figure pas déjà.
    const visibleDormeurs = dormeurs.slice(0, 2);
    const myDormeur = dormeurs.find((entry) => entry.user.id === squad.me_id);
    if (myDormeur && !visibleDormeurs.includes(myDormeur)) {
        visibleDormeurs.push(myDormeur);
    }

    return (
        <StoryBody>
            <div>
                <p className="text-5xl" aria-hidden="true">😴</p>
                <p className="mt-1 text-xl font-black tracking-tight text-white">
                    {SQUAD_COPY.hibernationTitle}
                </p>
                <p className="mt-0.5 text-sm font-medium text-white/60">
                    {SQUAD_COPY.hibernationSubtitle}
                </p>
            </div>

            <Podium entries={entries}/>

            {me ? (
                <RankRow
                    row={{
                        key: me.user.id,
                        rankLabel: rankLabel(ranked, me),
                        username: me.user.username,
                        sprites: me.user.avatar_sprites,
                        value: SQUAD_COPY.hibernationDays(me.days),
                        caption:
                            me.from_at && me.to_at
                                ? SQUAD_COPY.hibernationRange(
                                      formatDayMonth(me.from_at, timeZone),
                                      formatDayMonth(me.to_at, timeZone),
                                  )
                                : undefined,
                        isMe: true,
                    }}
                />
            ) : null}

            {visibleDormeurs.length > 0 ? (
                <div className="flex flex-col gap-1 text-left">
                    <p className="text-sm font-black tracking-[0.18em] text-white/50 uppercase">
                        {SQUAD_COPY.dormeursTitle}
                    </p>
                    {visibleDormeurs.map((entry) => {
                        const isMe = entry.user.id === squad.me_id;
                        return (
                            <p
                                key={entry.user.id}
                                title={
                                    entry.state === 'single_apero'
                                        ? SQUAD_COPY.dormeurSingle
                                        : SQUAD_COPY.dormeurNever
                                }
                                className={`truncate text-sm ${
                                    isMe ? 'font-black text-amber-200' : 'font-medium text-white/60'
                                }`}
                            >
                                <span className="font-bold text-white">{entry.user.username}</span>
                                {' · '}
                                {SQUAD_COPY.dormeur}
                            </p>
                        );
                    })}
                    {dormeurs.length > visibleDormeurs.length ? (
                        <p className="text-sm font-medium text-white/50">
                            {SQUAD_COPY.moreDormeurs(dormeurs.length - visibleDormeurs.length)}
                        </p>
                    ) : null}
                </div>
            ) : null}

            <Taunt>{SQUAD_COPY.hibernationTaunt}</Taunt>
        </StoryBody>
    );
}
