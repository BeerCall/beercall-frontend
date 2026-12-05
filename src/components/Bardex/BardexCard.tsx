import {useState} from 'react';
import type {BarOut, BarRarity} from '../../types/bardex';
import {gradientStyle} from '../../lib/bardex';

interface BardexCardProps {
    bar: BarOut;
    captured: boolean;
    /** `hero` : grande carte de l'inspecteur (mêmes proportions que `full`). */
    size?: 'thumb' | 'full' | 'hero';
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

/**
 * Visuel de carte Bardex réutilisable (grille, détail, combobox).
 * Illustration seulement si le bar est capturé ; sinon silhouette « ??? ».
 */
export default function BardexCard({bar, captured, size = 'thumb'}: BardexCardProps) {
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    const isFull = size !== 'thumb';
    const candidate = isFull ? bar.artwork_url ?? bar.thumb_url : bar.thumb_url ?? bar.artwork_url;
    const illustration = captured && candidate ? candidate : null;
    const showIllustration = Boolean(illustration) && failedUrl !== illustration;

    return (
        <article
            className={`relative flex aspect-[2/3] w-full flex-col overflow-hidden bg-white ring-1 ${RARITY_RING[bar.rarity]} ${isFull ? 'rounded-2xl' : 'rounded-xl'} ${size === 'hero' ? 'shadow-xl' : 'shadow-md'}`}
        >
            <div
                className="relative flex aspect-[4/3] w-full shrink-0 items-center justify-center overflow-hidden"
                style={gradientStyle(bar.gradient)}
            >
                {showIllustration && illustration ? (
                    <img
                        src={illustration}
                        alt={`Illustration de la carte ${bar.name}`}
                        width={isFull ? 640 : 240}
                        height={isFull ? 480 : 180}
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 h-full w-full object-cover"
                        onError={() => setFailedUrl(illustration)}
                    />
                ) : (
                    <div className="relative flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 text-center">
                        <span aria-hidden="true" className={`${isFull ? 'text-5xl' : 'text-3xl'} drop-shadow-[0_6px_12px_rgba(15,23,42,0.45)]`}>
                            {bar.icon}
                        </span>
                        <span
                            aria-hidden="true"
                            className={`${isFull ? 'text-2xl' : 'text-lg'} font-black tracking-[0.25em] text-white/85`}
                        >
                            ???
                        </span>
                        <span className="sr-only">Illustration non dévoilée du bar {bar.name}</span>
                    </div>
                )}

                <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-1 p-1.5">
                    <span
                        className={`rounded-md px-1.5 py-0.5 font-black uppercase tracking-wider shadow-sm ${RARITY_BADGE[bar.rarity]} ${isFull ? 'text-[10px]' : 'text-[8px]'}`}
                    >
                        {bar.rarity_label}
                    </span>
                    <span
                        className={`rounded-md bg-black/45 px-1.5 py-0.5 font-black text-white ${isFull ? 'text-[11px]' : 'text-[9px]'}`}
                    >
                        {bar.dex_num}
                    </span>
                </div>
            </div>

            <div className={`flex min-h-0 min-w-0 flex-1 items-center gap-1.5 px-2 ${isFull ? 'py-2.5' : 'py-1.5'}`}>
                <span aria-hidden="true" className={`shrink-0 ${isFull ? 'text-base' : 'text-xs'}`}>
                    {bar.icon}
                </span>
                <span
                    className={`truncate font-black uppercase italic text-slate-800 ${isFull ? 'text-sm' : 'text-[11px]'}`}
                    title={bar.name}
                >
                    {bar.name}
                </span>
            </div>
        </article>
    );
}
