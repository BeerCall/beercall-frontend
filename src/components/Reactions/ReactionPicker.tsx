import {useEffect, useRef} from 'react';
import type {KeyboardEvent} from 'react';
import {REACTION_IDS, REACTION_LABELS} from '../../lib/reactions';
import type {ReactionId} from '../../types/reactions';
import {BeerCallReactionIcon} from './BeerCallReactionIcon';

interface ReactionPickerProps {
    label: string;
    onSelect: (reaction: ReactionId) => void;
    onClose: () => void;
    disabled?: boolean;
}

/** Sélecteur accessible du catalogue fermé, utilisable à la souris, au doigt et au clavier. */
export function ReactionPicker({label, onSelect, onClose, disabled = false}: ReactionPickerProps) {
    const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);

    useEffect(() => {
        buttonsRef.current[0]?.focus();
    }, []);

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
             className="flex flex-wrap items-center justify-center gap-1 rounded-full border border-amber-200 bg-white/95 p-1 shadow-lg shadow-amber-900/10">
            {REACTION_IDS.map((id, index) => (
                <button
                    key={id}
                    ref={(element) => {
                        buttonsRef.current[index] = element;
                    }}
                    type="button"
                    disabled={disabled}
                    aria-label={REACTION_LABELS[id]}
                    title={REACTION_LABELS[id]}
                    onClick={() => onSelect(id)}
                    className="reaction-choice flex h-9 w-9 items-center justify-center rounded-full transition-transform hover:scale-110 hover:bg-amber-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-40"
                >
                    <BeerCallReactionIcon id={id} size={24}/>
                </button>
            ))}
        </div>
    );
}
