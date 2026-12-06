/**
 * P1 — scène Profil alignée sur la PoC validée (7ad2d84).
 *
 * Reprend le contrat de `poc/fluidite/src/profile/ProfileScreen.tsx` :
 * caméra fixe [1.9, 1.55, 3.2] fov 38, lookAt(0, 1.05, 0), fond #101820,
 * éclairage studio 1.5/1.8, avatar à l'échelle 0.01.
 *
 * Seule adaptation : la réservation du contexte passe par le lease de l'app
 * (`useLease`) au lieu de `RendererLifecycle`, et la configuration vient du profil.
 *
 * F17 — interaction : un glissé horizontal fait tourner l'avatar, avec une
 * inertie courte au relâchement. La scène rend déjà chaque frame pour le clip
 * Idle : la rotation n'ajoute qu'une matrice de groupe par frame, aucun draw
 * call, aucun asset, aucun changement de DPR. `touch-action: pan-y` conserve le
 * défilement vertical ; le pointeur n'est capturé qu'au-delà du seuil horizontal.
 * Un appui sans glissement ne déclenche rien.
 */

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Color, type Group } from 'three';

import { RealAvatar } from '../../avatar/glb/RealAvatar';
import { globalLeaseController } from '../../three/lease/leaseController';
import { useLease } from '../../three/lease/useLease';
import { destroyRenderer, trackRenderer } from '../../three/lease/webgl';
import type { AvatarConfig } from '../../types/avatar';

export interface ProfileAvatarSceneProps {
    config: AvatarConfig | null;
    userId?: string | number;
    surface?: 'profile' | 'signup';
    fallback?: React.ReactNode;
    onAnimationsLoaded?: (animations: string[]) => void;
    /** Incrémenté à chaque appui sur une animation ; relance un clip `o`. */
    replayToken?: number;
    /**
     * Rotation au glissé horizontal. Activée par défaut sur la surface Profil,
     * jamais sur l'inscription (l'avatar y sert uniquement d'aperçu).
     */
    interactive?: boolean;
}

/** Seuil horizontal (px) au-delà duquel le geste devient une rotation. */
const HORIZONTAL_THRESHOLD_PX = 8;
const RELEASE_IDLE_MS = 60;
/** Sensibilité : ~1 tour complet pour 630 px de glissement. */
const ROTATION_RADIANS_PER_PX = 0.01;
/** Vitesse angulaire maximale transmise à l'inertie (rad/s). */
const MAX_ANGULAR_SPEED = 4;
/** Amortissement de l'inertie (s⁻¹) : quasi immobile après ~1 s. */
const INERTIA_DAMPING = 5;
/** Vitesse sous laquelle l'inertie est arrêtée (rad/s). */
const MIN_ANGULAR_SPEED = 0.05;
/** Delta de frame borné, comme la boucle d'animation de l'avatar. */
const MAX_FRAME_DELTA = 0.05;

const clamp = (value: number, min: number, max: number) =>
    Math.min(max, Math.max(min, value));

interface AvatarDragState {
    /** Angle cumulé appliqué au groupe de l'avatar. */
    yaw: number;
    /** Vitesse angulaire résiduelle au relâchement (rad/s). */
    velocity: number;
    dragging: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
}

/**
 * Rotation au glissé horizontal. Le geste est capté sur le canvas lui-même pour
 * ne rien ajouter au-dessus de la scène : `touch-action: pan-y` laisse le
 * défilement vertical intact, la capture du pointeur n'intervient qu'après le
 * seuil horizontal, et un appui sans glissement ne déclenche rien.
 */
function AvatarRotationGroup({
    interactive,
    children,
}: {
    interactive: boolean;
    children: React.ReactNode;
}) {
    const groupRef = useRef<Group>(null);
    const dragState = useRef<AvatarDragState>({
        yaw: 0,
        velocity: 0,
        dragging: false,
        pointerId: null,
        startX: 0,
        startY: 0,
        lastX: 0,
        lastTime: 0,
    });
    const reducedMotion = useRef(false);
    const invalidate = useThree((state) => state.invalidate);
    const gl = useThree((state) => state.gl);

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
        const query = window.matchMedia('(prefers-reduced-motion: reduce)');
        const sync = () => {
            reducedMotion.current = query.matches;
        };
        sync();
        query.addEventListener?.('change', sync);
        return () => query.removeEventListener?.('change', sync);
    }, []);

    useEffect(() => {
        if (!interactive) return;
        const canvas = gl.domElement;

        const onPointerDown = (event: PointerEvent) => {
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            const state = dragState.current;
            if (state.pointerId !== null) return;
            state.pointerId = event.pointerId;
            state.startX = event.clientX;
            state.startY = event.clientY;
            state.lastX = event.clientX;
            state.lastTime = event.timeStamp;
            state.dragging = false;
            state.velocity = 0;
        };

        const onPointerMove = (event: PointerEvent) => {
            const state = dragState.current;
            if (state.pointerId !== event.pointerId) return;

            const totalX = event.clientX - state.startX;
            const totalY = event.clientY - state.startY;

            if (!state.dragging) {
                const horizontal = Math.abs(totalX) > HORIZONTAL_THRESHOLD_PX
                    && Math.abs(totalX) > Math.abs(totalY);
                if (horizontal) {
                    state.dragging = true;
                    state.lastX = event.clientX;
                    state.lastTime = event.timeStamp;
                    try {
                        canvas.setPointerCapture(event.pointerId);
                    } catch {
                        // Le pointeur a pu être relâché entre le move et la capture.
                    }
                } else if (Math.abs(totalY) > HORIZONTAL_THRESHOLD_PX) {
                    // Geste vertical : on rend la main au défilement de la page.
                    state.pointerId = null;
                }
                return;
            }

            const elapsed = Math.max(event.timeStamp - state.lastTime, 8) / 1000;
            const deltaPx = event.clientX - state.lastX;
            state.yaw += deltaPx * ROTATION_RADIANS_PER_PX;
            state.velocity = clamp(
                (deltaPx * ROTATION_RADIANS_PER_PX) / elapsed,
                -MAX_ANGULAR_SPEED,
                MAX_ANGULAR_SPEED,
            );
            state.lastX = event.clientX;
            state.lastTime = event.timeStamp;
        };

        const onPointerEnd = (event: PointerEvent) => {
            const state = dragState.current;
            if (state.pointerId !== event.pointerId) return;
            if (canvas.hasPointerCapture(event.pointerId)) {
                canvas.releasePointerCapture(event.pointerId);
            }
            state.pointerId = null;
            state.dragging = false;
            // Pas d'inertie en mouvement réduit, ni si le doigt s'est arrêté avant de relâcher.
            if (reducedMotion.current || event.timeStamp - state.lastTime > RELEASE_IDLE_MS) state.velocity = 0;
        };

        canvas.addEventListener('pointerdown', onPointerDown);
        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerup', onPointerEnd);
        window.addEventListener('pointercancel', onPointerEnd);
        return () => {
            canvas.removeEventListener('pointerdown', onPointerDown);
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerEnd);
            window.removeEventListener('pointercancel', onPointerEnd);
        };
    }, [gl, interactive]);

    useFrame((_, delta) => {
        const group = groupRef.current;
        if (!group) return;

        const state = dragState.current;
        const dt = Math.min(delta, MAX_FRAME_DELTA);
        if (!state.dragging && state.velocity !== 0) {
            state.yaw += state.velocity * dt;
            state.velocity *= Math.exp(-INERTIA_DAMPING * dt);
            if (Math.abs(state.velocity) < MIN_ANGULAR_SPEED) state.velocity = 0;
        }
        group.rotation.y = state.yaw;

        // Utile seulement en rendu à la demande ; sans effet visible en continu.
        if (state.dragging || state.velocity !== 0) invalidate();
    });

    return <group ref={groupRef}>{children}</group>;
}

function Camera() {
    const { camera } = useThree();
    useEffect(() => {
        camera.lookAt(0, 1.05, 0);
    }, [camera]);
    return null;
}

export const ProfileAvatarScene: React.FC<ProfileAvatarSceneProps> = ({
    config,
    userId,
    surface = 'profile',
    fallback = null,
    onAnimationsLoaded,
    replayToken,
    interactive = surface === 'profile',
}) => {
    const { granted, token } = useLease(surface);
    const [avatarState, setAvatarState] = useState<'loading' | 'ready' | 'error'>('loading');
    const readyFrames = useRef<number[]>([]);
    const readyScheduled = useRef(false);

    useEffect(() => () => {
        for (const frame of readyFrames.current) cancelAnimationFrame(frame);
        readyFrames.current = [];
    }, []);

    // Le clip est appliqué avant la première image réellement peinte. On attend
    // deux frames avant de retirer le sprite, sinon la zone peut rester blanche
    // une frame (ou plus) malgré un avatar assemblé.
    const scheduleReady = () => {
        if (readyScheduled.current) return;
        readyScheduled.current = true;
        const first = requestAnimationFrame(() => {
            const second = requestAnimationFrame(() => {
                readyFrames.current = [];
                setAvatarState('ready');
            });
            readyFrames.current.push(second);
        });
        readyFrames.current.push(first);
    };

    const handleReadinessChange = (ready: boolean) => {
        if (ready) return;
        for (const frame of readyFrames.current) cancelAnimationFrame(frame);
        readyFrames.current = [];
        readyScheduled.current = false;
        setAvatarState('error');
    };

    if (!config || !granted || !token) {
        return <div className="w-full h-full relative">{fallback}</div>;
    }

    const activeToken = token;
    const fallbackContent = fallback ?? (
        <div role="status" className="px-4 py-2 rounded-full bg-gray-900/85 text-white text-[10px] font-black uppercase tracking-widest">
            {avatarState === 'error' ? 'Avatar 3D indisponible' : 'Chargement de l’avatar…'}
        </div>
    );

    return (
        <div
            className={`w-full h-full relative ${interactive ? 'touch-pan-y cursor-grab active:cursor-grabbing' : ''}`}
        >
            {avatarState !== 'ready' && (
                <div
                    className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none"
                    data-testid="avatar-fallback"
                >
                    {fallbackContent}
                </div>
            )}
            <Canvas
                dpr={[1.5, 1.5]}
                gl={{ antialias: false }}
                camera={{ position: [1.9, 1.55, 3.2], fov: 38 }}
                onCreated={({ gl }) => {
                    trackRenderer(gl);
                    globalLeaseController.attach(activeToken, () => destroyRenderer(gl));
                }}
            >
                <color attach="background" args={[new Color('#f8fafc')]} />
                <hemisphereLight intensity={1.5} />
                <directionalLight position={[3, 5, 4]} intensity={1.8} />
                <Camera />
                <Suspense fallback={null}>
                    <AvatarRotationGroup interactive={interactive}>
                        <RealAvatar
                            config={config}
                            userId={userId}
                            scale={0.01}
                            onAnimationsLoaded={onAnimationsLoaded}
                            replayToken={replayToken}
                            onReadinessChange={handleReadinessChange}
                            onActiveClipChange={scheduleReady}
                        />
                    </AvatarRotationGroup>
                </Suspense>
            </Canvas>
            {avatarState === 'error' && (
                <div
                    role="alert"
                    className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 rounded-full bg-gray-900/90 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white shadow-lg"
                >
                    Avatar 3D indisponible — repli affiché
                </div>
            )}
        </div>
    );
};
