import {Beer, Flame, Ghost, Martini, Pizza, Rocket} from 'lucide-react';

const SQUAD_ICON_COMPONENTS = {
    beer: Beer,
    cocktail: Martini,
    pizza: Pizza,
    rocket: Rocket,
    ghost: Ghost,
    fire: Flame,
} as const;

type SquadIconKey = keyof typeof SQUAD_ICON_COMPONENTS;

interface SquadIconProps {
    /** Clé envoyée par l'API (`beer`, `pizza`…), jamais affichée telle quelle. */
    squadKey: string;
    size?: number;
    className?: string;
}

/** Icône de squad à partir de sa clé, avec repli bière si la clé est inconnue. */
export default function SquadIcon({squadKey, size = 22, className}: SquadIconProps) {
    const Icon = SQUAD_ICON_COMPONENTS[squadKey as SquadIconKey] ?? Beer;
    return <Icon size={size} className={className} aria-hidden="true"/>;
}
