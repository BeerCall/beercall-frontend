import {SmilePlus} from 'lucide-react';
import type {RefObject} from 'react';
import {REACTION_IDS, REACTION_LABELS} from '../../lib/reactions';
import type {ReactionId} from '../../types/reactions';
import {BeerCallReactionIcon} from './BeerCallReactionIcon';

interface ReactionBarProps {
    counts: Partial<Record<ReactionId, number>>;
    mine: ReactionId | null;
    label: string;
    onSelect: (reaction: ReactionId) => void;
    onOpenPicker: () => void;
    disabled?: boolean;
    pickerOpen?: boolean;
    triggerRef?: RefObject<HTMLButtonElement | null>;
}

/**
 * Compteurs visibles par les membres autorisés + sélection personnelle.
 * Un pictogramme déjà sélectionné est retiré ; un autre le remplace.
 */
export function ReactionBar({counts, mine, label, onSelect, onOpenPicker, disabled = false, pickerOpen = false, triggerRef}: ReactionBarProps) {
    const active = REACTION_IDS.filter((id) => (counts[id] ?? 0) > 0);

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
                        className={`flex min-h-8 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-black transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-40 ${
                            selected
                                ? 'border-amber-400 bg-amber-100 text-amber-900'
                                : 'border-gray-200 bg-white/90 text-gray-600 hover:bg-amber-50'
                        }`}
                    >
                        <BeerCallReactionIcon id={id} size={16}/>
                        <span aria-hidden="true">{count}</span>
                    </button>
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
