/**
 * Effets sonores de l'ouverture de booster Bardex — synthèse Web Audio, sans
 * fichier audio. Muet par défaut (D4/Q7) ; la préférence est mémorisée dans
 * localStorage et l'AudioContext n'est créé qu'au premier geste utilisateur
 * (déverrouillage iOS/Safari).
 */

export type BardexSfx = 'drop' | 'charge' | 'reveal';

const STORAGE_KEY = 'beercall:bardex-sfx';

let enabled: boolean | null = null;
let audioContext: AudioContext | null = null;

function readPreference(): boolean {
    if (enabled !== null) return enabled;
    try {
        enabled = window.localStorage.getItem(STORAGE_KEY) === 'on';
    } catch {
        enabled = false;
    }
    return enabled;
}

/** La préférence sonore courante (muette par défaut). */
export function isSfxEnabled(): boolean {
    return readPreference();
}

/** Active/coupe le son et mémorise le choix. À appeler depuis un geste. */
export function setSfxEnabled(next: boolean): void {
    enabled = next;
    try {
        window.localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off');
    } catch {
        // Stockage optionnel : le son reste utilisable pour la session.
    }
    if (next) unlockAudio();
}

/** Bascule la préférence et renvoie le nouvel état. À appeler depuis un geste. */
export function toggleSfx(): boolean {
    const next = !readPreference();
    setSfxEnabled(next);
    return next;
}

function getAudioContext(): AudioContext | null {
    if (!readPreference()) return null;
    try {
        if (!audioContext) audioContext = new AudioContext();
        if (audioContext.state === 'suspended') void audioContext.resume();
        return audioContext;
    } catch {
        return null;
    }
}

/** Déverrouille l'audio sur un geste utilisateur (tap, clic, touche). */
export function unlockAudio(): void {
    const context = getAudioContext();
    if (context && context.state === 'suspended') void context.resume();
}

/** Joue un effet synthétisé ; silencieux tant que le son est coupé ou bloqué. */
export function playSfx(type: BardexSfx): void {
    const context = getAudioContext();
    if (!context) return;
    try {
        const now = context.currentTime;
        if (type === 'drop') {
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(160, now);
            oscillator.frequency.exponentialRampToValueAtTime(55, now + 0.18);
            gain.gain.setValueAtTime(0.18, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
            oscillator.connect(gain);
            gain.connect(context.destination);
            oscillator.start(now);
            oscillator.stop(now + 0.24);
        } else if (type === 'charge') {
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            oscillator.type = 'triangle';
            oscillator.frequency.setValueAtTime(180, now);
            oscillator.frequency.exponentialRampToValueAtTime(640, now + 0.36);
            gain.gain.setValueAtTime(0.04, now);
            gain.gain.linearRampToValueAtTime(0.16, now + 0.34);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
            oscillator.connect(gain);
            gain.connect(context.destination);
            oscillator.start(now);
            oscillator.stop(now + 0.42);
        } else {
            const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
            notes.forEach((frequency, index) => {
                const oscillator = context.createOscillator();
                const gain = context.createGain();
                oscillator.type = index === 0 ? 'triangle' : 'sine';
                const start = now + index * 0.055;
                oscillator.frequency.setValueAtTime(frequency, start);
                gain.gain.setValueAtTime(0.001, start);
                gain.gain.linearRampToValueAtTime(0.11, start + 0.03);
                gain.gain.exponentialRampToValueAtTime(0.001, start + 0.65);
                oscillator.connect(gain);
                gain.connect(context.destination);
                oscillator.start(start);
                oscillator.stop(start + 0.7);
            });
        }
    } catch {
        // L'audio est un bonus : une erreur navigateur ne doit jamais casser l'ouverture.
    }
}
