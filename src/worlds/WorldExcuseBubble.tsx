import {useRef, useState} from 'react';
import type {ExcuseReactionState, LegacyReactionId, ReactionId} from '../types/reactions';
import {LongPressTarget} from '../components/Reactions/LongPressTarget';
import {ReactionBar} from '../components/Reactions/ReactionBar';
import {ReactionPicker} from '../components/Reactions/ReactionPicker';

export interface WorldExcuseBubbleProps {
    excuse: string;
    username?: string | null;
    reactions?: ExcuseReactionState;
    onReact?: (reaction: ReactionId | LegacyReactionId) => void;
    disabled?: boolean;
}

/**
 * 8f — bulle d'excuse legacy modernisée.
 * Blanc/cyan, pseudo orange, pointe vers la tête, ombre et arrondis travaillés.
 * Aucune animation, aucun backdrop-filter, aucun travail par image.
 * Depuis C : appui long ou bouton clavier pour réagir avec le catalogue BeerCall.
 */
export default function WorldExcuseBubble({excuse, username, reactions, onReact, disabled = false}: WorldExcuseBubbleProps) {
    const text = excuse.trim();
    const triggerRef = useRef<HTMLButtonElement | null>(null);
    const [pickerOpen, setPickerOpen] = useState(false);
    if (!text) return null;

    const name = username?.trim() || 'SQUAD MEMBER';
    const counts = reactions?.counts ?? {};
    const mine = reactions?.mine ?? null;
    const label = `Réagir à l'excuse de ${name}`;

    const closePicker = () => {
        setPickerOpen(false);
        triggerRef.current?.focus();
    };
    const selectReaction = (reaction: ReactionId) => {
        onReact?.(reaction);
        closePicker();
    };
    const clearLegacyReaction = (reaction: LegacyReactionId) => {
        onReact?.(reaction);
        closePicker();
    };

    return (
        <div data-world-excuse
             className={`pointer-events-auto relative w-max max-w-[240px] rounded-[1.15rem] border border-cyan-100 bg-white px-3.5 pb-2 pt-2.5 text-center shadow-[0_10px_28px_rgba(6,182,212,0.28),0_2px_6px_rgba(15,23,42,0.12)] ${pickerOpen ? 'min-w-[240px]' : ''}`}>
            <LongPressTarget disabled={disabled || !onReact} onLongPress={() => setPickerOpen(true)}>
                <p className="break-words text-[11px] font-bold leading-snug text-cyan-700">
                    {text}
                </p>
            </LongPressTarget>
            <span className="mt-1.5 inline-block max-w-full break-words rounded-full bg-amber-500 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest text-white">
                {name}
            </span>
            <div className="mt-1.5 flex justify-center">
                <ReactionBar
                    counts={counts}
                    mine={mine}
                    label={label}
                    onSelect={selectReaction}
                    onOpenPicker={() => setPickerOpen(true)}
                    onClearLegacy={clearLegacyReaction}
                    disabled={disabled || !onReact}
                    pickerOpen={pickerOpen}
                    triggerRef={triggerRef}
                />
            </div>
            {pickerOpen && (
                <div className="mt-1.5 flex w-full justify-center">
                    <ReactionPicker
                        label={label}
                        onSelect={selectReaction}
                        onClose={closePicker}
                        mine={mine}
                        disabled={disabled || !onReact}
                    />
                </div>
            )}
            <span aria-hidden="true"
                  className="absolute left-1/2 top-full -ml-1.5 border-[6px] border-transparent border-t-white"/>
        </div>
    );
}
