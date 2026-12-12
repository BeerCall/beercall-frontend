/**
 * Registre des stories du Récap annuel.
 *
 * Une carte par story du contrat §14.9, dans l'ordre, avec ses conditions
 * d'affichage. Le registre ne trie aucune donnée : l'API fournit listes et
 * rangs (contrat §14.5, « le front ne retrie pas »).
 */

import type {PersonalRecap, SquadRecap} from '../../../types/recap';
import {getRecapPersonality} from '../../../lib/recapPersonality';
import type {StoryDefinition} from '../StoryViewer';
import SquadIcon from '../../UI/SquadIcon';
import IntroStory from './IntroStory';
import KeyNumbersStory from './KeyNumbersStory';
import FirstLastStory from './FirstLastStory';
import BestFriendsStory from './BestFriendsStory';
import RushWeekStory from './RushWeekStory';
import FavoritePlaceStory from './FavoritePlaceStory';
import HabitsStory from './HabitsStory';
import StreakStory from './StreakStory';
import HibernationStory from './HibernationStory';
import PersonalityStory from './PersonalityStory';
import SquadPlayersStory from './SquadPlayersStory';
import SquadPiscineStory from './SquadPiscineStory';
import SquadSpendersStory from './SquadSpendersStory';
import SquadHibernationStory from './SquadHibernationStory';
import FinalStory from './FinalStory';

/** Données fournies par la page `/recap` au registre. */
export interface RecapStoryData {
    personal: PersonalRecap;
    /** Récap de la squad affichée, ou null (chargement/échec/aucune squad). */
    squad: SquadRecap | null;
    /** La squad n'a pas pu être chargée : « Réessayer » sur la carte finale. */
    squadError: boolean;
    /** Une reprise des classements est en vol après un échec. */
    squadRetrying: boolean;
    year: number;
    /** Relance les stories depuis la première (remontage du viewer). */
    onReplay: () => void;
    onRetrySquad: () => void;
}

/** Titre de story squad avec l'icône de la squad, jamais sa clé brute. */
function squadTitle(icon: string, label: string, name: string) {
    return (
        <>
            <SquadIcon squadKey={icon} size={14} className="mr-1 inline-block align-[-2px]"/>
            {label} · {name}
        </>
    );
}

/** Stories 11 à 14, partagées entre le récap perso et la route squad. */
function squadStories(squad: SquadRecap): StoryDefinition[] {
    const stories: StoryDefinition[] = [];
    const hasAperos = squad.apero_count >= 1;
    const hasSpending = squad.spenders.some((entry) => entry.capsules > 0);

    if (squad.member_count >= 2 && hasAperos) {
        stories.push({
            id: 'squad_players',
            title: squadTitle(squad.squad.icon, 'Joueurs', squad.squad.name),
            accent: squad.squad.color,
            durationMs: 7000,
            render: () => <SquadPlayersStory squad={squad}/>,
        });
        stories.push({
            id: 'squad_piscine',
            title: squadTitle(squad.squad.icon, 'La piscine', squad.squad.name),
            accent: '#06B6D4',
            durationMs: 7000,
            render: () => <SquadPiscineStory squad={squad}/>,
        });
    }

    if (squad.member_count >= 2 && (hasAperos || hasSpending)) {
        stories.push({
            id: 'squad_spenders',
            title: squadTitle(squad.squad.icon, 'La boutique', squad.squad.name),
            accent: '#F59E0B',
            durationMs: 7000,
            render: () => <SquadSpendersStory squad={squad}/>,
        });
    }

    if (squad.member_count >= 2 && hasAperos) {
        stories.push({
            id: 'squad_hibernation',
            title: squadTitle(squad.squad.icon, 'L’hibernation', squad.squad.name),
            accent: '#7C3AED',
            durationMs: 8000,
            render: () => <SquadHibernationStory squad={squad} timeZone={squad.period.timezone}/>,
        });
    }

    return stories;
}

/** Registre complet des stories perso (1 à 15), conditions appliquées. */
export function buildRecapStories(data: RecapStoryData): StoryDefinition[] {
    const {personal, squad, squadError, squadRetrying, year, onReplay, onRetrySquad} = data;
    const {period, totals} = personal;

    // Année vide : la page affiche l'écran dédié, aucune story.
    if (totals.apero_count < 1) return [];

    const personality = getRecapPersonality(totals, personal.reaction);
    const stories: StoryDefinition[] = [
        {
            id: 'intro',
            title: `Ton année BeerCall ${year}`,
            accent: '#D97706',
            render: () => <IntroStory personal={personal}/>,
        },
        {
            id: 'key_numbers',
            title: 'Tes chiffres clés',
            accent: '#F59E0B',
            durationMs: 7000,
            render: ({reducedMotion}) => (
                <KeyNumbersStory totals={totals} reducedMotion={reducedMotion}/>
            ),
        },
    ];

    if (personal.first_apero) {
        stories.push({
            id: 'first_last',
            title: totals.apero_count > 1 ? 'Premier et dernier apéro' : 'Ton premier apéro',
            accent: '#EA580C',
            render: () => <FirstLastStory personal={personal}/>,
        });
    }

    if (personal.best_friends.length > 0) {
        stories.push({
            id: 'best_friends',
            title: 'Tes meilleurs potes',
            accent: '#EAB308',
            durationMs: 7000,
            render: () => <BestFriendsStory friends={personal.best_friends}/>,
        });
    }

    const rushWeek = personal.rush_week;
    if (rushWeek && rushWeek.apero_count >= 2) {
        stories.push({
            id: 'rush_week',
            title: 'Ta semaine rush',
            accent: '#F97316',
            render: ({reducedMotion}) => (
                <RushWeekStory
                    rushWeek={rushWeek}
                    peakDay={personal.peak_day}
                    reducedMotion={reducedMotion}
                />
            ),
        });
    }

    const place = personal.favorite_place;
    const showPlace = place !== null && place.visit_count >= 2;
    if (showPlace || personal.bardex.capture_count >= 1) {
        stories.push({
            id: 'favorite_place',
            title: 'Ton QG et ton Bardex',
            accent: '#B45309',
            render: () => (
                <FavoritePlaceStory
                    place={place}
                    bardex={personal.bardex}
                    barCount={totals.bar_count}
                    timeZone={period.timezone}
                    year={year}
                />
            ),
        });
    }

    const habitsVisible =
        totals.apero_count >= 2 &&
        (personal.favorite_weekday !== null ||
            personal.favorite_hour !== null ||
            personal.reaction !== null);
    if (habitsVisible) {
        stories.push({
            id: 'habits',
            title: 'Tes habitudes',
            accent: '#FBBF24',
            render: () => (
                <HabitsStory
                    weekday={personal.favorite_weekday}
                    hour={personal.favorite_hour}
                    reaction={personal.reaction}
                />
            ),
        });
    }

    const longestStreak = personal.longest_streak;
    if (longestStreak && longestStreak.count >= 2) {
        stories.push({
            id: 'streak',
            title: 'Ta série',
            accent: '#D97706',
            render: ({reducedMotion}) => (
                <StreakStory
                    streak={longestStreak}
                    timeZone={period.timezone}
                    reducedMotion={reducedMotion}
                />
            ),
        });
    }

    const hibernation = personal.hibernation;
    if (hibernation && hibernation.days >= 1) {
        stories.push({
            id: 'hibernation',
            title: 'Ta grande hibernation',
            accent: '#4C1D95',
            render: ({reducedMotion}) => (
                <HibernationStory
                    hibernation={hibernation}
                    unansweredStreak={personal.unanswered_streak}
                    timeZone={period.timezone}
                    reducedMotion={reducedMotion}
                />
            ),
        });
    }

    stories.push({
        id: 'personality',
        title: 'Ta personnalité apéro',
        accent: '#F59E0B',
        render: () => <PersonalityStory personality={personality} totals={totals}/>,
    });

    if (squad) {
        stories.push(...squadStories(squad));
    }

    stories.push({
        id: 'final',
        title: 'À l’année prochaine',
        accent: '#D97706',
        interactive: true,
        durationMs: 12000,
        render: ({reducedMotion}) => (
            <FinalStory
                personal={personal}
                squad={squad}
                squadError={squadError}
                squadRetrying={squadRetrying}
                personality={personality}
                onReplay={onReplay}
                onRetrySquad={onRetrySquad}
                reducedMotion={reducedMotion}
            />
        ),
    });

    return stories;
}

/**
 * Route `/recap/squad/:squadId` : uniquement les stories 11 à 14.
 * Chaque story applique ses propres conditions (§14.9) : une squad sans apéro
 * mais avec des achats garde « La boutique ». Une squad à un membre ou sans
 * aucune story affichable est traitée par la page (écran dédié).
 */
export function buildSquadRecapStories(squad: SquadRecap): StoryDefinition[] {
    if (squad.member_count < 2) return [];
    return squadStories(squad);
}
