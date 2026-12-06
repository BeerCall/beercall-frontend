import {useEffect, useId} from 'react';

/**
 * Bug WebKit 313800 (iOS 26/27, PWA standalone + `black-translucent`) : la zone
 * d'affichage s'arrête une hauteur de barre d'état au-dessus du bas de l'écran.
 * Aucun élément, même `fixed`, ne peut y être peint : seul le fond de
 * `<html>`/`<body>` y est visible. Ce module maintient une pile de couleurs
 * pour que ce fond suive la surface réellement affichée en bas de l'écran.
 *
 * La pile restaure la couleur précédente au démontage (fermeture d'une modale,
 * fin d'un overlay), et une couleur déclarée deux fois garde son ordre
 * d'ouverture.
 */
interface ScreenBottomColorEntry {
    id: string;
    color: string;
}

let stack: ScreenBottomColorEntry[] = [];

function paint(): void {
    if (typeof document === 'undefined') return;
    // Vide = on laisse le CSS de `html, body` (#f8fafc) reprendre la main.
    const color = stack.length > 0 ? stack[stack.length - 1].color : '';
    document.documentElement.style.backgroundColor = color;
    document.body.style.backgroundColor = color;
    // Même couleur pour la bande unie sous la barre d'état (cf. index.css).
    if (color) document.documentElement.style.setProperty('--screen-edge-color', color);
    else document.documentElement.style.removeProperty('--screen-edge-color');
}

export function pushScreenBottomColor(id: string, color: string): void {
    stack = stack.filter((entry) => entry.id !== id);
    stack.push({id, color});
    paint();
}

export function popScreenBottomColor(id: string): void {
    const next = stack.filter((entry) => entry.id !== id);
    if (next.length === stack.length) return;
    stack = next;
    paint();
}

/**
 * Déclare la couleur de fond de la bande basse pendant que `active` est vrai.
 * Plusieurs surfaces peuvent se superposer : la dernière montée gagne.
 */
export function useScreenBottomColor(color: string, active = true): void {
    const id = useId();
    useEffect(() => {
        if (!active) return;
        pushScreenBottomColor(id, color);
        return () => popScreenBottomColor(id);
    }, [id, color, active]);
}
