/**
 * Story 14 — hibernation de la squad. « Personne » sans entrée classée ;
 * les membres avec moins de deux apéros finissent en « dormeurs ».
 *
 * Exception d'affichage assumée au contrat §14.5 : l'API fournit tous les
 * membres, la story montre **les deux premiers dormeurs plus la ligne du
 * lecteur** si elle n'y figure pas (même limite dans les deux branches, pour
 * tenir dans la zone visible d'un iPhone SE). L'état du dormeur est un texte
 * court **visible**, jamais seulement une infobulle (`title`, inutilisable au
 * toucher).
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
type DormeurEntry = RecapHibernationRank & {state: 'single_apero' | 'never_came'};

/** État court d'un dormeur, lisible sur une seule ligne (textes dans SQUAD_COPY). */
const DORMEUR_STATE: Record<DormeurEntry['state'], string> = {
    single_apero: SQUAD_COPY.dormeurStateSingle,
    never_came: SQUAD_COPY.dormeurStateNever,
};

/** Deux dormeurs au plus, plus la ligne du lecteur : limite commune aux branches. */
function pickDormeurs(entries: DormeurEntry[], meId: string): DormeurEntry[] {
    const visible = entries.slice(0, 2);
    const me = entries.find((entry) => entry.user.id === meId);
    if (me && !visible.some((entry) => entry.user.id === me.user.id)) visible.push(me);
    return visible;
}

function DormeursBlock({entries, meId}: {entries: DormeurEntry[]; meId: string}) {
    if (entries.length === 0) return null;
    const visible = pickDormeurs(entries, meId);

    return (
        <div className="flex flex-col gap-1 text-left">
            <p className="text-sm font-black tracking-[0.18em] text-white/50 uppercase">
                {SQUAD_COPY.dormeursTitle}
            </p>
            {visible.map((entry) => {
                const isMe = entry.user.id === meId;
                return (
                    <p
                        key={entry.user.id}
                        className={`truncate text-sm ${
                            isMe ? 'font-black text-amber-200' : 'font-medium text-white/60'
                        }`}
                    >
                        <span className={`font-bold ${isMe ? 'text-amber-200' : 'text-white'}`}>
                            {entry.user.username}
                            {isMe ? ' (toi)' : ''}
                        </span>
                        {' · '}
                        {DORMEUR_STATE[entry.state]}
                    </p>
                );
            })}
            {entries.length > visible.length ? (
                <p className="text-sm font-medium text-white/50">
                    {SQUAD_COPY.moreDormeurs(entries.length - visible.length)}
                </p>
            ) : null}
        </div>
    );
}

export default function SquadHibernationStory({squad, timeZone}: SquadHibernationStoryProps) {
    const isMe = (entry: {user: {id: string}}) => entry.user.id === squad.me_id;
    const ranked = squad.hibernation.filter(
        (entry): entry is RankedHibernation =>
            entry.state === 'ranked' && entry.rank !== null && entry.days !== null,
    );
    const dormeurs = squad.hibernation.filter(
        (entry): entry is DormeurEntry => entry.state !== 'ranked',
    );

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
                <DormeursBlock entries={dormeurs} meId={squad.me_id}/>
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

            <DormeursBlock entries={dormeurs} meId={squad.me_id}/>

            <Taunt>{SQUAD_COPY.hibernationTaunt}</Taunt>
        </StoryBody>
    );
}
