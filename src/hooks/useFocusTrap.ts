import {useEffect, useRef, type RefObject} from 'react';

const FOCUSABLE =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface UseFocusTrapOptions {
    /** Désactive le piège (ex. modale fermée) sans démonter le composant. */
    active?: boolean;
    /** Appelé sur Échap ; sans handler, la touche reste sans effet. */
    onEscape?: () => void;
    /** Élément à focaliser à l'ouverture. */
    initialFocusRef?: RefObject<HTMLElement | null>;
    /** Délai avant de focaliser `initialFocusRef` (laisser le portail se monter). */
    initialFocusDelay?: number;
}

/**
 * Piège à focus partagé par les dialogues (zoom d'illustration, cinématique
 * d'ouverture) : capture et restaure l'élément déclencheur, focalise un élément
 * initial, ferme sur Échap et boucle la tabulation dans le conteneur.
 *
 * Les deux effets sont séparés à dessein : un `onEscape` recréé par le parent ne
 * doit pas relancer la restauration de focus (le bug « le focus saute »).
 */
export function useFocusTrap(
    containerRef: RefObject<HTMLElement | null>,
    {
        active = true,
        onEscape,
        initialFocusRef,
        initialFocusDelay = 0,
    }: UseFocusTrapOptions = {},
): void {
    const openerRef = useRef<HTMLElement | null>(null);

    // Ouverture : mémorise l'élément déclencheur, focalise, restaure à la fermeture.
    useEffect(() => {
        if (!active) return undefined;
        openerRef.current = document.activeElement as HTMLElement | null;
        const timer = initialFocusRef
            ? window.setTimeout(() => initialFocusRef.current?.focus(), initialFocusDelay)
            : undefined;
        return () => {
            if (timer !== undefined) window.clearTimeout(timer);
            const opener = openerRef.current;
            openerRef.current = null;
            if (opener?.isConnected) opener.focus();
        };
    }, [active, initialFocusDelay, initialFocusRef]);

    // Échap + boucle de tabulation.
    useEffect(() => {
        if (!active) return undefined;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                if (!onEscape) return;
                event.preventDefault();
                event.stopPropagation();
                onEscape();
                return;
            }
            if (event.key !== 'Tab') return;
            const panel = containerRef.current;
            if (!panel) return;
            const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE))
                .filter((element) => element.getClientRects().length > 0);
            if (focusables.length === 0) {
                event.preventDefault();
                panel.focus();
                return;
            }
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            const activeElement = document.activeElement as HTMLElement | null;
            const activeIndex = activeElement ? focusables.indexOf(activeElement) : -1;
            if (activeIndex === -1) {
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
    }, [active, containerRef, onEscape]);
}
