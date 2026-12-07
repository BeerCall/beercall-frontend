import {useState} from 'react';
import {X} from 'lucide-react';

export interface RecapBannerProps {
    /** Année ouverte : N en décembre, N−1 en janvier (plan §4.4, contrat §14.9). */
    year: number;
    /** Identifiant stable du compte : la fermeture est mémorisée par compte + année. */
    userId: number | string;
    /** Ouvre `/recap` depuis la scène retenue du Dashboard. */
    onOpen: () => void;
}

const STORAGE_PREFIX = 'beercall:recap-banner-dismissed';

/**
 * Clé localStorage scopée au compte par son identifiant stable (jamais le
 * pseudo, qui peut changer). Un autre compte du même navigateur ne peut donc
 * pas hériter d'une fermeture.
 */
function bannerStorageKey(userId: number | string, year: number): string {
    return `${STORAGE_PREFIX}:${encodeURIComponent(String(userId))}:${year}`;
}

function readDismissed(key: string): boolean {
    try {
        return window.localStorage.getItem(key) === '1';
    } catch {
        // Stockage refusé (mode privé) : la bannière reste utilisable.
        return false;
    }
}

/**
 * Entrée compacte du Récap annuel, intégrée à la rangée d'actions de la carte
 * d'identité du Dashboard.
 *
 * Composant DOM pur (aucun état global, aucun fetch, aucune animation) : la
 * scène retenue du Dashboard n'est jamais remontée et la carte ne gagne pas de
 * hauteur (une seule rangée de 44 px ; sous 420 px, seul l'emoji reste visible,
 * le nom accessible venant de `aria-label`). La fermeture est mémorisée en
 * localStorage par identifiant de compte + année.
 */
export default function RecapBanner({year, userId, onOpen}: RecapBannerProps) {
    const key = bannerStorageKey(userId, year);
    const [dismissal, setDismissal] = useState(() => ({key, dismissed: readDismissed(key)}));

    // Compte ou année changés pendant la vie de la scène retenue : relire la
    // clé sans effet ni remontage (même motif que SquadWheel/Profile).
    if (dismissal.key !== key) {
        setDismissal({key, dismissed: readDismissed(key)});
    }

    if (dismissal.key === key && dismissal.dismissed) return null;

    const dismiss = () => {
        setDismissal({key, dismissed: true});
        try {
            window.localStorage.setItem(key, '1');
        } catch {
            // Mode privé / stockage refusé : fermeture conservée pour la session.
        }
    };

    return (
        <div
            data-recap-banner
            role="region"
            aria-label="Récap annuel"
            className="pointer-events-auto hidden h-11 overflow-hidden rounded-full bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-lg min-[360px]:flex"
        >
            <button
                type="button"
                onClick={onOpen}
                aria-label={`Ton récap ${year} est prêt`}
                title={`Ton récap ${year} est prêt`}
                className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-l-full px-3 text-xs font-black uppercase italic tracking-wide transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-950/60 active:scale-95"
            >
                <span aria-hidden="true">🍻</span>
                <span className="hidden whitespace-nowrap min-[420px]:inline">Récap</span>
            </button>
            <button
                type="button"
                onClick={dismiss}
                aria-label="Masquer la bannière du récap"
                title="Masquer"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-r-full bg-slate-950/10 text-slate-950 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-950/60 active:scale-95"
            >
                <X size={16} aria-hidden="true"/>
            </button>
        </div>
    );
}
