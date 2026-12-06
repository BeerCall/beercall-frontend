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
import {playSfx, unlockAudio} from '../../lib/bardexSfx';
import {useBardexBarStats, useBardexCollection} from '../../hooks/useBardex';
import {useFocusTrap} from '../../hooks/useFocusTrap';
import {useScreenEdgeColors} from '../../lib/screenEdgeColors';
import type {BardexRect} from '../../store/useBardexTransitionStore';

interface BardexUnlockOverlayProps {
    reveal: BardexRevealOut;
    /**
     * La phase « révélée » est atteinte (sceau brisé) : la capture est marquée
     * vue, même si l'utilisateur quitte sans toucher le bouton 🃏.
     */
    onRevealed: () => void;
    /**
     * Action « Ajouter à mon Bardex » : reçoit le rectangle courant de la carte
     * révélée (départ du vol vers l'inspecteur), puis l'hôte navigue.
     */
    onAddToBardex: (from: BardexRect) => void;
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

/** Compteur animé (vitrine `animateCounter`) : 0 → valeur sur 650 ms.
 *  En `prefers-reduced-motion`, la valeur est affichée directement. */
function CountUp({value, run, animate}: {value: number; run: boolean; animate: boolean}) {
    const [display, setDisplay] = useState(animate ? 0 : value);
    useEffect(() => {
        if (!run || !animate) return undefined;
        let frame = 0;
        const start = performance.now();
        const duration = 650;
        const step = (now: number) => {
            const progress = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - progress, 3);
            setDisplay(Math.round(eased * value));
            if (progress < 1) frame = window.requestAnimationFrame(step);
        };
        frame = window.requestAnimationFrame(step);
        return () => window.cancelAnimationFrame(frame);
    }, [value, run, animate]);
    return <>{display}</>;
}

/**
 * Cinématique d'ouverture d'un booster Bardex : sceau → brisure → révélation.
 * R12 : aucune croix ni bouton Son (le son est actif par défaut, déverrouillé
 * au premier geste). R13 : tuiles Capsules / Trophées / Podium, avancement de la
 * ville et bouton icône qui déclenche le vol de la carte vers l'inspecteur.
 * Portée de la vitrine (`_bardex-sandbox/index.html`), adaptée au React :
 * particules canvas plafonnées, DPR ≤ 2, rAF coupé hors écran, reduced-motion.
 */
export default function BardexUnlockOverlay({reveal, onRevealed, onAddToBardex}: BardexUnlockOverlayProps) {
    const {bar, reward_pills_awarded} = reveal;
    const prefersReducedMotion = usePrefersReducedMotion();
    const motion = !prefersReducedMotion;
    // L'overlay plein écran peint ses deux bords (WebKit 301994/313800) en
    // bleu nuit tant qu'il est ouvert.
    useScreenEdgeColors({top: '#0B1120', bottom: '#0B1120'});

    const [phase, setPhase] = useState<Phase>('sealed');
    const [shaking, setShaking] = useState(false);
    const [settled, setSettled] = useState(false);
    const [countsStarted, setCountsStarted] = useState(false);
    // Transition de sortie vers l'onglet Bardex : le fond s'estompe, l'hôte
    // envoie la carte voler vers l'inspecteur.
    const [leaving, setLeaving] = useState(false);
    const leavingRef = useRef(false);

    // Données de la phase révélée : podium de la barre + avancement de la ville.
    const statsQuery = useBardexBarStats(bar.id);
    const collectionQuery = useBardexCollection('me');
    const rank = statsQuery.data?.my_rank ?? null;
    const cityProgress = collectionQuery.data?.cities.find((city) => city.city === bar.city) ?? null;
    const capturedCount = cityProgress?.captured ?? collectionQuery.data?.captured ?? 0;
    const totalCount = cityProgress?.total ?? collectionQuery.data?.total ?? 0;
    const progressPercent = totalCount > 0 ? Math.min(100, Math.round((capturedCount / totalCount) * 100)) : 0;
    const podiumValue =
        rank === 1
            ? '👑 MAIRE'
            : rank !== null && rank > 1 && rank <= 3
                ? '🥈 TOP 3'
                : rank !== null && rank > 3
                    ? `#${rank}`
                    : '—';

    const panelRef = useRef<HTMLDivElement>(null);
    const sealRef = useRef<HTMLButtonElement>(null);
    const ctaRef = useRef<HTMLButtonElement>(null);
    const cardWrapRef = useRef<HTMLDivElement>(null);
    const holoRef = useRef<HTMLDivElement>(null);
    const prismRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const timersRef = useRef<number[]>([]);
    const particlesRef = useRef<Particle[]>([]);
    const rafRef = useRef<number | null>(null);
    const swipeStartX = useRef<number | null>(null);
    const openedRef = useRef(false);
    const revealedNotifiedRef = useRef(false);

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

    // Le sceau brisé suffit : la capture ne sera pas rejouée à la réouverture,
    // même si l'utilisateur ferme l'app avant de toucher le bouton 🃏.
    useEffect(() => {
        if (phase !== 'revealed' || revealedNotifiedRef.current) return;
        revealedNotifiedRef.current = true;
        onRevealed();
    }, [phase, onRevealed]);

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

    const handleOpen = useCallback(() => {
        if (openedRef.current || phase !== 'sealed') return;
        openedRef.current = true;
        unlockAudio();
        if (prefersReducedMotion) {
            setPhase('revealed');
            setCountsStarted(true);
            playSfx('reveal');
            return;
        }
        playSfx('charge');
        setPhase('breaking');
        schedule(() => {
            setPhase('revealed');
            setShaking(true);
            playSfx('reveal');
            schedule(() => setCountsStarted(true), 550);
            schedule(() => setShaking(false), 350);
        }, 400);
    }, [phase, prefersReducedMotion, schedule]);

    // Focus initial, restauration, Échap et boucle de tabulation : piège partagé.
    // Échap suit la même action que la carte (ouverture puis ajout au Bardex).
    useFocusTrap(panelRef, {
        onEscape: phase === 'revealed' ? () => handleAction() : handleOpen,
        initialFocusRef: sealRef,
        initialFocusDelay: 50,
    });

    // Focus sur l'action principale dès que la carte est révélée.
    useEffect(() => {
        if (phase !== 'revealed') return;
        const timer = window.setTimeout(() => ctaRef.current?.focus(), 60);
        return () => window.clearTimeout(timer);
    }, [phase]);

    const handleAction = useCallback(() => {
        if (leavingRef.current) return;
        const element = cardWrapRef.current;
        if (!element) return;
        // Rectangle au repos de la carte révélée : l'animation d'apparition et
        // l'inclinaison en cours fausseraient la mesure du départ du vol. Les
        // styles sont restaurés juste après la lecture synchrone.
        const prevAnimStyle = element.style.animation;
        const prevTransformStyle = element.style.transform;
        element.style.animation = 'none';
        element.style.transform = 'rotateX(0deg) rotateY(0deg)';
        const rect = element.getBoundingClientRect();
        element.style.animation = prevAnimStyle;
        element.style.transform = prevTransformStyle;
        if (!rect.width || !rect.height) return;
        leavingRef.current = true;
        stopParticles();
        setLeaving(true);
        playSfx('drop');
        onAddToBardex({left: rect.left, top: rect.top, width: rect.width, height: rect.height});
    }, [onAddToBardex, stopParticles]);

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
    const trophies = reveal.trophies_awarded ?? 0;

    return createPortal(
        <Motion.div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            // Pas de glisser-déposer natif des illustrations : il annulerait les gestes (pointercancel).
            onDragStart={(event) => event.preventDefault()}
            aria-modal="true"
            aria-labelledby="bardex-unlock-title"
            initial={false}
            animate={{opacity: leaving ? 0 : 1}}
            transition={{duration: motion ? 0.3 : 0.16, ease: 'easeOut'}}
            className={`fixed inset-0 z-[200] w-full overflow-hidden bg-[#0B1120] text-white ${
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

                            <div
                                className={`flex flex-1 flex-col items-center justify-center py-2 perspective-[1100px] ${
                                    leaving ? 'pointer-events-none' : ''
                                }`}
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
                            </div>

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
                                        <div className="text-xs font-black text-amber-300">
                                            +<CountUp value={reward_pills_awarded} run={countsStarted} animate={motion}/> 💊
                                        </div>
                                        <div className="mt-0.5 text-[8px] font-bold uppercase text-slate-400">Capsules</div>
                                    </div>
                                    <div
                                        className={`rounded-2xl border border-white/15 bg-white/10 p-2 text-center ${
                                            motion ? 'animate-bardex-reward-2' : ''
                                        }`}
                                    >
                                        <div className="text-xs font-black text-white">
                                            +<CountUp value={trophies} run={countsStarted} animate={motion}/> 🏆
                                        </div>
                                        <div className="mt-0.5 text-[8px] font-bold uppercase text-slate-400">Trophées</div>
                                    </div>
                                    <div
                                        className={`rounded-2xl border border-purple-400/30 bg-white/10 p-2 text-center ${
                                            motion ? 'animate-bardex-reward-3' : ''
                                        }`}
                                    >
                                        <div className="text-xs font-black text-purple-300">{podiumValue}</div>
                                        <div className="mt-0.5 text-[8px] font-bold uppercase text-slate-400">Podium</div>
                                    </div>
                                </div>

                                <div
                                    className={`flex items-stretch gap-2 ${
                                        motion ? 'animate-bardex-reward-3' : ''
                                    }`}
                                >
                                    <div className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-white/5 px-3 py-2">
                                        <div className="mb-1 flex items-center justify-between gap-2 text-[9.5px] font-extrabold">
                                            <span className="truncate uppercase tracking-wider text-slate-300">
                                                BAR-DEX {bar.city.toUpperCase()}
                                            </span>
                                            <span className="shrink-0 text-amber-300 tabular-nums">
                                                {capturedCount} / {totalCount}
                                            </span>
                                        </div>
                                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                                            <Motion.div
                                                initial={false}
                                                animate={{width: `${countsStarted ? progressPercent : 0}%`}}
                                                transition={{duration: motion ? 1 : 0, ease: 'easeOut'}}
                                                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500"
                                            />
                                        </div>
                                    </div>

                                    <button
                                        ref={ctaRef}
                                        type="button"
                                        onClick={handleAction}
                                        disabled={leaving}
                                        aria-label="Ajouter à mon Bardex"
                                        title="Ajouter à mon Bardex"
                                        className="flex w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-2xl text-slate-950 shadow-lg shadow-orange-500/30 transition active:scale-95 hover:from-amber-300 hover:to-orange-400 disabled:opacity-80"
                                    >
                                        <span aria-hidden="true">🃏</span>
                                    </button>
                                </div>
                            </div>
                        </>
                    ) : (
                        <>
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
