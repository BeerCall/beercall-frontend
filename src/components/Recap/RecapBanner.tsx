import {useState} from 'react';
import {X} from 'lucide-react';

export interface RecapBannerProps {
    /** Année ouverte : N en décembre, N−1 en janvier (plan §4.4, contrat §14.9). */
    year: number;
    /** Compte connecté : la fermeture est mémorisée par compte et par année. */
    username: string;
    /** Ouvre `/recap` depuis la scène retenue du Dashboard. */
    onOpen: () => void;
}

const STORAGE_PREFIX = 'beercall:recap-banner-dismissed';

/**
 * Clé localStorage scopée au compte : un autre compte du même navigateur ne
 * peut jamais hériter d'une fermeture, comme la session existante (tokens,
 * cache React Query, Firebase) repart à zéro au changement de compte.
 */
function bannerStorageKey(username: string, year: number): string {
    return `${STORAGE_PREFIX}:${encodeURIComponent(username)}:${year}`;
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
 * Bannière Dashboard « 🍻 Ton récap {année} est prêt ».
 *
 * Composant DOM pur (aucun état global, aucun fetch, aucune animation) : la
 * scène retenue du Dashboard n'est jamais remontée et la Navbar/Timeline ne
 * bougent pas. La fermeture est mémorisée en localStorage par compte + année ;
 * un rechargement du même compte la garde fermée, un autre compte la revoit.
 */
export default function RecapBanner({year, username, onOpen}: RecapBannerProps) {
    const key = bannerStorageKey(username, year);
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
            className="pointer-events-auto flex w-full max-w-[calc(100vw_-_32px)] items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 p-2.5 text-slate-950 shadow-xl"
        >
            <button
                type="button"
                onClick={onOpen}
                className="min-h-11 min-w-0 flex-1 rounded-xl px-2 py-1 text-left transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-950/60 active:scale-[0.99]"
            >
                <span className="block text-sm font-black uppercase italic leading-tight">
                    🍻 Ton récap {year} est prêt
                </span>
                <span className="block text-xs font-bold leading-tight opacity-75">
                    Tes stories de l'année t'attendent.
                </span>
            </button>
            <button
                type="button"
                onClick={dismiss}
                aria-label="Masquer la bannière du récap"
                title="Masquer"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-950/10 text-slate-950 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-950/60 active:scale-95"
            >
                <X size={18} aria-hidden="true"/>
            </button>
        </div>
    );
}
