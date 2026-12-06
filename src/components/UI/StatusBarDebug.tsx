import {useState} from 'react';
import {popScreenEdgeColors, pushScreenEdgeColors} from '../../lib/screenEdgeColors';

// ESSAI TEMPORAIRE (build local `VITE_IOS_TINT_DEBUG=1` uniquement) : mêmes
// boutons « Status Bar » que next-webkit-bar pour vérifier la teinte iOS.
const COLORS = [
    {label: 'Auto', value: ''},
    {label: 'Blanc', value: '#ffffff'},
    {label: 'Noir', value: '#000000'},
    {label: 'Bleu', value: '#2563eb'},
    {label: 'Rouge', value: '#ef4444'},
    {label: 'Vert', value: '#10b981'},
    {label: 'Ambre', value: '#d97706'},
] as const;

const DEBUG_ID = 'status-bar-debug';

export default function StatusBarDebug() {
    const [current, setCurrent] = useState('');

    const choose = (value: string) => {
        setCurrent(value);
        if (value) pushScreenEdgeColors(DEBUG_ID, {top: value});
        else popScreenEdgeColors(DEBUG_ID);
    };

    return (
        <div className="fixed left-1/2 top-[45%] z-[9999] flex max-w-[95vw] -translate-x-1/2 flex-wrap justify-center gap-2 rounded-2xl bg-white/95 px-3 py-2 shadow-lg">
            <span className="text-xs font-bold text-amber-600">Barre :</span>
            {COLORS.map(({label, value}) => (
                <button
                    key={label}
                    type="button"
                    onClick={() => choose(value)}
                    className={`rounded-full px-3 py-1 text-xs font-medium ${current === value ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-700'}`}
                >
                    {label}
                </button>
            ))}
        </div>
    );
}
