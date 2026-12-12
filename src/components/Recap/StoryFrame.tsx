import type {CSSProperties, ReactNode} from 'react';

interface StoryFrameProps {
    /** Titre de la story, annoncé par les lecteurs d'écran. */
    title: ReactNode;
    titleId?: string;
    subtitle?: ReactNode;
    /** Barres de progression (placées sous `--app-top-inset`). */
    progress: ReactNode;
    /** Boutons de la rangée du titre (pause, fermer). */
    headerActions?: ReactNode;
    /** Sélecteurs de la seconde rangée (année, squad, retour). */
    headerSelectors?: ReactNode;
    /** Contenu de la story. */
    children: ReactNode;
    /** Zones de tap ou éléments superposés au contenu. */
    overlay?: ReactNode;
    /** Couleur d'accent (`#RRGGBB`), utilisée pour le dégradé. */
    accent?: string;
}

/**
 * Cadre plein écran d'une story : fond, safe-areas iPhone, barres de
 * progression, titre et slots. Aucun état : toute la mécanique vit dans
 * `StoryViewer`, qui peut ainsi garder une seule instance du minuteur.
 */
export default function StoryFrame({
    title,
    titleId,
    subtitle,
    progress,
    headerActions,
    headerSelectors,
    children,
    overlay,
    accent = '#D97706',
}: StoryFrameProps) {
    const background: CSSProperties = {
        backgroundImage: [
            `radial-gradient(120% 82% at 50% 0%, ${accent}66 0%, rgba(2, 6, 23, 0) 62%)`,
            'linear-gradient(180deg, #0f172a 0%, #020617 58%, #020617 100%)',
        ].join(', '),
    };

    return (
        <div className="relative flex h-full w-full touch-none select-none flex-col overflow-hidden bg-slate-950 text-white">
            <div className="pointer-events-none absolute inset-0" style={background} aria-hidden="true"/>

            <div
                className="relative z-10 flex h-full min-h-0 flex-col px-3"
                style={{
                    paddingTop: 'max(0.5rem, var(--app-top-inset))',
                    paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
                }}
            >
                <div className="shrink-0">{progress}</div>

                <div className="mt-1.5 flex shrink-0 items-start gap-2">
                    <div className="min-w-0 flex-1">
                        <h2
                            id={titleId}
                            aria-live="polite"
                            aria-atomic="true"
                            className="line-clamp-2 break-words text-sm leading-snug font-extrabold tracking-tight text-white"
                        >
                            {title}
                        </h2>
                        {subtitle ? (
                            <p className="mt-0.5 truncate text-[11px] font-semibold text-white/60">
                                {subtitle}
                            </p>
                        ) : null}
                    </div>
                    {headerActions ? (
                        <div className="flex shrink-0 items-center gap-1">{headerActions}</div>
                    ) : null}
                </div>

                {headerSelectors ? (
                    // `flex-wrap` plutôt qu'un défilement horizontal : le viewer
                    // est en `touch-none`, un `overflow-x-auto` y serait
                    // inutilisable au doigt. En pratique l'en-tête tient sur une
                    // seule rangée à 428 px ; le retour à la ligne n'est qu'un
                    // filet pour les écrans plus étroits.
                    <div className="mt-1.5 flex shrink-0 flex-wrap items-center gap-1.5">
                        {headerSelectors}
                    </div>
                ) : null}

                <div className="relative mt-1.5 flex min-h-0 flex-1 flex-col">
                    {children}
                    {overlay}
                </div>
            </div>
        </div>
    );
}
