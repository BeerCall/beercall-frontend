import {SmilePlus} from 'lucide-react';
import type {RefObject} from 'react';
import {LEGACY_REACTION_IDS, LEGACY_REACTION_LABELS, REACTION_IDS, REACTION_LABELS} from '../../lib/reactions';
import type {LegacyReactionId, ReactionId, StoredReactionId} from '../../types/reactions';
import {BeerCallReactionIcon} from './BeerCallReactionIcon';

interface ReactionBarProps {
    counts: Partial<Record<StoredReactionId, number>>;
    mine: StoredReactionId | null;
    label: string;
    onSelect: (reaction: ReactionId) => void;
    onOpenPicker: () => void;
    onClearLegacy?: (reaction: LegacyReactionId) => void;
    disabled?: boolean;
    pickerOpen?: boolean;
    triggerRef?: RefObject<HTMLButtonElement | null>;
}

/**
 * Compteurs visibles par les membres autorisés + sélection personnelle.
 * Un pictogramme déjà sélectionné est retiré ; un autre le remplace.
 */
export function ReactionBar({counts, mine, label, onSelect, onOpenPicker, onClearLegacy, disabled = false, pickerOpen = false, triggerRef}: ReactionBarProps) {
    const active = REACTION_IDS.filter((id) => (counts[id] ?? 0) > 0);
    const legacyActive = LEGACY_REACTION_IDS.filter((id) => (counts[id] ?? 0) > 0);

    return (
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={label}>
            {active.map((id) => {
                const count = counts[id] ?? 0;
                const selected = mine === id;
                return (
                    <button
                        key={id}
                        type="button"
                        disabled={disabled}
                        aria-pressed={selected}
                        aria-label={`${REACTION_LABELS[id]} — ${count}${selected ? ', ta réaction' : ''}`}
                        title={REACTION_LABELS[id]}
                        onClick={() => onSelect(id)}
                        className={`reaction-choice flex min-h-8 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-black transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-40 ${
                            selected
                                ? 'border-amber-400 bg-amber-100 text-amber-900'
                                : 'border-gray-200 bg-white/90 text-gray-600 hover:bg-amber-50'
                        }`}
                    >
                        <BeerCallReactionIcon id={id} size={16} animated={selected}/>
                        <span aria-hidden="true">{count}</span>
                    </button>
                );
            })}
            {legacyActive.map((id) => {
                const count = counts[id] ?? 0;
                const selected = mine === id;
                const labelWithCount = `${LEGACY_REACTION_LABELS[id]} — ${count}${selected ? ', ta réaction' : ''}`;
                if (selected && onClearLegacy) {
                    return (
                        <button
                            key={id}
                            type="button"
                            disabled={disabled}
                            aria-pressed="true"
                            aria-label={`${labelWithCount}, retirer`}
                            title={`${LEGACY_REACTION_LABELS[id]} (ancien)`}
                            onClick={() => onClearLegacy(id)}
                            className="flex min-h-8 items-center gap-1 rounded-full border border-dashed border-stone-300 bg-stone-50 px-1.5 py-0.5 text-[9px] font-black uppercase text-stone-500 transition-colors hover:bg-stone-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-40"
                        >
                            <span aria-hidden="true">{LEGACY_REACTION_LABELS[id]}</span>
                            <span aria-hidden="true">{count}</span>
                        </button>
                    );
                }
                return (
                    <span
                        key={id}
                        aria-label={labelWithCount}
                        title={`${LEGACY_REACTION_LABELS[id]} (ancien)`}
                        className="flex min-h-8 items-center gap-1 rounded-full border border-dashed border-stone-200 bg-stone-50/80 px-1.5 py-0.5 text-[9px] font-black uppercase text-stone-400"
                    >
                        <span aria-hidden="true">{LEGACY_REACTION_LABELS[id]}</span>
                        <span aria-hidden="true">{count}</span>
                    </span>
                );
            })}
            <button
                type="button"
                ref={triggerRef}
                disabled={disabled}
                aria-label={active.length ? 'Choisir une autre réaction' : 'Réagir'}
                aria-haspopup="dialog"
                aria-expanded={pickerOpen}
                title="Réagir"
                onClick={onOpenPicker}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-gray-300 bg-white/80 text-gray-400 transition-colors hover:border-amber-400 hover:text-amber-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-40"
            >
                <SmilePlus size={15}/>
            </button>
        </div>
    );
}
