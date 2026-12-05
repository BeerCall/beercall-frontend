import {
    useCallback,
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
    type PointerEvent as ReactPointerEvent,
} from 'react';
import {createPortal} from 'react-dom';
import {motion as Motion} from 'framer-motion';
import BardexCard from './BardexCard';
import type {BarRarity, BardexRevealOut} from '../../types/bardex';
import {isSfxEnabled, playSfx, toggleSfx, unlockAudio} from '../../lib/bardexSfx';

interface BardexUnlockOverlayProps {
    reveal: BardexRevealOut;
    onClose: () => void;
    onViewBardex: () => void;
}

type Phase = 'sealed' | 'breaking' | 'revealed';
type ParticleKind = 'foam' | 'confetti' | 'spark';

interface Particle {
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    color: string;
    kind: ParticleKind;
    rot: number;
    vrot: number;
    life: number;
    decay: number;
}

/** Plafond volontairement bas : 96 particules < ~120 (vieil iPhone). */
const PARTICLE_COUNT = 96;

const RARITY_FRAME: Record<BarRarity, string> = {
    common: 'bg-gradient-to-br from-slate-300 via-slate-400 to-slate-500',
    rare: 'bg-gradient-to-br from-cyan-400 via-sky-500 to-blue-600',
    epic: 'bg-gradient-to-br from-purple-400 via-fuchsia-500 to-indigo-600',
    legendary: 'bg-gradient-to-br from-amber-300 via-yellow-400 to-orange-500',
};

const RARITY_PILL: Record<BarRarity, string> = {
    common: 'bg-slate-800 text-white',
    rare: 'bg-cyan-600 text-white',
    epic: 'bg-purple-700 text-white',
    legendary: 'bg-slate-950 text-amber-300',
};

const RARITY_STAMP: Record<BarRarity, string> = {
    common: 'from-slate-400 to-slate-600 text-white',
    rare: 'from-cyan-400 to-blue-500 text-white',
    epic: 'from-cyan-400 to-violet-500 text-white',
    legendary: 'from-amber-400 to-orange-500 text-slate-950',
};

const RARITY_RAY: Record<BarRarity, string> = {
    common: 'rgba(255, 180, 30, 0.16)',
    rare: 'rgba(34, 211, 238, 0.18)',
    epic: 'rgba(168, 85, 247, 0.2)',
    legendary: 'rgba(255, 180, 30, 0.16)',
};

const RARITY_PALETTE: Record<BarRarity, string[]> = {
    common: ['#FBBF24', '#38BDF8', '#FFFFFF', '#94A3B8'],
    rare: ['#22D3EE', '#38BDF8', '#FFFFFF', '#FBBF24'],
    epic: ['#C084FC', '#E879F9', '#818CF8', '#FFFFFF', '#FBBF24'],
    legendary: ['#FBBF24', '#F59E0B', '#FEF08A', '#FFFFFF', '#FB923C'],
};

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
}

function subscribeReducedMotion(onStoreChange: () => void): () => void {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    media.addEventListener('change', onStoreChange);
    return () => media.removeEventListener('change', onStoreChange);
}

function getReducedMotionSnapshot(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getReducedMotionServerSnapshot(): boolean {
    return false;
}

function usePrefersReducedMotion(): boolean {
    return useSyncExternalStore(
        subscribeReducedMotion,
        getReducedMotionSnapshot,
        getReducedMotionServerSnapshot,
    );
}

function buildParticles(width: number, height: number, rarity: BarRarity): Particle[] {
    const palette = RARITY_PALETTE[rarity];
    const cx = width / 2;
    const cy = height * 0.44;
    const particles: Particle[] = [];
    for (let index = 0; index < PARTICLE_COUNT; index += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 2.6 + Math.random() * 9;
        const kind: ParticleKind = index % 3 === 0 ? 'foam' : index % 3 === 1 ? 'confetti' : 'spark';
        particles.push({
            x: cx + (Math.random() - 0.5) * 26,
            y: cy + (Math.random() - 0.5) * 26,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - (kind === 'foam' ? 1.8 : 2.6),
            size: kind === 'foam' ? 3 + Math.random() * 6 : 4 + Math.random() * 5,
            color:
                kind === 'foam'
                    ? 'rgba(255, 255, 255, 0.85)'
                    : palette[Math.floor(Math.random() * palette.length)],
            kind,
            rot: Math.random() * 360,
            vrot: (Math.random() - 0.5) * 14,
            life: 1,
            decay: 0.011 + Math.random() * 0.014,
        });
    }
    return particles;
}

/**
 * Cinématique d'ouverture d'un booster Bardex : sceau → brisure → révélation.
 * Portée de la vitrine (`_bardex-sandbox/index.html`) et adaptée au React :
 * particules canvas plafonnées, DPR ≤ 2, rAF coupé hors écran, prefers-reduced-motion.
 */
export default function BardexUnlockOverlay({reveal, onClose, onViewBardex}: BardexUnlockOverlayProps) {
    const {bar, reward_pills_awarded} = reveal;
    const prefersReducedMotion = usePrefersReducedMotion();
    const motion = !prefersReducedMotion;

    const [phase, setPhase] = useState<Phase>('sealed');
    const [shaking, setShaking] = useState(false);
    const [settled, setSettled] = useState(false);
    const [soundOn, setSoundOn] = useState(() => isSfxEnabled());
    // Transition de sortie vers l'onglet Bardex : la carte s'envole, le fond s'estompe.
    const [leaving, setLeaving] = useState(false);
    const leavingRef = useRef(false);

    const panelRef = useRef<HTMLDivElement>(null);
    const sealRef = useRef<HTMLButtonElement>(null);
    const ctaRef = useRef<HTMLButtonElement>(null);
    const cardWrapRef = useRef<HTMLDivElement>(null);
    const holoRef = useRef<HTMLDivElement>(null);
    const prismRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const openerRef = useRef<HTMLElement | null>(null);
    const timersRef = useRef<number[]>([]);
    const particlesRef = useRef<Particle[]>([]);
    const rafRef = useRef<number | null>(null);
    const swipeStartX = useRef<number | null>(null);
    const openedRef = useRef(false);

    const schedule = useCallback((callback: () => void, delay: number) => {
        const id = window.setTimeout(callback, delay);
        timersRef.current.push(id);
    }, []);

    const stopParticles = useCallback(() => {
        if (rafRef.current !== null) {
            window.cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
        }
    }, []);

    const runParticles = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const context = canvas.getContext('2d');
        if (!context) return;
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (!width || !height) return;

        const draw = () => {
            context.clearRect(0, 0, width, height);
            let alive = 0;
            for (const particle of particlesRef.current) {
                if (particle.life <= 0) continue;
                alive += 1;
                particle.x += particle.vx;
                particle.y += particle.vy;
                particle.vx *= 0.97;
                particle.vy += particle.kind === 'foam' ? -0.025 : 0.14;
                particle.rot += particle.vrot;
                particle.life -= particle.decay;

                context.save();
                context.globalAlpha = Math.max(0, particle.life);
                context.translate(particle.x, particle.y);
                context.rotate((particle.rot * Math.PI) / 180);
                if (particle.kind === 'foam') {
                    context.beginPath();
                    context.arc(0, 0, particle.size, 0, Math.PI * 2);
                    context.fillStyle = particle.color;
                    context.fill();
                    context.strokeStyle = 'rgba(254, 243, 199, 0.7)';
                    context.lineWidth = 1;
                    context.stroke();
                } else if (particle.kind === 'confetti') {
                    context.fillStyle = particle.color;
                    context.fillRect(-particle.size / 2, -particle.size * 0.3, particle.size, particle.size * 0.6);
                } else {
                    context.fillStyle = particle.color;
                    context.beginPath();
                    context.moveTo(0, -particle.size);
                    context.lineTo(particle.size * 0.25, -particle.size * 0.25);
                    context.lineTo(particle.size, 0);
                    context.lineTo(particle.size * 0.25, particle.size * 0.25);
                    context.lineTo(0, particle.size);
                    context.lineTo(-particle.size * 0.25, particle.size * 0.25);
                    context.lineTo(-particle.size, 0);
                    context.lineTo(-particle.size * 0.25, -particle.size * 0.25);
                    context.closePath();
                    context.fill();
                }
                context.restore();
            }
            if (alive > 0) {
                rafRef.current = window.requestAnimationFrame(draw);
            } else {
                rafRef.current = null;
            }
        };

        if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
        rafRef.current = window.requestAnimationFrame(draw);
    }, []);

    const startBurst = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (!width || !height) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        const context = canvas.getContext('2d');
        if (!context) return;
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
        particlesRef.current = buildParticles(width, height, bar.rarity);
        runParticles();
    }, [bar.rarity, runParticles]);

    // Ménage absolu : timers et boucle rAF au démontage.
    useEffect(() => () => {
        timersRef.current.forEach((id) => window.clearTimeout(id));
        timersRef.current = [];
    }, []);
    useEffect(() => () => stopParticles(), [stopParticles]);

    // Onde de particules : démarre à la révélation, s'arrête en arrière-plan.
    useEffect(() => {
        if (phase !== 'revealed' || prefersReducedMotion) return;
        startBurst();
        const onVisibilityChange = () => {
            if (document.hidden) {
                stopParticles();
            } else if (particlesRef.current.some((particle) => particle.life > 0)) {
                runParticles();
            }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => {
            document.removeEventListener('visibilitychange', onVisibilityChange);
            stopParticles();
        };
    }, [phase, prefersReducedMotion, startBurst, runParticles, stopParticles]);

    // Focus au montage, restauré au démontage.
    useEffect(() => {
        openerRef.current = document.activeElement as HTMLElement | null;
        const timer = window.setTimeout(() => sealRef.current?.focus(), 50);
        return () => {
            window.clearTimeout(timer);
            const opener = openerRef.current;
            openerRef.current = null;
            if (opener?.isConnected) opener.focus();
        };
    }, []);

    // Focus sur l'action principale dès que la carte est révélée.
    useEffect(() => {
        if (phase !== 'revealed') return;
        const timer = window.setTimeout(() => ctaRef.current?.focus(), 60);
        return () => window.clearTimeout(timer);
    }, [phase]);

    // Échap + piège à focus (même modèle que les modales existantes).
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                onClose();
                return;
            }
            if (event.key !== 'Tab') return;
            const panel = panelRef.current;
            if (!panel) return;
            const focusables = Array.from(panel.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            )).filter((element) => element.getClientRects().length > 0);
            if (focusables.length === 0) {
                event.preventDefault();
                panel.focus();
                return;
            }
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            const active = document.activeElement as HTMLElement | null;
            const activeIndex = active ? focusables.indexOf(active) : -1;
            if (activeIndex === -1) {
                event.preventDefault();
                (event.shiftKey ? last : first).focus();
                return;
            }
            if (event.shiftKey && activeIndex === 0) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && activeIndex === focusables.length - 1) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [onClose]);

    const handleOpen = useCallback(() => {
        if (openedRef.current || phase !== 'sealed') return;
        openedRef.current = true;
        unlockAudio();
        if (prefersReducedMotion) {
            setPhase('revealed');
            playSfx('reveal');
            return;
        }
        playSfx('charge');
        setPhase('breaking');
        schedule(() => {
            setPhase('revealed');
            setShaking(true);
            playSfx('reveal');
            schedule(() => setShaking(false), 350);
        }, 400);
    }, [phase, prefersReducedMotion, schedule]);

    const toggleSound = () => {
        const next = toggleSfx();
        setSoundOn(next);
        if (next) playSfx('drop');
    };

    // CTA « Voir mon Bardex » : la carte révélée rétrécit et vole vers le haut
    // pendant que le fond s'estompe, puis on navigue. reduced-motion : fondu court.
    const handleViewBardex = useCallback(() => {
        if (leavingRef.current) return;
        leavingRef.current = true;
        stopParticles();
        setLeaving(true);
        schedule(() => onViewBardex(), motion ? 440 : 160);
    }, [motion, onViewBardex, schedule, stopParticles]);

    const handleTilt = useCallback(
        (event: ReactPointerEvent<HTMLDivElement>) => {
            if (prefersReducedMotion) return;
            const element = cardWrapRef.current;
            if (!element) return;
            const rect = element.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const px = (event.clientX - rect.left) / rect.width - 0.5;
            const py = (event.clientY - rect.top) / rect.height - 0.5;
            const rotateX = clamp(-py * 34, -20, 20);
            const rotateY = clamp(px * 38, -24, 24);
            element.style.transition = 'transform 0.12s ease-out';
            element.style.transform = `rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
            const mx = 50 + rotateY * 1.8;
            const my = 50 - rotateX * 1.8;
            holoRef.current?.style.setProperty('--bardex-mx', `${mx}%`);
            holoRef.current?.style.setProperty('--bardex-my', `${my}%`);
            prismRef.current?.style.setProperty('--bardex-mx', `${mx}%`);
            prismRef.current?.style.setProperty('--bardex-my', `${my}%`);
        },
        [prefersReducedMotion],
    );

    const resetTilt = useCallback(() => {
        const element = cardWrapRef.current;
        if (element) element.style.transform = 'rotateX(0deg) rotateY(0deg)';
    }, []);

    const onSealPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
        swipeStartX.current = event.clientX;
    };
    const onSealPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
        if (swipeStartX.current === null) return;
        if (Math.abs(event.clientX - swipeStartX.current) > 35) {
            swipeStartX.current = null;
            handleOpen();
        }
    };
    const onSealPointerUp = () => {
        swipeStartX.current = null;
    };

    const isRevealed = phase === 'revealed';
    const location = [bar.district, bar.city].filter(Boolean).join(' • ');
    const flavor = bar.flavor_text || bar.concept_title || `${bar.type}${bar.district ? ` à ${bar.district}` : ''}.`;
    const hasPrism = bar.rarity === 'legendary' || bar.rarity === 'epic';

    const soundButton = (
        <button
            type="button"
            onClick={toggleSound}
            aria-pressed={soundOn}
            aria-label={soundOn ? 'Couper le son' : 'Activer le son'}
            className="flex min-h-11 items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-[10px] font-bold text-slate-200 transition hover:bg-white/20"
        >
            <span aria-hidden="true">{soundOn ? '🔊' : '🔇'}</span>
            <span>{soundOn ? 'Son ON' : 'Son OFF'}</span>
        </button>
    );

    const closeButton = (
        <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-sm font-bold text-slate-200 transition hover:bg-white/20"
        >
            ✕
        </button>
    );

    return createPortal(
        <Motion.div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="bardex-unlock-title"
            initial={false}
            animate={{opacity: leaving ? 0 : 1}}
            transition={{duration: motion ? 0.34 : 0.16, delay: leaving && motion ? 0.12 : 0}}
            className={`fixed inset-0 z-[200] min-h-[100lvh] w-full overflow-hidden bg-[#0B1120] text-white ${
                shaking && motion ? 'animate-bardex-screen-shake' : ''
            }`}
        >
            {motion && isRevealed && (
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute left-1/2 top-[44%] h-[680px] w-[680px] animate-bardex-rays-spin opacity-100"
                    style={{
                        backgroundImage: `repeating-conic-gradient(from 0deg, ${RARITY_RAY[bar.rarity]} 0deg 14deg, transparent 14deg 30deg)`,
                        WebkitMaskImage:
                            'radial-gradient(circle, rgba(0,0,0,1) 18%, rgba(0,0,0,0) 70%)',
                        maskImage: 'radial-gradient(circle, rgba(0,0,0,1) 18%, rgba(0,0,0,0) 70%)',
                    }}
                />
            )}

            {motion && (
                <canvas
                    ref={canvasRef}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-20 h-full w-full"
                />
            )}

            {motion && isRevealed && (
                <div className="pointer-events-none absolute inset-0 z-30" aria-hidden="true">
                    <div
                        className="absolute left-1/2 top-[44%] h-[190px] w-[190px] animate-bardex-shockwave rounded-full"
                        style={{border: '6px solid #FBBF24'}}
                    />
                    <div
                        className="absolute inset-0 animate-bardex-flash"
                        style={{
                            backgroundImage:
                                'radial-gradient(circle at 50% 44%, #FFFFFF 0%, #FEF08A 45%, rgba(255, 149, 0, 0) 85%)',
                        }}
                    />
                </div>
            )}

            <div
                className="relative z-[25] mx-auto flex h-[100dvh] w-full max-w-md flex-col px-4"
                style={{
                    paddingTop: 'max(1rem, env(safe-area-inset-top))',
                    paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
                }}
            >
                <div className={`flex min-h-0 flex-1 flex-col ${motion ? '' : 'animate-bardex-fade-in'}`}>
                    {isRevealed ? (
                        <>
                            <div className="flex w-full items-start justify-between gap-2">
                                <span
                                    className={`rounded-full px-2.5 py-0.5 text-[8.5px] font-black uppercase tracking-wider shadow ${RARITY_PILL[bar.rarity]}`}
                                >
                                    ✨ {bar.rarity_label} • {bar.dex_num}
                                </span>
                                <div className="flex items-center gap-1.5">
                                    {soundButton}
                                    {closeButton}
                                </div>
                            </div>

                            <div className="flex flex-col items-center text-center">
                                <h2
                                    id="bardex-unlock-title"
                                    className="mt-1.5 text-2xl leading-none font-black italic uppercase tracking-tight text-white"
                                >
                                    Carte débloquée !
                                </h2>
                                <p className="mt-1 max-w-full truncate text-[10px] font-bold uppercase tracking-widest text-amber-300">
                                    {bar.name}
                                    {bar.district ? ` • ${bar.district}` : ''}
                                </p>
                            </div>

                            <Motion.div
                                initial={false}
                                animate={leaving ? {y: -240, scale: 0.14, opacity: 0} : {y: 0, scale: 1, opacity: 1}}
                                transition={leaving ? {duration: motion ? 0.42 : 0.16, ease: [0.4, 0, 1, 1]} : {duration: 0}}
                                className={`flex flex-1 flex-col items-center justify-center py-2 perspective-[1100px] ${leaving ? 'pointer-events-none' : ''}`}
                            >
                                <div
                                    ref={cardWrapRef}
                                    className={`relative w-[186px] touch-none rounded-[22px] p-[5px] shadow-[0_24px_60px_rgba(0,0,0,0.65)] sm:w-[228px] ${
                                        RARITY_FRAME[bar.rarity]
                                    } ${motion ? `cursor-grab ${settled ? '' : 'animate-bardex-card-reveal'}` : 'animate-bardex-fade-in'}`}
                                    style={{transformStyle: 'preserve-3d'}}
                                    onAnimationEnd={(event) => {
                                        if (event.target === event.currentTarget) setSettled(true);
                                    }}
                                    onPointerMove={handleTilt}
                                    onPointerLeave={resetTilt}
                                    onPointerUp={resetTilt}
                                    onPointerCancel={resetTilt}
                                >
                                    <div className="relative overflow-hidden rounded-[18px]">
                                        <BardexCard bar={bar} captured size="full"/>
                                        {motion && (
                                            <div
                                                aria-hidden="true"
                                                className="bardex-holo-beam animate-bardex-holo-sweep"
                                            />
                                        )}
                                        <div ref={holoRef} className="bardex-holo" aria-hidden="true"/>
                                        {hasPrism && (
                                            <div ref={prismRef} className="bardex-holo-prism" aria-hidden="true"/>
                                        )}
                                    </div>
                                    <div
                                        className={`absolute -top-3 -right-4 z-30 rounded-xl border-2 border-white bg-gradient-to-r px-2.5 py-1 text-[9px] font-black uppercase tracking-wider shadow-xl ${
                                            RARITY_STAMP[bar.rarity]
                                        } ${motion ? 'animate-bardex-stamp-slam' : ''}`}
                                    >
                                        {bar.icon} {bar.rarity_label}
                                    </div>
                                </div>
                            </Motion.div>

                            <div className="space-y-2">
                                <div
                                    className={`rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-center ${
                                        motion ? 'animate-bardex-reward-1' : ''
                                    }`}
                                >
                                    <p className="text-[10.5px] italic leading-snug text-slate-300">« {flavor} »</p>
                                </div>

                                <div className="grid grid-cols-3 gap-1.5">
                                    <div
                                        className={`rounded-2xl border border-amber-400/30 bg-white/10 p-2 text-center ${
                                            motion ? 'animate-bardex-reward-1' : ''
                                        }`}
                                    >
                                        <div className="text-xs font-black text-amber-300">+{reward_pills_awarded} 💊</div>
                                        <div className="mt-0.5 text-[8px] font-bold uppercase text-slate-400">Capsules</div>
                                    </div>
                                    <div
                                        className={`rounded-2xl border border-white/15 bg-white/10 p-2 text-center ${
                                            motion ? 'animate-bardex-reward-2' : ''
                                        }`}
                                    >
                                        <div className="text-xs font-black text-white">🃏 {bar.dex_num}</div>
                                        <div className="mt-0.5 text-[8px] font-bold uppercase text-slate-400">Bardex</div>
                                    </div>
                                    <div
                                        className={`rounded-2xl border border-purple-400/30 bg-white/10 p-2 text-center ${
                                            motion ? 'animate-bardex-reward-3' : ''
                                        }`}
                                    >
                                        <div className="text-xs font-black text-purple-300">{bar.rarity_label}</div>
                                        <div className="mt-0.5 text-[8px] font-bold uppercase text-slate-400">Rareté</div>
                                    </div>
                                </div>

                                <div className={`flex items-center gap-2 pt-0.5 ${motion ? 'animate-bardex-reward-3' : ''}`}>
                                    <button
                                        ref={ctaRef}
                                        type="button"
                                        onClick={handleViewBardex}
                                        disabled={leaving}
                                        className="min-h-12 flex-1 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg shadow-orange-500/30 transition active:scale-95 hover:from-amber-300 hover:to-orange-400 disabled:opacity-80"
                                    >
                                        Voir mon Bardex
                                    </button>
                                    <button
                                        type="button"
                                        onClick={onClose}
                                        className="min-h-12 rounded-2xl border border-white/15 bg-white/10 px-4 text-xs font-extrabold text-white transition active:scale-95 hover:bg-white/20"
                                    >
                                        Fermer
                                    </button>
                                </div>
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="flex w-full items-start justify-between gap-2">
                                <span className="rounded-full border border-emerald-400/35 bg-emerald-500/20 px-2.5 py-1 text-[9px] font-black uppercase tracking-wider text-emerald-300">
                                    ✓ BeerCall validé
                                </span>
                                <div className="flex items-center gap-1.5">
                                    {soundButton}
                                    {closeButton}
                                </div>
                            </div>

                            <div className="flex flex-col items-center text-center">
                                {location && (
                                    <div className="mt-2 text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-400">
                                        📍 {location}
                                    </div>
                                )}
                                <h2
                                    id="bardex-unlock-title"
                                    className="mt-0.5 text-3xl leading-tight font-black italic uppercase tracking-tight text-white"
                                >
                                    Nouveau bar détecté !
                                </h2>
                                <p className="mt-0.5 text-[11px] font-semibold text-slate-400">
                                    Une nouvelle carte pour ton Bardex.
                                </p>
                            </div>

                            <div className="flex flex-1 flex-col items-center justify-center py-2 perspective-[1100px]">
                                <button
                                    ref={sealRef}
                                    type="button"
                                    onClick={handleOpen}
                                    onPointerDown={onSealPointerDown}
                                    onPointerMove={onSealPointerMove}
                                    onPointerUp={onSealPointerUp}
                                    onPointerCancel={onSealPointerUp}
                                    aria-label={`Ouvrir la carte scellée du bar ${bar.name}`}
                                    className={`relative h-[288px] w-[206px] touch-pan-y rounded-[24px] bg-gradient-to-br from-amber-300 via-orange-500 to-purple-600 p-[6px] shadow-[0_24px_60px_rgba(245,158,11,0.35)] select-none transition sm:h-[332px] sm:w-[238px] ${
                                        motion && phase === 'breaking'
                                            ? 'animate-bardex-seal-shake'
                                            : motion
                                                ? 'animate-bardex-sealed-drop'
                                                : ''
                                    }`}
                                >
                                    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[19px] border border-white/15 bg-[#101827] p-4">
                                        <div
                                            aria-hidden="true"
                                            className="absolute inset-0 opacity-20"
                                            style={{
                                                backgroundImage: 'radial-gradient(#FBBF24 1px, transparent 1px)',
                                                backgroundSize: '14px 14px',
                                            }}
                                        />

                                        <div className="relative z-10 flex items-center justify-between">
                                            <span className="rounded-md border border-amber-400/40 bg-amber-400/20 px-2 py-0.5 text-[8.5px] font-black uppercase tracking-wider text-amber-300">
                                                Carte scellée
                                            </span>
                                            <span className="text-[10px] font-black text-slate-400">{bar.dex_num}</span>
                                        </div>

                                        <div className="relative z-10 my-auto flex flex-col items-center justify-center">
                                            <div className="absolute inset-x-[-16px] top-1/2 -translate-y-1/2 border-t-2 border-dashed border-amber-400/55"/>
                                            <div
                                                className={`flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-orange-600 p-1 shadow-xl ${
                                                    motion ? 'animate-bardex-seal-pulse' : ''
                                                }`}
                                            >
                                                <div className="flex h-full w-full flex-col items-center justify-center rounded-full border-2 border-amber-300/70 bg-slate-950/90">
                                                    <span aria-hidden="true" className="text-2xl leading-none">🍺</span>
                                                    <span className="mt-1 text-[7px] font-black uppercase tracking-widest text-amber-300">
                                                        Briser
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="relative z-10 text-center">
                                            <div className="text-lg font-black italic tracking-widest text-white">???</div>
                                            <div className="mt-0.5 text-[9.5px] font-bold text-slate-400">
                                                +{reward_pills_awarded} 💊 à la capture
                                            </div>
                                        </div>
                                    </div>
                                </button>
                            </div>

                            <div className="flex flex-col items-center pb-1">
                                <button
                                    type="button"
                                    onClick={handleOpen}
                                    disabled={phase === 'breaking'}
                                    className="flex min-h-12 items-center gap-2 rounded-full border border-amber-400/40 bg-white/10 px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-amber-300 backdrop-blur-none transition active:scale-95 hover:bg-white/15 disabled:opacity-60"
                                >
                                    <span>👆 Tape ou glisse sur le sceau</span>
                                    <span aria-hidden="true" className={motion ? 'animate-bardex-swipe-hint' : ''}>→</span>
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </Motion.div>,
        document.body,
    );
}
