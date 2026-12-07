import React, { Suspense, useEffect, useState } from 'react';
import Navbar from '../components/UI/Navbar';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Check, Copy, Key, BellRing, Trophy } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useDashboard } from '../hooks/useDashboard';
import { MapSection } from '../components/Dashboard/MapSection';
import { Timeline } from '../components/Dashboard/Timeline';
import { isAxiosError } from 'axios';
import { useDashboardActive } from '../lib/dashboardActivity';
import { useMemberLocations } from '../hooks/useMemberLocations';
import { useLocationSync } from '../hooks/useLocationSync';
import { toSnapPeople } from '../map/snap/toSnapPeople';
import { recoverableImport } from '../lib/chunkRecovery';
import { toast } from '../store/useToastStore';
// Installe tôt l'écoute du toucher « Mondes » pour mesurer depuis le doigt.
import '../worlds/firstOpenMeasurement';
import { WorldPreparationBadge } from 'virtual:world-probe';
import { useScreenEdgeColors } from '../lib/screenEdgeColors';
import { getRecapOpening } from '../lib/recapOpening';
import RecapBanner from '../components/Recap/RecapBanner';

const GameScreen = React.lazy(recoverableImport(() => import('./GameScreen'), 'GameScreen'));
const CreateSquadModal = React.lazy(recoverableImport(() => import('../components/Modals/CreateSquadModal'), 'CreateSquadModal'));
const CreateBeerCallModal = React.lazy(recoverableImport(() => import('../components/Modals/CreateBeerCallModal'), 'CreateBeerCallModal'));
const JoinSquadModal = React.lazy(recoverableImport(() => import('../components/Modals/JoinSquadModal'), 'JoinSquadModal'));
const RespondBeerCallModal = React.lazy(recoverableImport(() => import('../components/Modals/RespondBeerCallModal'), 'RespondBeerCallModal'));
const SelectWorldModal = React.lazy(recoverableImport(() => import('../components/Modals/SelectWorldModal'), 'SelectWorldModal'));
const ScheduleAperoModal = React.lazy(recoverableImport(() => import('../components/Modals/ScheduleAperoModal'), 'ScheduleAperoModal'));

export default function Dashboard() {
    const routeActive = useDashboardActive();
    const { fileInputRef, mapRef, ...dashboard } = useDashboard();
    const memberLocations = useMemberLocations(dashboard.id, routeActive);
    useLocationSync(routeActive);
    const squadErrorStatus = isAxiosError(dashboard.squadError) ? dashboard.squadError.response?.status : undefined;
    const squadErrorMessage = squadErrorStatus === 403 ? 'Accès à cette squad refusé'
        : squadErrorStatus === 404 ? 'Squad introuvable' : 'Squad indisponible';
    // Préparation au repos : l'apéro affiché sur la carte (actif, sinon le premier passé).
    const preparationBeerCallId = dashboard.squadDetails?.active_beer_call?.[0]?.id
        ?? dashboard.squadDetails?.past_beer_calls?.[0]?.id
        ?? null;
    const { navigate, setIsWorldsModalOpen } = dashboard;
    const [worldsRequest, setWorldsRequest] = useState<{tab: 'bar' | 'piscine' | 'dodo'; seq: number}>({tab: 'bar', seq: 0});
    const squadDetails = dashboard.squadDetails;
    // Récap annuel : entrée compacte dans la carte d'identité en décembre (N) /
    // janvier (N−1), et accès « Classements {année} » dans la même rangée.
    // Proxy assumé : `stats.aperos_joined` est un cumul de vie, sans endpoint
    // annuel ici ; une année sans apéro retombe sur l'écran vide du récap.
    const recapOpening = getRecapOpening();
    const recapUserId = dashboard.profile?.id ?? null;
    const canPromptRecap = recapUserId !== null && (dashboard.profile?.stats.aperos_joined ?? 0) > 0;

    // Deeplink de notification de réaction (excuse Piscine) : n'ouvre que si
    // la squad chargée correspond à la route et si l'apéro appartient à la squad.
    useEffect(() => {
        const timer = window.setTimeout(() => {
            if (!squadDetails || String(squadDetails.id) !== String(dashboard.id)) return;
            const params = new URLSearchParams(window.location.search);
            if (params.get('world') !== 'piscine') return;
            const aperoRef = params.get('apero') || '';
            const participant = params.get('participant') || '';
            if (!/^bc_[1-9][0-9]*$/.test(aperoRef) || !/^[0-9]+$/.test(participant)) {
                toast.error('Lien invalide', 'Ce lien de réaction est incomplet.');
                window.history.replaceState(window.history.state, '', window.location.pathname + window.location.hash);
                return;
            }
            const calls = [
                ...(squadDetails.active_beer_call || []),
                ...(squadDetails.past_beer_calls || []),
            ];
            const call = calls.find((item) => item.id === aperoRef);
            if (!call) {
                toast.error('Contenu indisponible', "Cet apéro n'est plus accessible.");
                window.history.replaceState(window.history.state, '', window.location.pathname + window.location.hash);
                return;
            }
            setWorldsRequest({tab: 'piscine', seq: Date.now()});
            setIsWorldsModalOpen(call.id);
            const url = new URL(window.location.href);
            url.searchParams.delete('world');
            url.searchParams.delete('apero');
            url.searchParams.delete('participant');
            window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
        }, 0);
        return () => window.clearTimeout(timer);
    }, [squadDetails, dashboard.id, setIsWorldsModalOpen]);

    // Bords des PWA iOS : la carte peint le haut (theme clair ou nuit), la
    // navbar blanche le bas. Deux entrées distinctes : l'écran de jeu sombre
    // garde le dessus pendant sa sortie animée, sans réordonner la pile.
    // Haut « caméléon » : teinte dominante mesurée de la carte positron (#e4e4e4)
    // ou du voile d'accueil blanc/70 quand aucune squad n'est ouverte (#f8f8f8).
    // Nuit sans squad : voile blanc/70 sur la carte sombre, mesuré #b8b8b8 sur iPhone.
    const dashboardTop = dashboard.id
        ? (dashboard.isNightMode ? '#0e0e0e' : '#e4e4e4')
        : (dashboard.isNightMode ? '#b8b8b8' : '#f8f8f8');
    useScreenEdgeColors({top: dashboardTop, bottom: '#ffffff'}, routeActive);
    useScreenEdgeColors(
        {top: '#030712', bottom: '#030712'},
        routeActive && dashboard.isGameScreenOpen,
    );

    // 8i — toucher un avatar ferme les mondes puis ouvre sa fiche, comme le
    // faisait l'ancien BarWorld. Le Canvas persistant n'est pas démonté.
    const handleSelectWorldUser = React.useCallback((userId: string) => {
        setIsWorldsModalOpen(null);
        navigate(`/profile/${userId}`);
    }, [navigate, setIsWorldsModalOpen]);

    const people = React.useMemo(() => toSnapPeople({
        members: memberLocations.data ?? [],
        self: dashboard.profile
            ? {
                id: dashboard.profile.id,
                username: dashboard.profile.username,
                avatar_sprites: dashboard.profile.avatar_sprites,
            }
            : null,
        selfLocation: {
            userLocation: dashboard.userLocation ?? null,
            acquiredAt: dashboard.acquiredAt ?? null,
            hasSessionFix: Boolean(dashboard.hasSessionFix),
            locationStatus: dashboard.locationStatus ?? 'idle',
        },
    }), [
        memberLocations.data,
        dashboard.profile,
        dashboard.userLocation,
        dashboard.acquiredAt,
        dashboard.hasSessionFix,
        dashboard.locationStatus,
    ]);

    const shareStatus = memberLocations.isError
        ? 'Positions des membres indisponibles'
        : dashboard.hasSessionFix && dashboard.userLocation
            ? 'Position partagée avec la squad'
            : dashboard.userLocation && dashboard.acquiredAt
                ? `Dernière position partagée — ${new Date(dashboard.acquiredAt).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}`
                : memberLocations.isLoading
                    ? 'Chargement des positions…'
                    : null;

    return (
        <div className="h-full w-full relative flex flex-col bg-[#f8fafc] overflow-hidden font-sans">
            {/* 🎮 1. L'ÉCRAN DE JEU */}
            <AnimatePresence>
                {dashboard.isGameScreenOpen && dashboard.currentAperoId && (
                    <motion.div
                        initial={{opacity: 0, y: "100%"}} animate={{opacity: 1, y: 0}} exit={{opacity: 0, y: "100%"}}
                        transition={{type: "spring", damping: 25, stiffness: 200}}
                        className="fixed inset-x-0 top-0 h-[calc(100dvh+env(safe-area-inset-top,0px))] z-[100] bg-gray-950"
                    >
                        <Suspense fallback={<div className="flex h-full items-center justify-center text-white"><div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-beer"></div></div>}>
                            <GameScreen aperoIdProp={dashboard.currentAperoId}/>
                        </Suspense>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* 🌍 2. LE RESTE DU DASHBOARD (Carte, timeline, modals...) */}
            <div className={`w-full h-full relative ${dashboard.isGameScreenOpen ? 'hidden' : ''}`}>
                {/* PILE HAUTE : identité d'abord, bannière push ensuite, jamais superposées */}
                <div className="absolute top-[calc(8px_+_var(--app-top-inset))] inset-x-0 px-4 z-50 flex flex-col items-center gap-2 pointer-events-none">
                    {dashboard.id && (
                        <div data-dashboard-identity
                             className="pointer-events-auto w-fit max-w-[calc(100vw_-_32px)] bg-white text-gray-900 px-4 py-3 rounded-[2rem] shadow-xl border-2 flex flex-col items-center text-center gap-2 transition-all"
                             style={{borderColor: dashboard.squadDetails?.color ? `${dashboard.squadDetails.color}40` : 'rgba(217, 119, 6, 0.25)'}}>
                            <div className="w-full min-w-0">
                                {dashboard.squadDetails && (
                                    <h2 className="min-w-0 line-clamp-2 break-words font-black tracking-widest uppercase italic text-xl leading-none"
                                        style={{color: dashboard.squadDetails?.color || '#D97706'}}>
                                        {dashboard.squadDetails.name}
                                    </h2>
                                )}
                                {!dashboard.squadDetails && dashboard.isSquadPending && (
                                    <p role="status" className="text-sm font-bold text-gray-900">Chargement de la squad…</p>
                                )}
                                {dashboard.isSquadError && (
                                    <div role="alert" className="max-w-[calc(100vw_-_80px)] text-xs text-gray-900 text-center">
                                        <p>{dashboard.squadDetails ? 'Actualisation impossible — dernières données affichées' : squadErrorMessage}</p>
                                        <button onClick={() => dashboard.refetchSquad()} className="mt-1 min-h-11 underline font-bold">Réessayer</button>
                                    </div>
                                )}
                            </div>
                            {(dashboard.squadDetails?.invite_code || dashboard.squadDetails || (recapUserId !== null && recapOpening.isOpen && canPromptRecap)) && (
                                <div className="flex flex-wrap items-center justify-center gap-2">
                                    {dashboard.squadDetails?.invite_code && (
                                        <button onClick={dashboard.handleCopyCode}
                                                aria-label={dashboard.squadDetails.invite_code}
                                                className="shrink-0 flex min-h-11 items-center gap-2 bg-gray-100 hover:bg-gray-200 px-2 rounded-full transition-all group active:scale-95"
                                                title="Copier le code">
                                            <Key size={12} style={{color: dashboard.squadDetails?.color || '#D97706'}}/>
                                            <span className="font-black tracking-[0.25em] text-gray-700 text-xs pt-[2px]">{dashboard.squadDetails.invite_code}</span>
                                            {dashboard.copied ? <Check size={14} className="text-green-500 animate-in zoom-in duration-300"/> :
                                                <Copy size={12} className="text-gray-400 group-hover:text-gray-700 transition-colors"/>}
                                        </button>
                                    )}
                                    {dashboard.squadDetails && (
                                        <button type="button" data-squad-recap-link
                                                onClick={() => dashboard.navigate(`/recap/squad/${dashboard.id}?year=${recapOpening.year}`)}
                                                aria-label={`Classements de la squad ${recapOpening.year}`}
                                                className="shrink-0 flex h-11 w-11 items-center justify-center bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-full text-amber-800 transition-all active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-beer"
                                                title={`Classements de la squad ${recapOpening.year}`}>
                                            <Trophy size={16} aria-hidden="true"/>
                                        </button>
                                    )}
                                    {recapUserId !== null && recapOpening.isOpen && canPromptRecap && (
                                        <RecapBanner
                                            key={`${recapUserId}:${recapOpening.year}`}
                                            userId={recapUserId}
                                            year={recapOpening.year}
                                            onOpen={() => dashboard.navigate('/recap')}
                                        />
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {!dashboard.id && recapUserId !== null && recapOpening.isOpen && canPromptRecap && (
                        <RecapBanner
                            key={`${recapUserId}:${recapOpening.year}`}
                            userId={recapUserId}
                            year={recapOpening.year}
                            onOpen={() => dashboard.navigate('/recap')}
                        />
                    )}

                    {dashboard.showPushBanner && (
                        <div data-push-banner
                             className="pointer-events-auto self-start w-full max-w-[calc(100vw_-_96px)] bg-gray-900 text-white p-3 rounded-2xl flex flex-wrap items-center justify-between gap-2 shadow-xl">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                                <div className="w-9 h-9 shrink-0 bg-beer rounded-full flex items-center justify-center">
                                    <BellRing size={18} className="text-white"/>
                                </div>
                                <div className="flex flex-col min-w-0">
                                    <span className="font-black text-sm uppercase italic leading-tight">Ne rate aucun apéro !</span>
                                    <span className="text-xs text-gray-300 font-bold leading-tight">Active les alertes de la squad.</span>
                                </div>
                            </div>
                            <button onClick={dashboard.handleEnableNotifications}
                                    className="shrink-0 min-h-11 min-w-11 bg-white text-gray-900 px-4 rounded-xl font-black text-xs uppercase tracking-widest active:scale-95">
                                Activer
                            </button>
                        </div>
                    )}

                    {shareStatus && (
                        <div data-location-share role="status" aria-label="Partage de position"
                             className="pointer-events-none bg-white/80 text-gray-600 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider shadow-sm">
                            {shareStatus}
                        </div>
                    )}
                </div>

                <input type="file" aria-label="Photo du Beer Call" accept="image/*" capture="environment" ref={fileInputRef}
                       onChange={dashboard.handlePhotoCapture} className="hidden"/>

                <div className="absolute inset-0 z-0">
                    <div className="w-full h-full relative animate-in fade-in duration-500">
                        {/* OVERLAY ACCUEIL SI PAS DE SQUAD */}
                        {!dashboard.id && (
                            <div className="absolute inset-0 z-[100] flex flex-col items-center justify-center bg-white/70 backdrop-blur-xl transition-opacity duration-300">
                                <h1 className="text-4xl font-black text-gray-900 tracking-tighter italic uppercase text-center">Salut {dashboard.profile?.username || 'Soldat'} !</h1>
                                <p className="mt-4 text-gray-700 font-bold uppercase tracking-widest text-center">Choisis une squad en bas<br/>pour rejoindre la zone</p>
                            </div>
                        )}

                        <MapSection 
                            mapRef={mapRef}
                            userLocation={dashboard.userLocation}
                            canCreateFromLocation={dashboard.canCreateFromLocation}
                            isNightMode={dashboard.isNightMode}
                            isMapReady={dashboard.isMapReady}
                            handleMapLoaded={dashboard.handleMapLoaded}
                            active={true}
                            visible={routeActive}
                            squadDetails={dashboard.squadDetails}
                            profile={dashboard.profile}
                            handleMapPointerDown={dashboard.handleMapPointerDown}
                            cancelLongPress={dashboard.cancelLongPress}
                            handleMapPointerMove={dashboard.handleMapPointerMove}
                            handleManualRecenter={dashboard.handleManualRecenter}
                            handleBeerCallClick={dashboard.handleBeerCallClick}
                            openCamera={dashboard.openCamera}
                            setIsWorldsModalOpen={dashboard.setIsWorldsModalOpen}
                            people={people}
                            onSelectUser={(id) => dashboard.navigate(`/profile/${id}`)}
                        />
                    </div>
                </div>

                <div data-testid="dashboard-bottom-wrapper" className="absolute bottom-0 inset-x-0 flex flex-col pointer-events-none z-[70]">
                    {dashboard.id && dashboard.squadDetails && (
                        <Timeline 
                            key={dashboard.id}
                            squadDetails={dashboard.squadDetails}
                            squadId={dashboard.id}
                            navigate={dashboard.navigate}
                            focusOnLocation={dashboard.focusOnLocation}
                            openCamera={dashboard.openCamera}
                            setSelectedBeerCall={dashboard.setSelectedBeerCall}
                            setIsWorldsModalOpen={dashboard.setIsWorldsModalOpen}
                        />
                    )}
                    <Navbar isNightMode={dashboard.isNightMode} onCreateClick={() => dashboard.setIsSquadModalOpen(true)} onJoinClick={() => dashboard.setIsJoinModalOpen(true)}
                            onLaunchApero={dashboard.openCamera} launchAperoDisabled={!dashboard.id}/>
                </div>
            </div>

            <Suspense fallback={null}>
            {routeActive && dashboard.isSquadModalOpen && <CreateSquadModal isOpen onClose={() => dashboard.setIsSquadModalOpen(false)}/>}
            {routeActive && dashboard.isJoinModalOpen && <JoinSquadModal isOpen onClose={() => dashboard.setIsJoinModalOpen(false)}/>}
            {routeActive && dashboard.photoFile && <CreateBeerCallModal squadId={dashboard.id || ''} photoFile={dashboard.photoFile} location={dashboard.photoLocation}
                                 scheduledApero={dashboard.startingScheduledApero}
                                 onClose={() => {
                                     dashboard.setPhotoFile(null);
                                     dashboard.setPhotoLocation(null);
                                     dashboard.setStartingScheduledApero(null);
                                  }}/>}
            {routeActive && dashboard.selectedBeerCall && <RespondBeerCallModal isOpen onClose={() => dashboard.setSelectedBeerCall(null)}
                                  beerCall={dashboard.selectedBeerCall} squadId={dashboard.id || ''} location={dashboard.userLocation}
                                  hasLiveLocation={dashboard.canCreateFromLocation}/>}
            {routeActive && dashboard.isScheduleModalOpen && <ScheduleAperoModal isOpen onClose={() => dashboard.setIsScheduleModalOpen(false)}
                                squadId={dashboard.id || ''} coordinates={dashboard.scheduleCoordinates}/>}
            {routeActive && (
                <SelectWorldModal isOpen={!!dashboard.isWorldsModalOpen && !dashboard.isGameScreenOpen}
                        onClose={() => dashboard.setIsWorldsModalOpen(null)}
                        requestedTab={worldsRequest}
                                  squadId={dashboard.id || ''} beerCallId={dashboard.isWorldsModalOpen || ''} isActiveApero={!!dashboard.isActiveApero}
                                  preparationBeerCallId={preparationBeerCallId}
                                  onSelectUser={handleSelectWorldUser}/>
            )}
            {routeActive && WorldPreparationBadge && !dashboard.isGameScreenOpen && <WorldPreparationBadge/>}
            </Suspense>
        </div>
    );
}
