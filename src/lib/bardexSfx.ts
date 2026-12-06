/**
 * Effets sonores de l'ouverture de booster Bardex — synthèse Web Audio, sans
 * fichier audio. Le son est **actif par défaut**, comme la vitrine (R12) : pas
 * de préférence ni de bouton. L'AudioContext n'est créé qu'au premier geste
 * utilisateur (déverrouillage iOS/Safari), et iOS respecte le mode silencieux.
 */

export type BardexSfx = 'drop' | 'charge' | 'reveal';

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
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

/** Joue un effet synthétisé ; silencieux tant que le navigateur bloque l'audio. */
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
