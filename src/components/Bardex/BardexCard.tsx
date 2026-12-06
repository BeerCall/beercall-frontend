import {useState} from 'react';
import type {BarOut, BarRarity} from '../../types/bardex';
import {gradientStyle} from '../../lib/bardex';

interface BardexCardProps {
    bar: BarOut;
    captured: boolean;
    /** `full` : carte de l'ouverture de booster ; `thumb` : vignette de la grille. */
    size?: 'thumb' | 'full';
}

const RARITY_BADGE: Record<BarRarity, string> = {
    common: 'bg-slate-100 text-slate-700',
    rare: 'bg-sky-100 text-sky-800',
    epic: 'bg-violet-100 text-violet-800',
    legendary: 'bg-amber-100 text-amber-900',
};

const RARITY_RING: Record<BarRarity, string> = {
    common: 'ring-slate-200',
    rare: 'ring-sky-300',
    epic: 'ring-violet-300',
    legendary: 'ring-amber-300',
};

/** Palette des mini-cartes de la feuille mobile (`RARITY_STYLES` de la vitrine). */
const RARITY_MINI: Record<BarRarity, {border: string; strip: string; badge: string; accent: string}> = {
    common: {
        border: 'border-slate-200 bg-white',
        strip: 'bg-slate-400',
        badge: 'bg-slate-800 text-white',
        accent: '#94A3B8',
    },
    rare: {
        border: 'border-cyan-400 bg-cyan-50/30',
        strip: 'bg-gradient-to-r from-cyan-400 to-blue-500',
        badge: 'bg-cyan-600 text-white',
        accent: '#22D3EE',
    },
    epic: {
        border: 'border-purple-400 bg-purple-50/30',
        strip: 'bg-gradient-to-r from-purple-500 to-fuchsia-500',
        badge: 'bg-purple-700 text-white',
        accent: '#C084FC',
    },
    legendary: {
        border: 'border-amber-400 bg-amber-50/40',
        strip: 'bg-gradient-to-r from-amber-400 to-orange-500',
        badge: 'bg-slate-950 text-amber-300',
        accent: '#FBBF24',
    },
};

/**
 * Visuel de carte Bardex réutilisable (grille, ouverture de booster).
 * Illustration seulement si le bar est capturé ; sinon silhouette « ??? ».
 */
export default function BardexCard({bar, captured, size = 'thumb'}: BardexCardProps) {
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    const hasIllustration = captured && Boolean(bar.artwork_url ?? bar.thumb_url);
    const thumbSource = bar.thumb_url ?? bar.artwork_url ?? null;

    if (size === 'thumb') {
        const mini = RARITY_MINI[bar.rarity] ?? RARITY_MINI.common;
        const showThumb = hasIllustration && thumbSource !== null && failedUrl !== thumbSource;
        return (
            <article
                className={`relative flex h-[112px] w-full flex-col overflow-hidden rounded-[14px] border-[1.5px] p-1.5 text-left sm:h-[128px] ${mini.border}`}
            >
                <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-[3px] ${mini.strip}`}/>

                <div className="flex w-full items-center justify-between pt-0.5">
                    <span className="text-[8.5px] font-extrabold text-slate-400">{bar.dex_num}</span>
                    <span className="text-[8px] font-extrabold text-slate-400">+{bar.reward_pills}💊</span>
                </div>

                <div
                    className="relative my-0.5 flex h-[50px] w-full shrink-0 items-center justify-center overflow-hidden rounded-lg shadow-inner"
                    style={gradientStyle(bar.gradient)}
                >
                    {showThumb && thumbSource ? (
                        <img
                            src={thumbSource}
                            alt=""
                            draggable={false}
                            loading="lazy"
                            decoding="async"
                            className="absolute inset-0 h-full w-full object-cover"
                            onError={() => setFailedUrl(thumbSource)}
                        />
                    ) : (
                        <>
                            <div
                                aria-hidden="true"
                                className="absolute inset-0 opacity-35"
                                style={{background: `radial-gradient(circle at 50% 45%, ${mini.accent}, transparent 72%)`}}
                            />
                            <span aria-hidden="true" className="relative z-10 text-lg drop-shadow-sm">
                                {bar.icon}
                            </span>
                            <span
                                aria-hidden="true"
                                className="absolute bottom-0.5 text-[7px] font-black tracking-[0.25em] text-white/80"
                            >
                                ???
                            </span>
                        </>
                    )}
                    <span
                        className={`absolute left-1 top-1 rounded px-1 py-0.5 text-[6.5px] font-black uppercase tracking-wider ${mini.badge}`}
                    >
                        {bar.rarity_label}
                    </span>
                </div>

                <div className="min-w-0">
                    <div
                        className="truncate text-[9.5px] font-black uppercase italic leading-tight text-slate-900"
                        title={bar.name}
                    >
                        {bar.name}
                    </div>
                    <div className="truncate text-[7.5px] font-bold text-slate-400">
                        {bar.district ?? bar.city}
                    </div>
                </div>
            </article>
        );
    }

    const illustration = bar.artwork_url ?? bar.thumb_url ?? null;
    const showIllustration = hasIllustration && illustration !== null && failedUrl !== illustration;

    return (
        <article
            className={`relative flex aspect-[2/3] w-full flex-col overflow-hidden bg-white ring-1 ${RARITY_RING[bar.rarity]} rounded-2xl shadow-xl`}
        >
            <div
                className="relative flex aspect-[4/3] w-full shrink-0 items-center justify-center overflow-hidden"
                style={gradientStyle(bar.gradient)}
            >
                {showIllustration && illustration ? (
                    <img
                        src={illustration}
                        alt={`Illustration de la carte ${bar.name}`}
                        draggable={false}
                        width={640}
                        height={480}
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 h-full w-full object-cover"
                        onError={() => setFailedUrl(illustration)}
                    />
                ) : (
                    <div className="relative flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 text-center">
                        <span aria-hidden="true" className="text-5xl drop-shadow-[0_6px_12px_rgba(15,23,42,0.45)]">
                            {bar.icon}
                        </span>
                        <span
                            aria-hidden="true"
                            className="text-2xl font-black tracking-[0.25em] text-white/85"
                        >
                            ???
                        </span>
                        <span className="sr-only">Illustration non dévoilée du bar {bar.name}</span>
                    </div>
                )}

                <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-1 p-1.5">
                    <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider shadow-sm ${RARITY_BADGE[bar.rarity]}`}
                    >
                        {bar.rarity_label}
                    </span>
                    <span className="rounded-md bg-black/45 px-1.5 py-0.5 text-[11px] font-black text-white">
                        {bar.dex_num}
                    </span>
                </div>
            </div>

            <div className="flex min-h-0 min-w-0 flex-1 items-center gap-1.5 px-2 py-2.5">
                <span aria-hidden="true" className="shrink-0 text-base">
                    {bar.icon}
                </span>
                <span
                    className="truncate text-sm font-black uppercase italic text-slate-800"
                    title={bar.name}
                >
                    {bar.name}
                </span>
            </div>
        </article>
    );
}
