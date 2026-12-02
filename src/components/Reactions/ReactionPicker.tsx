import {useEffect, useRef} from 'react';
import type {KeyboardEvent} from 'react';
import {REACTION_IDS, REACTION_LABELS} from '../../lib/reactions';
import type {ReactionId, StoredReactionId} from '../../types/reactions';
import {BeerCallReactionIcon} from './BeerCallReactionIcon';

interface ReactionPickerProps {
    label: string;
    onSelect: (reaction: ReactionId) => void;
    onClose: () => void;
    /** Sélection courante, visible dès l'ouverture ; les legacy ne sont pas proposés. */
    mine?: StoredReactionId | null;
    disabled?: boolean;
}

/** Sélecteur accessible 6 choix sur une seule ligne, sans wrap ni scroll horizontal. */
export function ReactionPicker({label, onSelect, onClose, mine = null, disabled = false}: ReactionPickerProps) {
    const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);

    useEffect(() => {
        const selectedIndex = mine ? REACTION_IDS.indexOf(mine as ReactionId) : -1;
        const initialIndex = selectedIndex >= 0 ? selectedIndex : 0;
        buttonsRef.current[initialIndex]?.focus();
    }, [mine]);

    const focusAt = (index: number) => {
        const count = REACTION_IDS.length;
        const next = ((index % count) + count) % count;
        buttonsRef.current[next]?.focus();
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onClose();
            return;
        }
        const current = buttonsRef.current.findIndex((button) => button === document.activeElement);
        if (event.key === 'ArrowRight') {
            event.preventDefault();
            focusAt(current + 1);
        } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            focusAt(current - 1);
        } else if (event.key === 'Home') {
            event.preventDefault();
            focusAt(0);
        } else if (event.key === 'End') {
            event.preventDefault();
            focusAt(REACTION_IDS.length - 1);
        }
    };

    return (
        <div role="dialog" aria-label={label}
             onKeyDown={handleKeyDown}
             className="grid w-full max-w-[240px] grid-cols-6 gap-0 overflow-visible rounded-2xl border border-amber-200 bg-white/95 p-0 shadow-lg shadow-amber-900/10">
            {REACTION_IDS.map((id, index) => {
                const selected = mine === id;
                return (
                    <button
                        key={id}
                        ref={(element) => {
                            buttonsRef.current[index] = element;
                        }}
                        type="button"
                        disabled={disabled}
                        aria-pressed={selected}
                        aria-label={`${REACTION_LABELS[id]}${selected ? ', sélectionnée' : ''}`}
                        title={REACTION_LABELS[id]}
                        onClick={() => onSelect(id)}
                        className={`reaction-choice flex h-11 min-w-0 w-full items-center justify-center rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-40 ${
                            selected
                                ? 'bg-amber-100 text-amber-900 ring-2 ring-inset ring-amber-400'
                                : 'hover:bg-amber-50'
                        }`}
                    >
                        <BeerCallReactionIcon id={id} size={32} animated={selected}/>
                    </button>
                );
            })}
        </div>
    );
}
