import {create} from 'zustand';

interface GameUIState {
    isGameScreenOpen: boolean;
    currentAperoId: string | null;
    /** Récap annuel plein écran : suspend les révélations Bardex (C2). */
    isRecapOpen: boolean;
    openGameScreen: (aperoId: string) => void;
    closeGameScreen: () => void;
    setRecapOpen: (open: boolean) => void;
}

export const useGameUIStore = create<GameUIState>((set) => ({
    isGameScreenOpen: false,
    currentAperoId: null,
    isRecapOpen: false,
    openGameScreen: (aperoId) => set({
        isGameScreenOpen: true,
        currentAperoId: aperoId
    }),
    closeGameScreen: () => set({
        isGameScreenOpen: false,
        currentAperoId: null
    }),
    setRecapOpen: (open) => set({isRecapOpen: open}),
}));