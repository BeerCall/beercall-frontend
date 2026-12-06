import {useEffect, useId} from 'react';

/**
 * Bords d'écran des PWA iOS (`black-translucent`).
 *
 * Deux bugs WebKit encadrent l'affichage :
 * - 301994 (iOS 27.2) : la barre d'état est dépolicée et floutée. Pour que ce
 *   flou ne se voie pas, il faut qu'il porte sur une couleur unie (bord haut).
 * - 313800 (iOS 26/27) : la zone d'affichage s'arrête au-dessus du bas de
 *   l'écran ; cette bande n'est peinte que par le fond de `<html>`/`<body>`
 *   (bord bas).
 *
 * Ce module maintient une pile de surfaces : chacune peut déclarer un bord
 * haut et/ou un bord bas. Une valeur omise est héritée de la surface du
 * dessous, si bien qu'une modale peut ne redéfinir que le bas. La pile
 * restaure l'état précédent au démontage (fermeture d'une modale, fin d'un
 * overlay) et une surface déclarée deux fois garde son ordre d'ouverture.
 *
 * Les couleurs sont publiées dans deux variables CSS lues par `index.css` :
 * `--screen-edge-top` (dégradé du haut) et `--screen-edge-bottom` (fond de
 * `<html>`/`<body>`, donc la bande basse hors viewport).
 */
export interface ScreenEdgeColors {
    /** Couleur de la surface sous la barre d'état. `transparent` = pas de bande. */
    top?: string;
    /** Couleur de l'élément collé en bas de l'écran. */
    bottom?: string;
}

interface ScreenEdgeEntry extends ScreenEdgeColors {
    id: string;
}

/** Défauts d'une page claire : haut = fond des pages, bas = blanc d'avant. */
const DEFAULT_TOP = '#f8fafc';
const DEFAULT_BOTTOM = '#ffffff';

let stack: ScreenEdgeEntry[] = [];

/**
 * Couleurs effectives : la pile est parcourue du dessous vers le dessus pour
 * qu'une surface n'écrase que les bords qu'elle déclare réellement.
 */
function resolveColors(): Required<ScreenEdgeColors> {
    let top = DEFAULT_TOP;
    let bottom = DEFAULT_BOTTOM;
    for (const entry of stack) {
        if (entry.top) top = entry.top;
        if (entry.bottom) bottom = entry.bottom;
    }
    return {top, bottom};
}

let lastThemeTop = '';
let themeFrame = 0;

/**
 * iOS 26+ ne relit pas toujours la teinte quand la couleur change : on écrit
 * d'abord la couleur suffixée (`#rrggbbfe`) puis la vraie à l'image suivante,
 * comme next-webkit-bar.vercel.app.
 */
function retintStatusBar(color: string): void {
    if (color === lastThemeTop || !/^#[0-9a-f]{6}$/i.test(color)) return;
    lastThemeTop = color;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'theme-color';
        document.head.appendChild(meta);
    }
    const target = meta;
    cancelAnimationFrame(themeFrame);
    target.setAttribute('content', `${color}fe`);
    themeFrame = requestAnimationFrame(() => target.setAttribute('content', color));
}

function paint(): void {
    if (typeof document === 'undefined') return;
    const {top, bottom} = resolveColors();
    const root = document.documentElement;
    root.style.setProperty('--screen-edge-top', top);
    retintStatusBar(top);
    root.style.setProperty('--screen-edge-bottom', bottom);
    // WebKit 313800 : la bande hors viewport n'obéit qu'au fond de html/body.
    root.style.backgroundColor = bottom;
    document.body.style.backgroundColor = bottom;
}

export function pushScreenEdgeColors(id: string, colors: ScreenEdgeColors): void {
    stack = stack.filter((entry) => entry.id !== id);
    stack.push({id, ...colors});
    paint();
}

export function popScreenEdgeColors(id: string): void {
    const next = stack.filter((entry) => entry.id !== id);
    if (next.length === stack.length) return;
    stack = next;
    paint();
}

/**
 * Déclare les bords de la surface pendant que `active` est vrai. Plusieurs
 * surfaces peuvent se superposer : la dernière montée gagne, bord par bord.
 */
export function useScreenEdgeColors(colors: ScreenEdgeColors, active = true): void {
    const id = useId();
    // Dépendances sur les chaînes : un objet littéral recréé à chaque rendu ne
    // doit pas relancer l'effet ni faire clignoter les bords.
    const top = colors.top;
    const bottom = colors.bottom;
    useEffect(() => {
        if (!active) return;
        pushScreenEdgeColors(id, {top, bottom});
        return () => popScreenEdgeColors(id);
    }, [id, top, bottom, active]);
}
