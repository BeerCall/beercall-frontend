import React, {useCallback, useState} from 'react';
import { MapPin, Users, MessageCircle, Camera, Waves, UserPlus } from 'lucide-react';
import type { BeerCall } from '../../types/dashboard';
import { ScrollingLabel } from './ScrollingLabel';
import InviteAperoModal from '../Modals/InviteAperoModal';

interface ActiveBeerCallCardProps {
    call: BeerCall;
    squadId: string;
    focusOnLocation: (lng: number, lat: number) => void;
    navigate: (path: string) => void;
    setSelectedBeerCall: (call: BeerCall | null) => void;
    setIsWorldsModalOpen: (id: string) => void;
    timeAgo: (dateString?: string) => string;
}

export const ActiveBeerCallCard: React.FC<ActiveBeerCallCardProps> = ({
    call,
    squadId,
    focusOnLocation,
    navigate,
    setSelectedBeerCall,
    setIsWorldsModalOpen,
    timeAgo
}) => {
    const [inviteOpen, setInviteOpen] = useState(false);
    const closeInvite = useCallback(() => setInviteOpen(false), []);
    const participation = call.user_status === 'joined' ? {
        label: 'REJOINT', frame: 'bg-gradient-to-br from-blue-50 to-white border border-blue-100 shadow-[0_8px_20px_rgb(59,130,246,0.15)]',
        badge: 'bg-blue-100 text-blue-800', dot: 'bg-blue-600', icon: 'text-blue-500',
    } : call.user_status === 'declined' ? {
        label: 'ABSENT', frame: 'bg-cyan-50 border border-cyan-200',
        badge: 'bg-cyan-100 text-cyan-900', dot: 'bg-cyan-700', icon: 'text-cyan-700',
    } : call.has_responded ? {
        label: 'RÉPONSE ENREGISTRÉE', frame: 'bg-gray-50 border border-gray-200',
        badge: 'bg-gray-100 text-gray-800', dot: 'bg-gray-700', icon: 'text-gray-700',
    } : {
        label: 'EN COURS', frame: 'bg-gradient-to-br from-orange-50 to-white border border-orange-100 shadow-[0_8px_20px_rgb(217,119,6,0.15)]',
        badge: 'bg-orange-100 text-amber-800', dot: 'bg-beer animate-pulse', icon: 'text-beer',
    };
    const StatusIcon = call.user_status === 'declined' ? Waves : MapPin;
    return (
        <>
        <div onClick={() => focusOnLocation(call.longitude, call.latitude)}
             className={`w-[220px] h-[130px] relative overflow-hidden rounded-3xl p-3.5 snap-center flex-shrink-0 cursor-pointer active:scale-95 transition-all duration-300 hover:-translate-y-1 flex flex-col justify-between ${participation.frame} group`}>
            <div>
                <div className="flex justify-between items-center mb-1.5">
                    <span
                        className={`min-w-0 flex items-center gap-1 text-[9px] font-black px-2 py-1 rounded-full tracking-widest leading-tight ${participation.badge}`}>
                        <span
                            className={`w-1.5 h-1.5 shrink-0 rounded-full ${participation.dot}`}></span>
                        <span>{participation.label}</span>
                    </span>
                    <div className="flex items-center gap-1">
                        {call.user_status === 'joined' && (
                            <button
                                type="button"
                                aria-label="Inviter à cet apéro"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    setInviteOpen(true);
                                }}
                                className="p-1 rounded-full bg-amber-100 text-amber-700 hover:bg-amber-200 active:scale-95 transition-all"
                            >
                                <UserPlus size={11}/>
                            </button>
                        )}
                        <span
                            className="text-gray-400 text-[9px] font-bold uppercase tracking-wider bg-gray-100 px-1.5 py-0.5 rounded-md leading-none">{timeAgo(call.started_at)}</span>
                    </div>
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
                    <StatusIcon size={14} className={`shrink-0 ${participation.icon}`}/>
                    <ScrollingLabel text={call.location_name}
                                    className="font-black text-gray-900 text-sm uppercase italic leading-tight"/>
                </div>
            </div>
            <div
                className="mt-auto pt-2 border-t border-gray-200/50 flex flex-col gap-1.5">
                <p className="text-[10px] text-gray-500 font-bold tracking-widest flex items-center justify-center gap-1 leading-none py-1">
                    <Users size={12} className="text-gray-400"/>
                    {call.participants_count || 0} Participant{(call.participants_count || 0) > 1 ? 's' : ''}
                </p>
                {!call.has_responded ? (
                    <div className="flex items-center gap-1.5">
                        <button onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/squad/${squadId}/beer-call/${call.id}/chat`);
                        }}
                                className="flex-1 bg-amber-100 text-amber-700 text-[9px] px-2.5 py-1.5 rounded-xl font-black uppercase tracking-wider hover:bg-amber-200 active:scale-95 transition-all shadow-sm flex items-center justify-center gap-1 leading-none">
                            <MessageCircle size={11}/> Chat
                        </button>
                        <button onClick={(e) => {
                            e.stopPropagation();
                            setSelectedBeerCall(call);
                        }}
                                className="flex-[1.5] flex items-center justify-center gap-1 bg-amber-500 text-white text-[9px] px-2.5 py-1.5 rounded-xl font-black uppercase tracking-widest shadow-sm shadow-amber-500/30 hover:bg-amber-600 active:scale-95 transition-all leading-none">
                            <Camera size={11}/> Répondre 📸
                        </button>
                    </div>
                ) : (
                    <div className="flex items-center gap-1.5">
                        <button onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/squad/${squadId}/beer-call/${call.id}/chat`);
                        }}
                                className="flex-1 bg-blue-100 text-blue-600 text-[9px] px-2.5 py-1.5 rounded-xl font-black uppercase tracking-wider hover:bg-blue-200 active:scale-95 transition-all shadow-sm flex items-center justify-center gap-1 leading-none">
                            <MessageCircle size={11}/> Chat
                        </button>
                        <button onClick={(e) => {
                            e.stopPropagation();
                            setIsWorldsModalOpen(call.id);
                        }}
                                className="flex-1 bg-blue-600 text-white text-[9px] px-2.5 py-1.5 rounded-xl font-black uppercase tracking-wider hover:bg-blue-700 active:scale-95 transition-all shadow-sm flex items-center justify-center gap-1 leading-none">
                            Mondes 🌍
                        </button>
                    </div>
                )}
            </div>
        </div>
        <InviteAperoModal
            isOpen={inviteOpen}
            onClose={closeInvite}
            squadId={squadId}
            beerCallId={call.id}
        />
        </>
    );
};
