import {useEffect, useId} from 'react';

/**
 * Bords d'écran des PWA iOS 26+.
 *
 * - Haut : la barre d'état prend la couleur de la bande fixe
 *   `#ios-status-tint` (voir `tintStatusBar`). Sans balise
 *   `apple-mobile-web-app-*`, iOS ne dépolit plus le haut (WebKit 301994).
 * - Bas (WebKit 313800) : la zone d'affichage s'arrête au-dessus du bas de
 *   l'écran ; cette bande n'est peinte que par le fond de `<html>`/`<body>`.
 *
 * Ce module maintient une pile de surfaces : chacune peut déclarer un bord
 * haut et/ou un bord bas. Une valeur omise est héritée de la surface du
 * dessous, si bien qu'une modale peut ne redéfinir que le bas. La pile
 * restaure l'état précédent au démontage (fermeture d'une modale, fin d'un
 * overlay) et une surface déclarée deux fois garde son ordre d'ouverture.
 *
 * Les couleurs sont publiées dans deux variables CSS lues par `index.css` :
 * `--screen-edge-top` (teinte de la barre d'état) et `--screen-edge-bottom` (fond de
 * `<html>`/`<body>`, donc la bande basse hors viewport).
 */
export interface ScreenEdgeColors {
    /** Couleur de la page sous la barre d'état (`#rrggbb`). Une valeur non
     *  opaque (`transparent`) garde la teinte de la surface du dessous. */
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

let lastTint = '';
let tintFrame1 = 0;
let tintFrame2 = 0;

const OPAQUE_HEX = /^#[0-9a-f]{6}$/i;

/**
 * Teinte de la barre d'état iOS/Safari 26+, portage de
 * github.com/ianfebi01/next-webkit-bar (`useSafariTintForce`) :
 * 1. fond INLINE de la bande fixe `#ios-status-tint` (Safari l'échantillonne) ;
 * 2. meta theme-color = couleur, image suivante couleur + `fe`, image
 *    d'après couleur propre : ce va-et-vient force Safari à rééchantillonner.
 * Une couleur non opaque garderait le dépoli : on conserve alors la dernière.
 */
function tintStatusBar(color: string): void {
    if (color === lastTint || !OPAQUE_HEX.test(color)) return;
    lastTint = color;
    const strip = document.getElementById('ios-status-tint');
    if (strip) strip.style.backgroundColor = color;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'theme-color';
        document.head.appendChild(meta);
    }
    const target = meta;
    cancelAnimationFrame(tintFrame1);
    cancelAnimationFrame(tintFrame2);
    target.setAttribute('content', color);
    tintFrame1 = requestAnimationFrame(() => {
        target.setAttribute('content', `${color}fe`);
        tintFrame2 = requestAnimationFrame(() => target.setAttribute('content', color));
    });
}

function paint(): void {
    if (typeof document === 'undefined') return;
    const {top, bottom} = resolveColors();
    const root = document.documentElement;
    root.style.setProperty('--screen-edge-top', top);
    tintStatusBar(top);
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
