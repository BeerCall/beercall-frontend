import {useId} from 'react';
import type {ReactionId} from '../../types/reactions';

interface BeerCallReactionIconProps {
    id: ReactionId;
    size?: number;
    className?: string;
    /** Animation courte, jamais infinie ; d?sactiv?e par prefers-reduced-motion. */
    animated?: boolean;
}

export function BeerCallReactionIcon({id, size = 22, className, animated = false}: BeerCallReactionIconProps) {
  const strokeColor = '#2B160C';
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const tchinGradientId = `tchinBeerGrad-${uid}`;
  const pinteDorGradientId = `pinteDorGrad-${uid}`;
  const gorgeGlassGradientId = `gorgeGlassGrad-${uid}`;
  const pschittBottleGradientId = `pschittBottleGrad-${uid}`;
  const fauxColGradientId = `fauxColBeerGrad-${uid}`;
  const stacheHairGradientId = `stacheHairGrad-${uid}`;
  const animClass = `beer-reaction-${id}${animated ? ' beer-reaction-pulse' : ''}`;

  switch (id) {
    // ------------------------------------------------------------------------
    // 1. TCHIN : Deux chopes qui s'entrechoquent avec éclats dorés
    // ------------------------------------------------------------------------
    case 'tchin':
      return (
        <svg
          aria-hidden="true"
          focusable="false"
          width={size}
          height={size}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`beer-reaction-svg inline-block shrink-0 select-none ${animClass} ${className ?? ""}`}
        >
          <defs>
            <linearGradient id={tchinGradientId} x1="0" y1="22" x2="0" y2="54" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FCD34D" />
              <stop offset="55%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
          </defs>

          {/* Éclats de choc en haut */}
          <path d="M32 6V12" stroke="#FBBF24" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M24 9L27.5 13.5" stroke="#FDE047" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M40 9L36.5 13.5" stroke="#FDE047" strokeWidth="2.4" strokeLinecap="round" />

          {/* Chope gauche inclinée */}
          <g className="beer-mug-left" style={{ transformOrigin: '24px 44px' }}>
            <g transform="rotate(-14 23 38)">
              {/* Anse gauche */}
              <path
                d="M12 28H9C6.8 28 5 29.8 5 32V41C5 43.2 6.8 45 9 45H12"
                stroke={strokeColor}
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <path
                d="M12 28H9C7.3 28 6 29.3 6 31V42C6 43.7 7.3 45 9 45H12"
                stroke="#FDE68A"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
              {/* Corps de la chope */}
              <rect
                x="11"
                y="23"
                width="18"
                height="29"
                rx="3.5"
                fill={`url(#${tchinGradientId})`}
                stroke={strokeColor}
                strokeWidth="2.4"
              />
              {/* Reflet vertical */}
              <path d="M15.5 31V46" stroke="#FEF3C7" strokeWidth="2.2" strokeLinecap="round" opacity="0.8" />
              <path d="M23.5 33V45" stroke="#B45309" strokeWidth="1.8" strokeLinecap="round" opacity="0.45" />
              {/* Mousse */}
              <path
                d="M9.5 23.5C9.5 20.5 11.8 18.5 14.5 18.8C15.8 16.4 19.6 16.2 21.3 18.5C23.5 17.4 26.8 18.5 27.6 20.8C29.4 21.2 30.5 22.8 30 24.8C29.6 26.5 27.8 27.3 26 26.8C24.5 27.8 22 27.8 20.5 26.8C19 28 16.2 28 14.8 26.7C12.2 27.4 9.5 25.8 9.5 23.5Z"
                fill="#FFFDF7"
                stroke={strokeColor}
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
            </g>
          </g>

          {/* Chope droite inclinée */}
          <g className="beer-mug-right" style={{ transformOrigin: '40px 44px' }}>
            <g transform="rotate(14 41 38)">
              {/* Anse droite */}
              <path
                d="M52 28H55C57.2 28 59 29.8 59 32V41C59 43.2 57.2 45 55 45H52"
                stroke={strokeColor}
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <path
                d="M52 28H55C56.7 28 58 29.3 58 31V42C58 43.7 56.7 45 55 45H52"
                stroke="#FDE68A"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
              {/* Corps de la chope */}
              <rect
                x="35"
                y="23"
                width="18"
                height="29"
                rx="3.5"
                fill={`url(#${tchinGradientId})`}
                stroke={strokeColor}
                strokeWidth="2.4"
              />
              {/* Reflet vertical */}
              <path d="M39.5 31V46" stroke="#FEF3C7" strokeWidth="2.2" strokeLinecap="round" opacity="0.8" />
              <path d="M47.5 33V45" stroke="#B45309" strokeWidth="1.8" strokeLinecap="round" opacity="0.45" />
              {/* Mousse */}
              <path
                d="M34 24.8C33.5 22.8 34.6 21.2 36.4 20.8C37.2 18.5 40.5 17.4 42.7 18.5C44.4 16.2 48.2 16.4 49.5 18.8C52.2 18.5 54.5 20.5 54.5 23.5C54.5 25.8 51.8 27.4 49.2 26.7C47.8 28 45 28 43.5 26.8C42 27.8 39.5 27.8 38 26.8C36.2 27.3 34.4 26.5 34 24.8Z"
                fill="#FFFDF7"
                stroke={strokeColor}
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
            </g>
          </g>
        </svg>
      );

    // ------------------------------------------------------------------------
    // 2. PINTE D'OR : Pinte dorée royale avec auréole flottante et étoiles
    // ------------------------------------------------------------------------
    case 'pinte_dor':
      return (
        <svg
          aria-hidden="true"
          focusable="false"
          width={size}
          height={size}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`beer-reaction-svg inline-block shrink-0 select-none ${animClass} ${className ?? ""}`}
        >
          <defs>
            <linearGradient id={pinteDorGradientId} x1="20" y1="22" x2="44" y2="57" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="45%" stopColor="#FACC15" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
          </defs>

          {/* Auréole dorée flottante */}
          <g className="beer-halo">
            <ellipse
              cx="32"
              cy="10.5"
              rx="15"
              ry="4.2"
              stroke="#FDE047"
              strokeWidth="4.4"
              opacity="0.45"
            />
            <ellipse
              cx="32"
              cy="10.5"
              rx="15"
              ry="4.2"
              stroke={strokeColor}
              strokeWidth="3.8"
            />
            <ellipse
              cx="32"
              cy="10.5"
              rx="15"
              ry="4.2"
              stroke="#FACC15"
              strokeWidth="2.2"
            />
          </g>

          {/* Étoiles scintillantes */}
          <path
            d="M11 22L12.3 25.2L15.5 26.5L12.3 27.8L11 31L9.7 27.8L6.5 26.5L9.7 25.2L11 22Z"
            fill="#FDE047"
            stroke={strokeColor}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M53.5 19L54.5 21.5L57 22.5L54.5 23.5L53.5 26L52.5 23.5L50 22.5L52.5 21.5L53.5 19Z"
            fill="#FDE047"
            stroke={strokeColor}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <circle cx="52" cy="41" r="2" fill="#FEF08A" stroke={strokeColor} strokeWidth="1.2" />

          {/* Corps de la pinte tulipe */}
          <path
            d="M19 23H45L42.2 53.5C42 55.6 40.2 57.2 38.1 57.2H25.9C23.8 57.2 22 55.6 21.8 53.5L19 23Z"
            fill={`url(#${pinteDorGradientId})`}
            stroke={strokeColor}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />

          {/* Base épaisse du verre */}
          <path
            d="M22.2 52H41.8L41.5 54.5C41.3 56 40 57.2 38.5 57.2H25.5C24 57.2 22.7 56 22.5 54.5L22.2 52Z"
            fill="#FDE68A"
            opacity="0.7"
          />

          {/* Reflet brillant & fines bulles */}
          <path d="M24.2 31L25.6 49" stroke="#FFFBEB" strokeWidth="2.6" strokeLinecap="round" opacity="0.85" />
          <circle cx="34" cy="46" r="1.6" fill="#FFFBEB" opacity="0.85" />
          <circle cx="37.5" cy="39" r="1.3" fill="#FFFBEB" opacity="0.85" />
          <circle cx="31.5" cy="35" r="1.2" fill="#FFFBEB" opacity="0.85" />

          {/* Couronne de mousse royale */}
          <path
            d="M17.5 23.5C17.2 20.5 19.8 18.2 22.8 18.8C24.2 16.2 28.4 15.8 30.8 18C32.8 15.8 37.5 16 39.2 18.6C42.4 18 45.8 19.8 46.2 22.8C46.6 25.2 44.6 27.2 42 26.8C40.2 28.2 36.8 28.2 35 26.8C33.4 28.5 29.8 28.5 28.2 26.8C26.2 28.2 22.8 28 21.4 26.5C19 27 17.8 25.5 17.5 23.5Z"
            fill="#FFFDF7"
            stroke={strokeColor}
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          <path d="M24 20.5C26 19.2 28.5 19.2 30 20.2" stroke="#FEF3C7" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    // ------------------------------------------------------------------------
    // 3. GORGE SÈCHE : Verre vide translucide + toile d'araignée + mouche
    // ------------------------------------------------------------------------
    case 'gorge_seche':
      return (
        <svg
          aria-hidden="true"
          focusable="false"
          width={size}
          height={size}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`beer-reaction-svg inline-block shrink-0 select-none ${animClass} ${className ?? ""}`}
        >
          <defs>
            <linearGradient id={gorgeGlassGradientId} x1="18" y1="16" x2="46" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#E2E8F0" stopOpacity="0.92" />
              <stop offset="50%" stopColor="#CBD5E1" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#94A3B8" stopOpacity="0.88" />
            </linearGradient>
          </defs>

          {/* Verre vide */}
          <path
            d="M17 17H45L41.8 53.5C41.6 55.5 39.9 57 37.9 57H24.1C22.1 57 20.4 55.5 20.2 53.5L17 17Z"
            fill={`url(#${gorgeGlassGradientId})`}
            stroke={strokeColor}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />

          {/* Rebord supérieur ovale du verre vide */}
          <ellipse
            cx="31"
            cy="17"
            rx="14"
            ry="3.2"
            fill="#F1F5F9"
            stroke={strokeColor}
            strokeWidth="2.3"
          />

          {/* Mini toile d'araignée dans le coin haut gauche */}
          <path d="M18.5 21L26.5 29" stroke="#64748B" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M19 26.5L26 22" stroke="#64748B" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M19.5 29.5C22.5 28.5 25 25.8 25.5 22.2" stroke="#64748B" strokeWidth="1.2" strokeLinecap="round" />

          {/* Minuscule fond de bière tristounet */}
          <path
            d="M21.2 51.5C24.5 52.8 36.5 52.8 40.8 51.5L40.5 53.8C40.3 55 39.2 55.8 38 55.8H24C22.8 55.8 21.7 55 21.5 53.8L21.2 51.5Z"
            fill="#F59E0B"
            opacity="0.85"
          />
          <circle cx="29" cy="49.5" r="1.4" fill="#FBBF24" stroke={strokeColor} strokeWidth="1" />

          {/* Reflet du verre */}
          <path d="M22.5 32L23.8 47" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" opacity="0.85" />

          {/* Trajectoire pointillée de la mouche */}
          <path
            d="M42 22C46 21 48 18 49.5 15.5"
            stroke="#94A3B8"
            strokeWidth="1.5"
            strokeDasharray="2.2 2.5"
            strokeLinecap="round"
          />

          {/* Mouche qui bourdonne */}
          <g className="beer-fly">
            {/* Ailes */}
            <ellipse
              cx="50.5"
              cy="10.2"
              rx="3.8"
              ry="2.2"
              transform="rotate(-24 50.5 10.2)"
              fill="#F8FAFC"
              stroke={strokeColor}
              strokeWidth="1.5"
            />
            <ellipse
              cx="55.2"
              cy="11.5"
              rx="3.5"
              ry="2"
              transform="rotate(24 55.2 11.5)"
              fill="#E2E8F0"
              stroke={strokeColor}
              strokeWidth="1.5"
            />
            {/* Corps de la mouche */}
            <ellipse
              cx="52.5"
              cy="14.2"
              rx="3.4"
              ry="2.5"
              transform="rotate(-15 52.5 14.2)"
              fill="#334155"
              stroke={strokeColor}
              strokeWidth="1.8"
            />
            <circle cx="49.6" cy="14.6" r="0.9" fill="#EF4444" />
          </g>
        </svg>
      );

    // ------------------------------------------------------------------------
    // 4. PSCHITT ! : Bouteille de bière qu'on décapsule + capsule qui fuse
    // ------------------------------------------------------------------------
    case 'pschitt':
      return (
        <svg
          aria-hidden="true"
          focusable="false"
          width={size}
          height={size}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`beer-reaction-svg inline-block shrink-0 select-none ${animClass} ${className ?? ""}`}
        >
          <defs>
            <linearGradient id={pschittBottleGradientId} x1="12" y1="24" x2="36" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#D97706" />
              <stop offset="48%" stopColor="#9A3412" />
              <stop offset="100%" stopColor="#5C1D0C" />
            </linearGradient>
          </defs>

          {/* Nuage de mousse pétillant + gouttes qui jaillissent du goulot */}
          <g className="beer-fizz-burst" style={{ transformOrigin: '38px 23px' }}>
            <path
              d="M32.5 21.5C31.8 18.2 34.8 15.8 37.8 17.2C39.2 14.5 43.2 14.8 44.2 17.8C47 17.8 48.6 20.6 46.8 22.8C47.5 25.2 45.2 27.6 42.5 26.8C40.5 28.4 37.2 28 36 26C33.5 26.4 31.8 24 32.5 21.5Z"
              fill="#FFFDF7"
              stroke={strokeColor}
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
            <circle cx="31" cy="14" r="2.1" fill="#FEF08A" stroke={strokeColor} strokeWidth="1.4" />
            <circle cx="48.5" cy="27.5" r="2" fill="#FFFDF7" stroke={strokeColor} strokeWidth="1.4" />
            <circle cx="52.5" cy="22" r="1.5" fill="#FBBF24" stroke={strokeColor} strokeWidth="1.2" />
          </g>

          {/* Bouteille de bière ambrée inclinée */}
          <g transform="rotate(38 28 38)">
            {/* Silhouette bouteille (goulot + épaule + corps) */}
            <path
              d="M24 14H32V23C32 25.8 36.5 28.5 36.5 33.5V54.5C36.5 56.7 34.7 58.5 32.5 58.5H23.5C21.3 58.5 19.5 56.7 19.5 54.5V33.5C19.5 28.5 24 25.8 24 23V14Z"
              fill={`url(#${pschittBottleGradientId})`}
              stroke={strokeColor}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {/* Collerette du goulot */}
            <rect
              x="22.8"
              y="13.5"
              width="10.4"
              height="3.4"
              rx="1.6"
              fill="#B45309"
              stroke={strokeColor}
              strokeWidth="2.1"
            />
            {/* Étiquette craft crème & or */}
            <rect
              x="20.8"
              y="35"
              width="14.4"
              height="14.5"
              rx="2"
              fill="#FEF3C7"
              stroke={strokeColor}
              strokeWidth="2"
            />
            <rect x="23" y="38.5" width="10" height="3.2" rx="1" fill="#EF4444" />
            <path d="M24.2 45H31.8" stroke="#92400E" strokeWidth="1.8" strokeLinecap="round" />
            {/* Reflet brillant sur le verre */}
            <path d="M22.8 31.5V33.5" stroke="#FDE68A" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
            <path d="M26.2 19V23.5" stroke="#FDE68A" strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
          </g>

          {/* Capsule rouge crantée qui fuse en haut à droite */}
          <g className="beer-cap-pop" style={{ transformOrigin: '50px 12px' }}>
            {/* Lignes de vitesse */}
            <path d="M40.5 15.5L44.2 12.2" stroke="#F59E0B" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M44.5 18.8L48 15.8" stroke="#FDE047" strokeWidth="2" strokeLinecap="round" />
            {/* Capsule crantée inclinée */}
            <g transform="rotate(36 51 11)">
              <path
                d="M44 10.5C44 8.2 47.1 6.5 51 6.5C54.9 6.5 58 8.2 58 10.5V12.8L56.2 14L54.4 12.8L52.7 14.2L51 12.8L49.3 14.2L47.6 12.8L45.8 14L44 12.8V10.5Z"
                fill="#EF4444"
                stroke={strokeColor}
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <ellipse cx="51" cy="9.5" rx="4.5" ry="1.4" fill="#FCA5A5" opacity="0.7" />
            </g>
          </g>
        </svg>
      );

    // ------------------------------------------------------------------------
    // 5. FAUX-COL : Verre à 80 % de mousse débordante & ridicule fond de bière
    // ------------------------------------------------------------------------
    case 'faux_col':
      return (
        <svg
          aria-hidden="true"
          focusable="false"
          width={size}
          height={size}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`beer-reaction-svg inline-block shrink-0 select-none ${animClass} ${className ?? ""}`}
        >
          <defs>
            <linearGradient id={fauxColGradientId} x1="22" y1="45" x2="42" y2="57" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FBBF24" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
          </defs>

          {/* Corps du verre */}
          <path
            d="M19 24H45L42.2 53.8C42 55.7 40.4 57.2 38.4 57.2H25.6C23.6 57.2 22 55.7 21.8 53.8L19 24Z"
            fill="#FFFDF7"
            stroke={strokeColor}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />

          {/* Tout petit fond de bière (20 % seulement !) */}
          <path
            d="M21.4 47.5H42.6L42.2 53.5C42 55.3 40.5 56.6 38.7 56.6H25.3C23.5 56.6 22 55.3 21.8 53.5L21.4 47.5Z"
            fill={`url(#${fauxColGradientId})`}
            stroke={strokeColor}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />

          {/* Ligne de démarcation mousse/bière bien nette + bulles dans la mousse interne */}
          <circle cx="28" cy="36" r="2.2" fill="#E2E8F0" />
          <circle cx="36" cy="40" r="1.8" fill="#FEF3C7" />
          <circle cx="32" cy="43.5" r="1.5" fill="#E2E8F0" />
          <path d="M23.5 31L24.6 45" stroke="#E2E8F0" strokeWidth="2.2" strokeLinecap="round" opacity="0.7" />

          {/* Énorme nuage de mousse débordante (80 %) */}
          <g className="beer-foam-blob">
            <path
              d="M15.5 24.5C13.8 21.2 16 16.5 20 16.5C20.6 11.5 25.8 8.2 30.8 10.2C33.5 7.2 39.2 8 41.2 12C45.5 11.8 49.5 15.2 48.5 19.8C50.8 21.5 50.6 25.2 48.2 26.8C47.5 31.2 46.8 36.2 44.8 36.2C43 36.2 43 31.4 42.6 27.6C40 29 36.2 29 33.8 27.4C31.5 29.2 27.8 29.2 25.4 27.4C24.8 32.5 24.6 41.5 22.4 41.5C20.2 41.5 20.5 31.8 20.8 27.2C18 27.8 16.4 26.2 15.5 24.5Z"
              fill="#FFFDF7"
              stroke={strokeColor}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {/* Reflets crémeux dans le dôme de mousse */}
            <path d="M24 14.5C26 12.2 29.5 11.8 32 13" stroke="#FEF3C7" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M37.5 14.5C40 14.2 42.5 15.5 43.8 17.5" stroke="#FEF3C7" strokeWidth="2" strokeLinecap="round" />
            <circle cx="31.5" cy="21" r="1.8" fill="#E2E8F0" />
            <circle cx="39" cy="21.5" r="1.5" fill="#FEF3C7" />
          </g>

          {/* Goutte de mousse tombée à côté */}
          <path
            d="M49.5 39C49.5 39 51.8 41.8 51.8 43.2C51.8 44.5 50.8 45.5 49.5 45.5C48.2 45.5 47.2 44.5 47.2 43.2C47.2 41.8 49.5 39 49.5 39Z"
            fill="#FFFDF7"
            stroke={strokeColor}
            strokeWidth="1.9"
          />
        </svg>
      );

    // ------------------------------------------------------------------------
    // 6. MOUSTACHE : Vraie moustache en guidon bien lisible + crête de mousse
    // ------------------------------------------------------------------------
    case 'moustache':
    default:
      return (
        <svg
          aria-hidden="true"
          focusable="false"
          width={size}
          height={size}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`beer-reaction-svg inline-block shrink-0 select-none ${animClass} ${className ?? ""}`}
        >
          <defs>
            {/* Teinte châtain-cuivré chaleureuse et lumineuse : lisible sur fond sombre ET clair */}
            <linearGradient id={stacheHairGradientId} x1="32" y1="20" x2="32" y2="43" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#E0822D" />
              <stop offset="50%" stopColor="#B55318" />
              <stop offset="100%" stopColor="#7C320D" />
            </linearGradient>
          </defs>

          {/* Petites bulles pétillantes au-dessus */}
          <circle cx="15" cy="14" r="1.8" fill="#FFFBEB" stroke={strokeColor} strokeWidth="1.3" />
          <circle cx="49" cy="14.5" r="1.6" fill="#FEF08A" stroke={strokeColor} strokeWidth="1.2" />
          <circle cx="32" cy="13" r="1.4" fill="#FFFBEB" stroke={strokeColor} strokeWidth="1.1" />

          {/* Moustache en guidon large et bien détachée */}
          <g className="beer-stache">
            {/* Silhouette iconique de la moustache (pointes recourbées vers le haut, creux central net) */}
            <path
              d="M32 27C27.5 19.5 18.5 19.5 13.5 26.5C10.5 30.8 7.2 30.2 6.2 25.5C5.7 23.2 3.2 24.5 3.6 28.8C4.2 36.8 10.8 42.8 19.5 42.4C25.2 42.1 29.6 39 32 35.2C34.4 39 38.8 42.1 44.5 42.4C53.2 42.8 59.8 36.8 60.4 28.8C60.8 24.5 58.3 23.2 57.8 25.5C56.8 30.2 53.5 30.8 50.5 26.5C45.5 19.5 36.5 19.5 32 27Z"
              fill={`url(#${stacheHairGradientId})`}
              stroke={strokeColor}
              strokeWidth="2.6"
              strokeLinejoin="round"
            />

            {/* Mèches lumineuses pour bien dessiner le volume et les pointes même sur fond sombre */}
            <path
              d="M6.4 31.2C8.2 36.2 13 38.8 19 38.4C23 38.1 26.6 36.6 29.2 34"
              stroke="#F4AE6A"
              strokeWidth="2.1"
              strokeLinecap="round"
              opacity="0.85"
            />
            <path
              d="M11.5 38.8C15.5 40.4 20.5 40.4 25.2 38.4"
              stroke="#5A2107"
              strokeWidth="1.5"
              strokeLinecap="round"
              opacity="0.7"
            />
            <path
              d="M5.4 28.2C6 31.2 8.2 33 11 32.5"
              stroke="#F6C188"
              strokeWidth="1.6"
              strokeLinecap="round"
              opacity="0.85"
            />

            <path
              d="M57.6 31.2C55.8 36.2 51 38.8 45 38.4C41 38.1 37.4 36.6 34.8 34"
              stroke="#F4AE6A"
              strokeWidth="2.1"
              strokeLinecap="round"
              opacity="0.85"
            />
            <path
              d="M52.5 38.8C48.5 40.4 43.5 40.4 38.8 38.4"
              stroke="#5A2107"
              strokeWidth="1.5"
              strokeLinecap="round"
              opacity="0.7"
            />
            <path
              d="M58.6 28.2C58 31.2 55.8 33 53 32.5"
              stroke="#F6C188"
              strokeWidth="1.6"
              strokeLinecap="round"
              opacity="0.85"
            />

            {/* Crête de mousse de bière épousant le haut de la moustache (laisse tout le bas & les pointes visibles) */}
            <path
              d="M14.2 26.8C13.6 23.6 16.2 20.8 19.6 21C21.6 18.2 26.5 18 29.2 20.8C30.4 22 31.3 23.2 32 24C32.7 23.2 33.6 22 34.8 20.8C37.5 18 42.4 18.2 44.4 21C47.8 20.8 50.4 23.6 49.8 26.8C49.5 29 47.4 30.2 45.2 29.6C44.5 32.2 43.6 35.8 41.8 35.8C40 35.8 39.8 31.8 39.5 29.6C37 30.6 34 30.6 32 29.5C30 30.6 27 30.8 24.4 29.8C24.2 34.6 24 44.5 21.6 44.5C19.2 44.5 19.4 34.2 19.8 29.6C17.2 30.2 14.6 29 14.2 26.8Z"
              fill="#FFFDF7"
              stroke={strokeColor}
              strokeWidth="2.3"
              strokeLinejoin="round"
            />

            {/* Petits reflets & bulles crémeuses dans la mousse */}
            <path
              d="M19.8 23.2C21.5 21.6 24.2 21.4 26 22.4"
              stroke="#FEF3C7"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M38 22.4C39.8 21.4 42.5 21.6 44.2 23.2"
              stroke="#FEF3C7"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <circle cx="28.5" cy="26.5" r="1.4" fill="#E2E8F0" />
            <circle cx="36" cy="26.2" r="1.4" fill="#FEF3C7" />
            <circle cx="44.8" cy="26.4" r="1.2" fill="#E2E8F0" />
          </g>

          {/* Goutte de mousse + goutte de bière qui tombent sous la moustache */}
          <g className="beer-stache-drop">
            <path
              d="M21.6 48C21.6 48 23.8 50.8 23.8 52.3C23.8 53.5 22.8 54.5 21.6 54.5C20.4 54.5 19.4 53.5 19.4 52.3C19.4 50.8 21.6 48 21.6 48Z"
              fill="#FFFDF7"
              stroke={strokeColor}
              strokeWidth="1.9"
            />
            <path
              d="M41.8 45.2C41.8 45.2 43.5 47.4 43.5 48.6C43.5 49.6 42.7 50.4 41.8 50.4C40.9 50.4 40.1 49.6 40.1 48.6C40.1 47.4 41.8 45.2 41.8 45.2Z"
              fill="#FBBF24"
              stroke={strokeColor}
              strokeWidth="1.7"
            />
          </g>
        </svg>
      );
  }
}
