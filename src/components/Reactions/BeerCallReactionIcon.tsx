import type { ReactionId } from '../../types/reactions';

interface BeerCallReactionIconProps {
    id: ReactionId;
    size?: number;
    className?: string;
}

/**
 * Pictogrammes originaux BeerCall, dessinés pour l'application.
 * Aucun emoji Unicode ni pack tiers : chaque forme est propre au catalogue
 * `cheers/laugh/heart/surprise/oops/bravo` et suit la charte ambre/cyan/rose.
 */
export function BeerCallReactionIcon({id, size = 22, className}: BeerCallReactionIconProps) {
    const common = {
        width: size,
        height: size,
        viewBox: '0 0 32 32',
        className,
        'aria-hidden': true,
        focusable: 'false' as const,
        xmlns: 'http://www.w3.org/2000/svg',
    };

    switch (id) {
        case 'cheers':
            return (
                <svg {...common}>
                    <g transform="rotate(-16 12 19)">
                        <rect x="5.5" y="11" width="9" height="13" rx="2.4" fill="#FBBF24" stroke="#B45309" strokeWidth="1.6"/>
                        <path d="M14 14h3.2a2.6 2.6 0 0 1 0 5.2H14" fill="none" stroke="#B45309" strokeWidth="1.6"/>
                        <path d="M6.4 13.2h7.2" stroke="#FFFBEB" strokeWidth="1.4" strokeLinecap="round"/>
                        <circle cx="7.4" cy="10.4" r="1.5" fill="#FFFBEB" stroke="#D97706" strokeWidth="1"/>
                        <circle cx="10.2" cy="9.6" r="1.8" fill="#FFFBEB" stroke="#D97706" strokeWidth="1"/>
                        <circle cx="12.8" cy="10.6" r="1.4" fill="#FFFBEB" stroke="#D97706" strokeWidth="1"/>
                    </g>
                    <g transform="rotate(16 20 19)">
                        <rect x="17.5" y="11" width="9" height="13" rx="2.4" fill="#F59E0B" stroke="#92400E" strokeWidth="1.6"/>
                        <path d="M18 14h-3.2a2.6 2.6 0 0 0 0 5.2H18" fill="none" stroke="#92400E" strokeWidth="1.6"/>
                        <path d="M18.4 13.2h7.2" stroke="#FFFBEB" strokeWidth="1.4" strokeLinecap="round"/>
                        <circle cx="19.4" cy="10.4" r="1.5" fill="#FFFBEB" stroke="#B45309" strokeWidth="1"/>
                        <circle cx="22.2" cy="9.6" r="1.8" fill="#FFFBEB" stroke="#B45309" strokeWidth="1"/>
                        <circle cx="24.8" cy="10.6" r="1.4" fill="#FFFBEB" stroke="#B45309" strokeWidth="1"/>
                    </g>
                    <path d="M14.7 6.2 16 3.8l1.3 2.4M12.2 7.4l-.6-2.4M19.8 7.4l.6-2.4"
                          fill="none" stroke="#FDE68A" strokeWidth="1.6" strokeLinecap="round"/>
                </svg>
            );
        case 'laugh':
            return (
                <svg {...common}>
                    <circle cx="16" cy="16.5" r="11.5" fill="#FDE68A" stroke="#B45309" strokeWidth="1.7"/>
                    <path d="M9.4 12.2l3 2.6M12.4 12.2l-3 2.6M22.6 12.2l-3 2.6M19.6 12.2l3 2.6"
                          fill="none" stroke="#78350F" strokeWidth="1.7" strokeLinecap="round"/>
                    <path d="M9.8 18.4c1.4 4 4 5.8 6.2 5.8s4.8-1.8 6.2-5.8c-4.1-1.2-8.3-1.2-12.4 0Z"
                          fill="#B45309" stroke="#78350F" strokeWidth="1.4" strokeLinejoin="round"/>
                    <path d="M14.4 22.4c1 .6 2.2.6 3.2 0" stroke="#FDE68A" strokeWidth="1.3" strokeLinecap="round" fill="none"/>
                    <path d="M5.4 17.4c-1.6.5-2.4 1.6-2.2 2.8.9-.4 1.7-.3 2.4.2.2-1.1 0-2.1-.2-3Z" fill="#38BDF8"/>
                    <path d="M26.6 17.4c1.6.5 2.4 1.6 2.2 2.8-.9-.4-1.7-.3-2.4.2-.2-1.1 0-2.1.2-3Z" fill="#38BDF8"/>
                </svg>
            );
        case 'heart':
            return (
                <svg {...common}>
                    <path d="M16 27s-10.6-6.2-10.6-13A5.9 5.9 0 0 1 16 9.6 5.9 5.9 0 0 1 26.6 14c0 6.8-10.6 13-10.6 13Z"
                          fill="#FB7185" stroke="#9F1239" strokeWidth="1.7" strokeLinejoin="round"/>
                    <path d="M11.4 14.2a2.8 2.8 0 0 1 2.8-2.8" fill="none" stroke="#FFE4E6" strokeWidth="1.6" strokeLinecap="round"/>
                    <circle cx="24.6" cy="7.4" r="1.5" fill="#FDE68A" stroke="#D97706" strokeWidth="1"/>
                    <circle cx="27.2" cy="10.4" r="1" fill="#FDE68A" stroke="#D97706" strokeWidth=".8"/>
                </svg>
            );
        case 'surprise':
            return (
                <svg {...common}>
                    <circle cx="16" cy="16.5" r="11.5" fill="#DDD6FE" stroke="#6D28D9" strokeWidth="1.7"/>
                    <path d="M9.2 10.6c1.4-1.4 3.2-1.9 4.8-1.4M18 9.2c1.6-.5 3.4 0 4.8 1.4"
                          fill="none" stroke="#4C1D95" strokeWidth="1.5" strokeLinecap="round"/>
                    <ellipse cx="11.6" cy="15.4" rx="2.7" ry="3.4" fill="#FFFFFF" stroke="#4C1D95" strokeWidth="1.2"/>
                    <ellipse cx="20.4" cy="15.4" rx="2.7" ry="3.4" fill="#FFFFFF" stroke="#4C1D95" strokeWidth="1.2"/>
                    <circle cx="11.9" cy="15.8" r="1.2" fill="#312E81"/>
                    <circle cx="20.1" cy="15.8" r="1.2" fill="#312E81"/>
                    <ellipse cx="16" cy="22.6" rx="2.3" ry="3" fill="#4C1D95"/>
                </svg>
            );
        case 'oops':
            return (
                <svg {...common}>
                    <circle cx="16" cy="16.5" r="11.5" fill="#A5F3FC" stroke="#0E7490" strokeWidth="1.7"/>
                    <path d="M9.4 13.4c1.1 1 2.4 1 3.5 0M19.1 13.4c1.1 1 2.4 1 3.5 0"
                          fill="none" stroke="#155E75" strokeWidth="1.7" strokeLinecap="round"/>
                    <circle cx="20.8" cy="16.6" r="1.6" fill="#155E75"/>
                    <path d="M11.4 20.6c1 .7 1.9-.5 2.9.2s1.9-.5 2.9.2"
                          fill="none" stroke="#155E75" strokeWidth="1.6" strokeLinecap="round"/>
                    <path d="M25 10.4c1.9 1.4 2.4 3.1 1.5 4.7-1.3-.8-2.4-.9-3.4-.3.2-1.6.8-3 1.9-4.4Z"
                          fill="#38BDF8" stroke="#0284C7" strokeWidth="1"/>
                </svg>
            );
        case 'bravo':
            return (
                <svg {...common}>
                    <g transform="rotate(-18 12 18)">
                        <path d="M6.4 15.6c1.6-2.6 4.2-3.4 6.4-2.2 1.4.8 1.8 2.4 1 3.8l-2.4 3.6c-1.6 2.2-4.4 2.6-6.2 1-1.6-1.5-1.4-4.2.2-6.2Z"
                              fill="#FCD34D" stroke="#B45309" strokeWidth="1.5"/>
                        <path d="M8.4 15.2l2.6 1.8M10 13.4l2.6 1.8"
                              stroke="#B45309" strokeWidth="1.2" strokeLinecap="round" fill="none"/>
                    </g>
                    <g transform="rotate(18 20 18)">
                        <path d="M25.6 15.6c-1.6-2.6-4.2-3.4-6.4-2.2-1.4.8-1.8 2.4-1 3.8l2.4 3.6c1.6 2.2 4.4 2.6 6.2 1 1.6-1.5 1.4-4.2-.2-6.2Z"
                              fill="#FBBF24" stroke="#92400E" strokeWidth="1.5"/>
                        <path d="M23.6 15.2l-2.6 1.8M22 13.4l-2.6 1.8"
                              stroke="#92400E" strokeWidth="1.2" strokeLinecap="round" fill="none"/>
                    </g>
                    <path d="M12.6 7.2 13.8 4M19.4 7.2 18.2 4M16 6.6V3.2"
                          fill="none" stroke="#FDE68A" strokeWidth="1.7" strokeLinecap="round"/>
                    <path d="M8 24.6c2.4 1.4 5 2 8 2s5.6-.6 8-2"
                          fill="none" stroke="#FCD34D" strokeWidth="1.3" strokeLinecap="round" opacity=".8"/>
                </svg>
            );
    }
}
