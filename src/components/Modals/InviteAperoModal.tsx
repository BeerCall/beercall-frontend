import {useCallback, useEffect, useRef, useState, type UIEvent} from 'react';
import {createPortal} from 'react-dom';
import {motion, AnimatePresence} from 'framer-motion';
import {isAxiosError} from 'axios';
import {Search, UserPlus, X} from 'lucide-react';
import {useCreateInvitation, useInvitationCandidates} from '../../hooks/useAperoInvitations';
import type {InvitationCandidate} from '../../types/aperoInvitations';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    squadId: string;
    beerCallId: string;
    fallbackFocusSelector?: string;
}

function reasonLabel(candidate: InvitationCandidate): string {
    switch (candidate.reason) {
        case 'self':
            return 'Toi';
        case 'already_joined':
            return 'Déjà présent';
        case 'already_invited_this_window':
            return candidate.next_invitable_at
                ? `Déjà invité · prochain créneau à ${new Date(candidate.next_invitable_at).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'})}`
                : 'Déjà invité sur ce créneau';
        default:
            return 'Inviter';
    }
}

function invitationError(error: unknown): string {
    if (!isAxiosError(error)) return 'Invitation impossible pour le moment.';
    const status = error.response?.status;
    if (status === 403) return "Tu n'es pas participant à cet apéro.";
    if (status === 409) return "L'apéro n'est plus actif ou la personne participe déjà.";
    if (status === 404) return 'Compte ou apéro introuvable.';
    if (status === 400) return "Tu ne peux pas t'inviter toi-même.";
    if (status === 422) return 'Adresse ou recherche invalide.';
    return 'Réseau indisponible. Réessaie quand la connexion revient.';
}

function candidatesError(error: unknown): string {
    if (!isAxiosError(error)) return 'Recherche indisponible pour le moment.';
    const status = error.response?.status;
    if (status === 403) return "Tu n'es plus participant à cet apéro.";
    if (status === 409) return "Cet apéro n'est plus actif.";
    return 'Recherche indisponible. Vérifie la connexion.';
}

export default function InviteAperoModal({isOpen, onClose, squadId, beerCallId, fallbackFocusSelector}: Props) {
    const [rawQuery, setRawQuery] = useState('');
    const [query, setQuery] = useState('');
    const [feedback, setFeedback] = useState<string | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const openerRef = useRef<HTMLElement | null>(null);
    const panelRef = useRef<HTMLDivElement | null>(null);

    const candidates = useInvitationCandidates({squadId, beerCallId}, query, isOpen);
    const invitation = useCreateInvitation({squadId, beerCallId});

    // Le parent peut recréer onClose à chaque rendu : garder le callback stable
    // évite de réinstaller le piège de focus pendant la saisie/pagination.
    const onCloseRef = useRef(onClose);
    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);
    const close = useCallback(() => {
        setRawQuery('');
        setQuery('');
        setFeedback(null);
        onCloseRef.current();
    }, []);

    useEffect(() => {
        if (!isOpen) return;
        // La liste paginee peut desactiver/remplacer l'element focalise pendant
        // un fetch : sans cela le focus tombe sur BODY. On le ramene dans la modale.
        const onFocusOut = (event: FocusEvent) => {
            const panel = panelRef.current;
            if (!panel) return;
            const next = event.relatedTarget as Node | null;
            if (next && panel.contains(next)) return;
            window.setTimeout(() => {
                const currentPanel = panelRef.current;
                if (!currentPanel) return;
                if (!currentPanel.contains(document.activeElement)) {
                    inputRef.current?.focus();
                }
            }, 0);
        };
        document.addEventListener('focusout', onFocusOut);
        return () => document.removeEventListener('focusout', onFocusOut);
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return;
        // Capture unique à l'ouverture : un re-rendu du parent (onClose recréé)
        // ne doit ni recapturer l'input interne ni voler le focus.
        openerRef.current = document.activeElement as HTMLElement | null;
        const timer = window.setTimeout(() => inputRef.current?.focus(), 50);
        return () => {
            window.clearTimeout(timer);
            const opener = openerRef.current;
            openerRef.current = null;
            if (opener?.isConnected) {
                opener.focus();
            } else if (fallbackFocusSelector) {
                document.querySelector<HTMLElement>(fallbackFocusSelector)?.focus();
            }
        };
    }, [isOpen, fallbackFocusSelector]);

    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                close();
                return;
            }
            if (event.key !== 'Tab') return;
            const panel = panelRef.current;
            if (!panel) return;
            const focusables = Array.from(panel.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            )).filter((element) => element.getClientRects().length > 0);
            if (focusables.length === 0) {
                event.preventDefault();
                panel.focus();
                return;
            }
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            const active = document.activeElement as HTMLElement | null;
            const activeIndex = active ? focusables.indexOf(active) : -1;
            if (activeIndex === -1) {
                // Élément retiré ou désactivé pendant un fetch : rester dans la modale.
                event.preventDefault();
                (event.shiftKey ? last : first).focus();
                return;
            }
            if (event.shiftKey && activeIndex === 0) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && activeIndex === focusables.length - 1) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [isOpen, close]);

    useEffect(() => {
        if (!isOpen) return;
        const timer = window.setTimeout(() => {
            setQuery(rawQuery.trim());
            setFeedback(null);
        }, 300);
        return () => window.clearTimeout(timer);
    }, [rawQuery, isOpen]);

    const invite = async (candidate: InvitationCandidate) => {
        if (blocked) return;
        // Revalidation bloquante : sans éligibilité fraîche, aucun envoi.
        let refreshed;
        try {
            refreshed = await candidates.refetch({throwOnError: true});
        } catch {
            setFeedback('Recherche indisponible. Réessaie quand la connexion revient.');
            return;
        }
        if (refreshed.status !== 'success' || !refreshed.data) {
            setFeedback('Recherche indisponible. Réessaie quand la connexion revient.');
            return;
        }
        const freshPage = refreshed.data.pages[refreshed.data.pages.length - 1];
        if (!freshPage) {
            setFeedback('Recherche indisponible. Réessaie quand la connexion revient.');
            return;
        }
        const serverNow = Date.parse(freshPage.server_now);
        if (serverNow >= Date.parse(freshPage.apero_expires_at)) {
            setFeedback('Cet apéro est terminé.');
            return;
        }
        if (freshPage.window_index === 0 && serverNow >= Date.parse(freshPage.window_ends_at)) {
            setFeedback('Ce créneau est terminé. La liste a été actualisée.');
            return;
        }
        if (candidates.windowIndex !== null && freshPage.window_index !== candidates.windowIndex) {
            setFeedback('Le créneau a changé. La liste a été actualisée.');
            return;
        }
        const fresh = refreshed.data.pages
            .flatMap((page) => page.items)
            .find((item) => item.user_id === candidate.user_id);
        if (!fresh) {
            setFeedback('Ce compte n’est plus disponible.');
            return;
        }
        if (!fresh.can_invite) {
            setFeedback(reasonLabel(fresh));
            return;
        }
        invitation.mutate(
            {recipient_id: candidate.user_id},
            {
                onSuccess: (result) => {
                    const parts = [result.status === 'already_requested'
                        ? 'Déjà invité sur ce créneau'
                        : 'Invitation enregistrée'];
                    if (result.window_index === 1) {
                        parts.push('Limite atteinte pour cet apéro.');
                    } else if (result.created && candidates.windowIndex === 0 && candidates.windowEndsAt) {
                        parts.push(`Prochaine invitation possible après ${new Date(candidates.windowEndsAt)
                            .toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'})}.`);
                    }
                    setFeedback(parts.join(' '));
                },
                onError: (error) => setFeedback(invitationError(error)),
            },
        );
    };

    const loadNextPage = () => {
        if (candidates.isFetching || !candidates.hasNextPage) return;
        void candidates.fetchNextPage({cancelRefetch: false});
    };

    const onListScroll = (event: UIEvent<HTMLDivElement>) => {
        const element = event.currentTarget;
        if (element.scrollTop + element.clientHeight >= element.scrollHeight - 32) {
            loadNextPage();
        }
    };

    const blocked = candidates.isFetching || candidates.isPaused || candidates.expired || candidates.windowEnded;

    if (typeof document === 'undefined') return null;

    return createPortal(
        <AnimatePresence>
            {isOpen && (
                <div
                    className="fixed inset-x-0 top-0 z-[140] flex items-end sm:items-center justify-center"
                    style={{
                        // R10 — le voile et le fond de la feuille couvrent la
                        // bande sous l'indicateur d'accueil que 100dvh
                        // n'atteint pas en PWA iOS.
                        height: 'calc(100dvh + var(--app-screen-extra))',
                    }}
                >
                    <motion.div
                        initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}
                        className="absolute inset-0 bg-black/80 backdrop-blur-md"
                        onClick={close}
                    />
                    <motion.div
                        ref={panelRef}
                        tabIndex={-1}
                        initial={{y: '100%'}} animate={{y: 0}} exit={{y: '100%'}}
                        transition={{type: 'spring', damping: 26, stiffness: 220}}
                        role="dialog" aria-modal="true" aria-labelledby="invite-apero-title"
                        className="relative z-[141] w-full sm:max-w-md bg-white rounded-t-[2.5rem] sm:rounded-[2.5rem] px-6 pt-6 shadow-2xl max-h-[85vh] flex flex-col"
                        style={{paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))'}}
                    >
                        <div className="flex items-center justify-between mb-4">
                            <h2 id="invite-apero-title" className="text-xl font-black text-gray-900 uppercase italic tracking-tight flex items-center gap-2">
                                <UserPlus size={18}/> Inviter à cet apéro
                            </h2>
                            <button type="button" onClick={close} aria-label="Fermer"
                                    className="p-2 bg-gray-100 rounded-full text-gray-500 hover:bg-gray-200">
                                <X size={18}/>
                            </button>
                        </div>
                        <p className="text-[11px] font-bold text-gray-500 mb-4 leading-snug">
                            L'invitation envoie une notification. Elle ne donne pas accès à la squad.
                        </p>
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1" htmlFor="invite-search">
                            Rechercher un pseudo
                        </label>
                        <div className="relative mb-3">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
                            <input
                                id="invite-search"
                                ref={inputRef}
                                value={rawQuery}
                                onChange={(event) => setRawQuery(event.target.value)}
                                placeholder="Rechercher un pseudo"
                                autoComplete="off"
                                className="w-full pl-9 pr-3 py-3 rounded-2xl bg-gray-50 border-2 border-transparent focus:border-amber-400 focus:outline-none font-bold text-base"
                            />
                        </div>
                        {feedback && (
                            <p role="status" className="text-[11px] font-bold text-amber-700 bg-amber-50 rounded-xl px-3 py-2 mb-3">
                                {feedback}
                            </p>
                        )}
                        <div className="flex-1 overflow-y-auto min-h-[120px]" onScroll={onListScroll}>
                            {candidates.expired && (
                                <p role="status" className="text-xs font-bold text-gray-600 text-center py-6">
                                    Cet apéro est terminé.
                                </p>
                            )}
                            {!candidates.expired && candidates.windowEnded && (
                                <p role="status" className="text-xs font-bold text-amber-700 text-center py-6">
                                    Mise à jour du créneau…
                                </p>
                            )}
                            {!candidates.expired && candidates.isPending && (
                                <p className="text-xs text-gray-400 font-bold text-center py-6">Recherche…</p>
                            )}
                            {!candidates.expired && candidates.isPaused && (
                                <p role="alert" className="text-xs font-bold text-amber-700 text-center py-6">
                                    Réseau indisponible. La recherche reprendra à la reconnexion.
                                </p>
                            )}
                            {!candidates.expired && !candidates.isPaused && candidates.isError
                                && candidates.items.length === 0 && (
                                <div className="text-center py-6">
                                    <p role="alert" className="text-xs text-red-600 font-bold mb-2">
                                        {candidatesError(candidates.error)}
                                    </p>
                                    <button type="button" onClick={() => void candidates.refetch()}
                                            className="text-xs font-black uppercase tracking-wider px-3 py-2 rounded-xl bg-gray-100 text-gray-700">
                                        Réessayer
                                    </button>
                                </div>
                            )}
                            {!candidates.expired && !candidates.isPaused && !candidates.isError
                                && !candidates.isPending && candidates.items.length === 0 && (
                                <p className="text-xs text-gray-400 font-bold text-center py-6">Aucun compte trouvé.</p>
                            )}
                            {!candidates.expired && !candidates.isPaused && candidates.items.map((candidate) => (
                                <div key={candidate.user_id}
                                     className="flex items-center justify-between gap-3 py-2 border-b border-gray-100 last:border-0">
                                    <span className="font-bold text-sm text-gray-800 truncate">{candidate.username}</span>
                                    <button
                                        type="button"
                                        disabled={!candidate.can_invite || invitation.isPending || blocked}
                                        onClick={() => void invite(candidate)}
                                        className="shrink-0 text-[10px] font-black uppercase tracking-wider px-3 py-2 rounded-xl bg-amber-500 text-white disabled:bg-gray-200 disabled:text-gray-500 active:scale-95 transition-all"
                                    >
                                        {invitation.isPending && invitation.variables?.recipient_id === candidate.user_id
                                            ? 'Envoi…'
                                            : reasonLabel(candidate)}
                                    </button>
                                </div>
                            ))}
                            {!candidates.expired && candidates.isFetchingNextPage && (
                                <p className="text-xs text-gray-400 font-bold text-center py-3">Chargement…</p>
                            )}
                            {!candidates.expired && !candidates.isPaused && candidates.isError
                                && candidates.items.length > 0 && !candidates.isFetchingNextPage && (
                                <div className="text-center py-3">
                                    <p role="alert" className="text-xs text-red-600 font-bold mb-2">
                                        La suite n'a pas pu être chargée.
                                    </p>
                                    <button type="button" onClick={loadNextPage}
                                            disabled={candidates.isFetching}
                                            className="text-xs font-black uppercase tracking-wider px-3 py-2 rounded-xl bg-gray-100 text-gray-700 disabled:opacity-60">
                                        Réessayer
                                    </button>
                                </div>
                            )}
                            {!candidates.expired && candidates.hasNextPage && !candidates.isFetchingNextPage && (
                                <div className="text-center py-3">
                                    <button type="button" onClick={loadNextPage}
                                            disabled={candidates.isFetching}
                                            className="text-xs font-black uppercase tracking-wider px-3 py-2 rounded-xl bg-gray-100 text-gray-700 disabled:opacity-60">
                                        Charger plus
                                    </button>
                                </div>
                            )}
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>,
        document.body,
    );
}
