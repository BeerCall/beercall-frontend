import {useMemo, useState, Suspense} from 'react';
import {useParams, useNavigate, useSearchParams} from 'react-router-dom';
import {ChevronLeft, ChevronRight, Check, Medal, Users, BarChart2, Sparkles} from 'lucide-react';
import {useQueryClient} from '@tanstack/react-query';
import {useProfile} from '../hooks/useProfile';
import {useAnimationManifest} from '../hooks/useAnimationManifest';
import {useUserStore} from '../store/useUserStore';
import {api} from '../lib/api';
import { ProfileAvatarScene } from '../components/3D/ProfileAvatarScene';
import { ProfileAvatarFallback } from '../components/Profile/ProfileAvatarFallback';
import VestiairePanel from '../components/Profile/VestiairePanel';
import BardexTab from '../components/Profile/BardexTab';
import {CapsuleIcon, LogoutIcon, TrophyIcon} from '../components/Profile/ProfileStatIcons';
import { useGlbManifest } from '../avatar/glb/useGlbManifest';
import { buildCatalogThumbnailMap } from '../lib/catalogThumbnails';
import { FF_PERF_PANEL } from '../perf/perfPanelGate';
import {motion, AnimatePresence} from 'framer-motion';
import {toast} from "../store/useToastStore.ts";
import type {AvatarConfig} from '../types/avatar';
import {useScreenEdgeColors} from '../lib/screenEdgeColors';
import {defaultRecapYear} from '../lib/recapOpening';

type ProfileView = 'vestiaire' | 'infos' | 'bardex';

export default function Profile() {
    const {id} = useParams();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const logout = useUserStore((state) => state.logout);

    // Fond clair en haut, feuille de contenu blanche collée en bas.
    useScreenEdgeColors({top: '#f8fafc', bottom: '#ffffff'});

    const isOwnProfile = !id || id === 'me';
    const profileId = isOwnProfile ? 'me' : id;
    // Année mise en avant par `/recap` : N en décembre, N−1 le reste de l'année.
    const recapYear = defaultRecapYear();

    const {data: profile, isLoading} = useProfile(profileId);
    const manifestQuery = useGlbManifest();
    const thumbnailUrls = useMemo(
        () => buildCatalogThumbnailMap(manifestQuery.data),
        [manifestQuery.data],
    );

    const [previewOwner, setPreviewOwner] = useState(profile?.id);
    const [previewAvatar, setPreviewAvatar] = useState<AvatarConfig | null>(() => profile?.avatar ?? null);
    if (previewOwner !== profile?.id) {
        setPreviewOwner(profile?.id);
        setPreviewAvatar(profile?.avatar ?? null);
    }
    const [isSaving, setIsSaving] = useState(false);

    // Onglets du profil : l'URL porte l'onglet courant (`?tab=bardex` depuis l'animation).
    const [searchParams, setSearchParams] = useSearchParams();
    const tabParam = searchParams.get('tab');
    const activeView: ProfileView =
        tabParam === 'bardex'
            ? 'bardex'
            : tabParam === 'infos'
                ? 'infos'
                : isOwnProfile
                    ? 'vestiaire'
                    : 'infos';

    const setActiveView = (view: ProfileView) => {
        const next = new URLSearchParams(searchParams);
        next.set('tab', view);
        setSearchParams(next, {replace: true});
    };

    const profileTabs: Array<{id: ProfileView; label: string}> = isOwnProfile
        ? [
            {id: 'vestiaire', label: 'Vestiaire'},
            {id: 'infos', label: 'Trophées'},
            {id: 'bardex', label: 'Bardex'},
        ]
        : [
            {id: 'infos', label: 'Trophées'},
            {id: 'bardex', label: 'Bardex'},
        ];
    const activeTabLabel = profileTabs.find((tab) => tab.id === activeView)?.label ?? '';

    // Le catalogue vient du manifeste v2, jamais du callback de la scène 3D :
    // il reste rempli même quand l'avatar est en repli sprite (lease WebGL).
    const {clips: availableAnimations} = useAnimationManifest();
    const [animationReplay, setAnimationReplay] = useState(0);

    const [purchaseIntent, setPurchaseIntent] = useState<{
        itemId: string,
        price: number,
        itemName: string
    } | null>(null);

    const handleBuyItem = (itemId: string, price: number, itemName: string) => {
        if (!isOwnProfile || !profile) return;
        if (profile.caps < price) {
            toast.error("Fonds insuffisants", "Pas assez de capsules, retourne picoler ! 🍻");
            return;
        }
        setPurchaseIntent({itemId, price, itemName});
    };

    const confirmPurchase = async () => {
        if (!purchaseIntent) return;
        setIsSaving(true);
        try {
            await api.post('/auth/buy/', {item_id: purchaseIntent.itemId});
            queryClient.invalidateQueries({queryKey: ['profile', profileId]});
            toast.success("Achat validé", `Félicitations ! "${purchaseIntent.itemName}" acheté. 🛍️`);
        } catch {
            toast.error("Erreur", "Le serveur est sûrement ivre.");
        } finally {
            setIsSaving(false);
            setPurchaseIntent(null);
        }
    };

    const handleSaveOutfit = async (): Promise<boolean> => {
        if (!isOwnProfile || !previewAvatar) return false;
        setIsSaving(true);
        try {
            await api.put('/auth/equip/', previewAvatar);
            queryClient.invalidateQueries({queryKey: ['profile']});
            queryClient.invalidateQueries({queryKey: ['connections']});
            queryClient.invalidateQueries({queryKey: ['member-locations']});
            toast.success("Succès", "Tenue sauvegardée avec succès ! ✨");
            return true;
        } catch {
            toast.error("Erreur", "Erreur lors de la sauvegarde.");
            return false;
        } finally {
            setIsSaving(false);
        }
    };

    if (isLoading || !profile || !previewAvatar) return (
        <div className="h-full flex flex-col items-center justify-center bg-[#f8fafc]">
            <div className="w-12 h-12 border-4 border-beer border-t-transparent rounded-full animate-spin"></div>
        </div>
    );

    const tabsSelector = (
        <div
            role="group"
            aria-label="Sections du profil"
            className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 bg-gray-200/80 backdrop-blur-md p-1 rounded-full flex shadow-sm border border-white/50 pointer-events-auto max-w-[calc(100%-1rem)]">
            {profileTabs.map(tab => {
                const selected = activeView === tab.id;
                return (
                    <button
                        key={tab.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setActiveView(tab.id)}
                        className={`px-4 sm:px-5 py-2 rounded-full text-[10px] font-black uppercase tracking-widest transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-beer ${selected ? 'bg-white text-beer shadow-sm' : 'text-gray-500 hover:text-gray-800'}`}
                    >
                        {tab.label}
                    </button>
                );
            })}
        </div>
    );

    return (
        <div className="h-full w-full bg-[#f8fafc] flex flex-col relative overflow-hidden">

            <AnimatePresence>
                {purchaseIntent && (
                    <>
                        <motion.div initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}
                                    className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100]"
                                    onClick={() => setPurchaseIntent(null)}/>
                        <motion.div initial={{scale: 0.9, opacity: 0, y: "50%", x: "-50%"}}
                                    animate={{scale: 1, opacity: 1, y: "-50%", x: "-50%"}}
                                    exit={{scale: 0.9, opacity: 0, y: "50%", x: "-50%"}}
                                    className="fixed top-1/2 left-1/2 w-[85%] max-w-sm bg-white rounded-3xl p-6 z-[101] shadow-2xl flex flex-col items-center text-center">
                            <div
                                className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center text-amber-500 mb-4 shadow-inner">
                                <span className="text-2xl">💊</span></div>
                            <h3 className="text-xl font-black text-gray-900 uppercase italic tracking-tighter mb-2">Confirmation</h3>
                            <p className="text-sm font-bold text-gray-500 mb-6">Acheter <span
                                className="text-gray-900">"{purchaseIntent.itemName}"</span> pour <span
                                className="text-amber-500">{purchaseIntent.price} CAPS</span> ?</p>
                            <div className="flex gap-3 w-full">
                                <button onClick={() => setPurchaseIntent(null)}
                                        className="flex-1 bg-gray-100 text-gray-500 p-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-gray-200 transition-colors">Annuler
                                </button>
                                <button onClick={confirmPurchase} disabled={isSaving}
                                        className="flex-1 bg-beer text-white p-4 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-beer/30 active:scale-95 transition-transform flex justify-center items-center gap-2 disabled:opacity-50">{isSaving ? '...' : 'Acheter'}
                                    <Check size={16}/></button>
                            </div>
                        </motion.div>
                    </>
                )}
            </AnimatePresence>

            <div
                className="absolute top-[var(--app-top-inset)] left-0 right-0 z-20 px-4 py-3 flex justify-between items-start pointer-events-none">

                <button onClick={() => navigate(-1)} aria-label="Retour"
                        className="w-11 h-11 bg-white rounded-full flex items-center justify-center shadow-sm border border-gray-100 text-gray-700 pointer-events-auto hover:scale-105 active:scale-95 transition-all shrink-0">
                    <ChevronLeft size={20} strokeWidth={2.5}/>
                </button>

                <div className="flex flex-col items-center flex-1 min-w-0 px-3 pointer-events-none">
                    <span
                        className="bg-[#fef9c3] text-[#a16207] px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-wider shadow-sm mb-1 leading-none whitespace-nowrap">
                        {profile.title}
                    </span>
                    <h1 className="text-xl sm:text-2xl font-black text-slate-900 uppercase italic tracking-tight truncate w-full text-center leading-none">
                        {profile.username}
                    </h1>

                    {/* 🏆 Score + 💊 Capsules : une seule pastille centrée sous le pseudo */}
                    <div data-testid="profile-stats"
                         className="mt-3 flex items-center gap-3 bg-white px-4 py-1.5 rounded-full shadow-sm border border-gray-100 pointer-events-auto">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[#b47a18]">
                            <TrophyIcon/>
                            <span className="leading-none pt-px">{profile.score}</span>
                        </div>
                        <div className="w-px h-3 bg-gray-200"/>
                        <div className="flex items-center gap-1.5 text-xs font-bold text-gray-700">
                            <CapsuleIcon/>
                            <span className="leading-none pt-px">{profile.caps}</span>
                        </div>
                    </div>
                </div>

                <div className="flex justify-end min-w-[44px] shrink-0">
                    {isOwnProfile && (
                        <button type="button" onClick={logout} aria-label="Se déconnecter"
                                className="pointer-events-auto w-11 h-11 inline-flex items-center justify-center rounded-full bg-white shadow-sm border border-gray-100 text-gray-500 hover:text-gray-900 hover:scale-105 active:scale-95 transition-all">
                            <LogoutIcon className="w-5 h-5 ml-1"/>
                        </button>
                    )}
                </div>
            </div>


            <div
                className="flex-1 flex flex-col h-full overflow-hidden animate-in slide-in-from-right duration-500">
                {activeView === 'bardex' ? (
                    <BardexTab
                        userRef={profileId}
                        isOwnProfile={isOwnProfile}
                        tabsSelector={tabsSelector}
                    />
                ) : (
                <>
                <div className="h-[50vh] w-full pt-[calc(112px_+_var(--app-top-inset))] pb-14 relative shrink-0">

                    {/* Sélecteur segmenté : 3 sections pour soi, Trophées + Bardex pour autrui. */}
                    {tabsSelector}

                    <Suspense fallback={<div className="flex h-full items-center justify-center bg-gray-50"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-beer"></div></div>}>
                        <ProfileAvatarScene
                            key={profile.id}
                            config={previewAvatar}
                            userId={profile.id}
                            replayToken={animationReplay}
                            fallback={
                                <ProfileAvatarFallback
                                    sprites={profile.avatar_sprites}
                                    username={profile.username}
                                />
                            }
                        />
                    </Suspense>
                </div>

                {/* Contenu de la section courante. */}
                <div
                    role="region"
                    aria-label={`Contenu de la section ${activeTabLabel}`}
                    className="flex-1 min-h-0 flex flex-col"
                >
                {isOwnProfile && activeView === 'vestiaire' ? (
                    <VestiairePanel
                        shopItems={profile.shop_items || []}
                        avatarConfig={previewAvatar}
                        setAvatarConfig={setPreviewAvatar}
                        gender={profile.avatar.gender}
                        badges={profile.unlocked_badges}
                        onBuy={handleBuyItem}
                        onEquipAndSave={handleSaveOutfit}
                        isSubmitting={isSaving}
                        readonly={false}
                        availableAnimations={availableAnimations}
                        thumbnailUrls={thumbnailUrls}
                        onAnimationSelected={() => setAnimationReplay(token => token + 1)}
                    />
                ) : (
                    <div
                        className="flex-1 min-h-0 bg-white rounded-t-[3rem] shadow-[0_-20px_50px_rgba(0,0,0,0.1)] flex flex-col overflow-hidden z-20 relative">
                        <div className="flex-1 overflow-y-auto space-y-8 hide-scrollbar p-8 pb-10">
                            <div>
                                {/* 🚀 TEXTE DYNAMIQUE (Mes Squads vs Ses Squads) */}
                                <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
                                    <Users size={14}/> {isOwnProfile ? 'Mes Squads' : 'Ses Squads'}
                                </h3>
                                <div className="flex flex-wrap gap-3">
                                    {profile.squads?.map(squad => (
                                        <div key={squad.id}
                                             className="flex items-center gap-2 px-4 py-2 rounded-2xl border-2 border-gray-100 bg-gray-50">
                                            <span className="text-lg">🍻</span><span
                                            className="font-black text-gray-700 uppercase italic tracking-tighter text-sm">{squad.name}</span>
                                        </div>
                                    ))}
                                    {(!profile.squads || profile.squads.length === 0) &&
                                        <p className="text-xs font-bold text-gray-300 italic uppercase">Aucune squad
                                            rejointe</p>}
                                </div>
                            </div>

                            {isOwnProfile && profile.stats.aperos_joined > 0 && (
                                <div>
                                    <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
                                        <Sparkles size={14}/> Récap annuel
                                    </h3>
                                    <button type="button" data-recap-profile-entry
                                            onClick={() => navigate('/recap')}
                                            className="w-full min-h-11 bg-gradient-to-br from-amber-100 to-amber-50 p-4 rounded-2xl border-2 border-amber-200 flex items-center gap-4 shadow-sm text-left transition-[transform,border-color] hover:border-amber-300 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-beer">
                                        <div className="w-11 h-11 shrink-0 bg-gradient-to-br from-amber-400 to-orange-500 rounded-2xl flex items-center justify-center text-xl shadow-inner"
                                             aria-hidden="true">🍻</div>
                                        <div className="min-w-0 flex-1">
                                            <span className="block font-black text-amber-900 uppercase italic tracking-tighter text-sm leading-tight">
                                                Mon récap {recapYear}
                                            </span>
                                            <span className="block text-[10px] font-bold text-amber-800 mt-0.5 uppercase tracking-wide">
                                                Tes stories de l'année
                                            </span>
                                        </div>
                                        <ChevronRight size={18} className="shrink-0 text-amber-500" aria-hidden="true"/>
                                    </button>
                                </div>
                            )}

                            <div>
                                <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
                                    <BarChart2 size={14}/> Statistiques
                                </h3>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                                    <div
                                        className="bg-gray-50 rounded-2xl p-3 border-2 border-gray-100 flex flex-col items-center text-center">
                                        <span className="text-2xl mb-1">👑</span>
                                        <span className="text-xl font-black text-gray-900">{profile.stats.aperos_created}</span>
                                        <span className="text-[9px] font-bold text-gray-400 uppercase tracking-widest">Créés</span>
                                    </div>
                                    <div
                                        className="bg-blue-50 rounded-2xl p-3 border-2 border-blue-100 flex flex-col items-center text-center">
                                        <span className="text-2xl mb-1">🍻</span>
                                        <span className="text-xl font-black text-blue-900">{profile.stats.aperos_joined}</span>
                                        <span className="text-[9px] font-bold text-blue-400 uppercase tracking-widest">Rejoints</span>
                                    </div>
                                    <div
                                        className="bg-purple-50 rounded-2xl p-3 border-2 border-purple-100 flex flex-col items-center text-center">
                                        <span className="text-2xl mb-1">👻</span>
                                        <span className="text-xl font-black text-purple-900">{profile.stats.aperos_declined}</span>
                                        <span className="text-[9px] font-bold text-purple-400 uppercase tracking-widest">Esquivés</span>
                                    </div>
                                    <div
                                        className="bg-orange-50 rounded-2xl p-3 border-2 border-orange-100 flex flex-col items-center text-center">
                                        <span className="text-2xl mb-1">😴</span>
                                        <span className="text-xl font-black text-orange-900">{profile.stats.aperos_missed}</span>
                                        <span className="text-[9px] font-bold text-orange-400 uppercase tracking-widest">Ratés</span>
                                    </div>
                                    <div
                                        className="bg-red-50 rounded-2xl p-3 border-2 border-red-100 flex flex-col items-center text-center">
                                        <span className="text-2xl mb-1">🚨</span>
                                        <span className="text-xl font-black text-red-900">{profile.stats.fraud_count}</span>
                                        <span className="text-[9px] font-bold text-red-400 uppercase tracking-widest">Fraudes</span>
                                    </div>
                                </div>
                            </div>

                            <div>
                                {/* 🚀 TEXTE DYNAMIQUE (Mes Trophées vs Ses Trophées) */}
                                <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
                                    <Medal size={14}/> {isOwnProfile ? 'Mes Trophées' : 'Ses Trophées'}
                                </h3>
                                <div className="space-y-3">
                                    {profile.unlocked_badges?.map(badge => (
                                        <div key={badge.id}
                                             className="bg-gradient-to-br from-amber-100 to-amber-50 p-4 rounded-2xl border-2 border-amber-200 flex items-center gap-4 shadow-sm">
                                            <div
                                                className="w-10 h-10 bg-amber-500 rounded-full flex items-center justify-center text-white shadow-inner flex-shrink-0 text-lg">{badge.icon}</div>
                                            <div>
                                                <h4 className="font-black text-amber-900 uppercase italic tracking-tighter text-sm leading-tight">{badge.name}</h4>
                                                <p className="text-[10px] font-bold text-amber-700/70 mt-0.5 uppercase tracking-wide">{badge.description}</p>
                                            </div>
                                        </div>
                                    ))}
                                    {(!profile.unlocked_badges || profile.unlocked_badges.length === 0) && <div
                                        className="text-center py-6 border-2 border-dashed border-gray-100 rounded-2xl">
                                        <p className="text-xs font-bold text-gray-300 uppercase tracking-widest">Aucun
                                             trophée pour le moment</p></div>}
                                </div>
                            </div>
                            {isOwnProfile && FF_PERF_PANEL && <button type="button"
                                onClick={() => window.dispatchEvent(new Event('beercall:diagnostics-enable'))}
                                className="text-xs font-bold text-gray-700 underline">
                                Diagnostic de fluidité (local)
                            </button>}
                        </div>
                    </div>
                )}
                </div>
                </>
                )}
            </div>
        </div>
    );
}
