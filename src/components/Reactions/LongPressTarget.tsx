import {useEffect, useRef} from 'react';
import type {ReactNode, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent} from 'react';

const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE_PX = 10;

interface LongPressTargetProps {
    children: ReactNode;
    onLongPress: () => void;
    disabled?: boolean;
    className?: string;
}

/**
 * Appui long mobile/desktop sur un contenu, sans intercepter le scroll ni le clic normal.
 * - annulé dès que le doigt bouge de plus de 10 px, au scroll ou sur pointercancel ;
 * - un appui court laisse le comportement existant intact (sélection, clic, etc.) ;
 * - l'alternative clavier est fournie séparément par un bouton visible.
 */
export function LongPressTarget({children, onLongPress, disabled = false, className}: LongPressTargetProps) {
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const origin = useRef<{x: number; y: number} | null>(null);
    const fired = useRef(false);

    const clearTimer = () => {
        if (timer.current !== null) {
            clearTimeout(timer.current);
            timer.current = null;
        }
    };

    const cancel = () => {
        clearTimer();
        origin.current = null;
    };

    useEffect(() => {
        // Les événements scroll ne remontent pas : on les capte au niveau fenêtre.
        const cancelOnScroll = () => {
            if (timer.current !== null) {
                clearTimeout(timer.current);
                timer.current = null;
            }
            origin.current = null;
        };
        window.addEventListener('scroll', cancelOnScroll, true);
        return () => {
            window.removeEventListener('scroll', cancelOnScroll, true);
            if (timer.current !== null) clearTimeout(timer.current);
        };
    }, []);

    const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (disabled || event.pointerType === 'mouse') return;
        cancel();
        origin.current = {x: event.clientX, y: event.clientY};
        fired.current = false;
        try {
            event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
            // Certains navigateurs refusent la capture : le geste reste borné par pointerup/cancel.
        }
        timer.current = setTimeout(() => {
            timer.current = null;
            fired.current = true;
            origin.current = null;
            onLongPress();
        }, LONG_PRESS_MS);
    };

    const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (!origin.current) return;
        const dx = event.clientX - origin.current.x;
        const dy = event.clientY - origin.current.y;
        if (Math.hypot(dx, dy) > MOVE_TOLERANCE_PX) cancel();
    };

    const handlePointerEnd = () => {
        clearTimer();
        origin.current = null;
    };

    return (
        <div
            className={className}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onLostPointerCapture={handlePointerEnd}
            onContextMenu={(event: ReactMouseEvent<HTMLDivElement>) => {
                // Un appui long déjà transformé en sélecteur ne doit pas ouvrir le menu natif.
                if (fired.current) event.preventDefault();
            }}
            onClickCapture={(event) => {
                if (!fired.current) return;
                fired.current = false;
                event.preventDefault();
                event.stopPropagation();
            }}
        >
            {children}
        </div>
    );
}
