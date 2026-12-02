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
  const strokeColor = '#2B160C'; // Contour brun espresso chaleureux
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const pinteGoldGradientId = `pinteGoldGrad-${uid}`;
  const bottleGlassGradientId = `bottleGlassGrad-${uid}`;
  const animClass = `beer-reaction-${id}${animated ? ' beer-reaction-pulse' : ''}`;

  switch (id) {
    // ------------------------------------------------------------------------
    // 1. TCHIN : Deux chopes qui s'entrechoquent avec éclats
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
          {/* Éclats de choc en haut au centre */}
          <path
            d="M32 6V12M24 9L27 14M40 9L37 14"
            stroke="#F59E0B"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <circle cx="32" cy="16" r="2" fill="#FEF08A" stroke={strokeColor} strokeWidth="1.2" />

          {/* Chope de gauche */}
          <g className="beer-mug-left" style={{ transformOrigin: '23px 50px' }}>
            <g transform="rotate(-12 22 38)">
              {/* Anse gauche */}
              <path
                d="M12 29H9C7 29 5.5 30.5 5.5 32.5V40.5C5.5 42.5 7 44 9 44H12"
                stroke={strokeColor}
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />
              {/* Corps */}
              <rect
                x="11.5"
                y="24"
                width="17.5"
                height="26"
                rx="3.5"
                fill="#FBBF24"
                stroke={strokeColor}
                strokeWidth="2.5"
              />
              {/* Reflet */}
              <rect x="14.5" y="29" width="2.8" height="16" rx="1.4" fill="#FEF3C7" opacity="0.75" />
              {/* Mousse */}
              <path
                d="M10.5 25C10.5 22.2 12.8 20.5 15.2 21.2C16.8 19 21 19 22.8 21.2C25.5 20.4 29.8 21.8 29.8 24.8C29.8 26.8 28.2 27.6 26.4 27.2C24.2 28.4 21 28.2 19.4 27.2C17.2 28.4 13.8 28.2 12.4 27.2C11.2 27.4 10.5 26.4 10.5 25Z"
                fill="#FFFBEB"
                stroke={strokeColor}
                strokeWidth="2.3"
                strokeLinejoin="round"
              />
            </g>
          </g>

          {/* Chope de droite */}
          <g className="beer-mug-right" style={{ transformOrigin: '41px 50px' }}>
            <g transform="rotate(12 42 38)">
              {/* Anse droite */}
              <path
                d="M52 29H55C57 29 58.5 30.5 58.5 32.5V40.5C58.5 42.5 57 44 55 44H52"
                stroke={strokeColor}
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />
              {/* Corps */}
              <rect
                x="35"
                y="24"
                width="17.5"
                height="26"
                rx="3.5"
                fill="#F59E0B"
                stroke={strokeColor}
                strokeWidth="2.5"
              />
              {/* Reflet */}
              <rect x="38" y="29" width="2.8" height="16" rx="1.4" fill="#FEF3C7" opacity="0.65" />
              {/* Mousse */}
              <path
                d="M34.2 24.8C34.2 21.8 38.5 20.4 41.2 21.2C43 19 47.2 19 48.8 21.2C51.2 20.5 53.5 22.2 53.5 25C53.5 26.4 52.8 27.4 51.6 27.2C50.2 28.2 46.8 28.4 44.6 27.2C43 28.2 39.8 28.4 37.6 27.2C35.8 27.6 34.2 26.8 34.2 24.8Z"
                fill="#FFFBEB"
                stroke={strokeColor}
                strokeWidth="2.3"
                strokeLinejoin="round"
              />
            </g>
          </g>
        </svg>
      );

    // ------------------------------------------------------------------------
    // 2. PINTE D'OR : Chope royale auréolée avec éclat doré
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
            <linearGradient id={pinteGoldGradientId} x1="20" y1="22" x2="44" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="45%" stopColor="#FACC15" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
          </defs>

          {/* Halo lumineux doux derrière la chope */}
          <circle cx="32" cy="37" r="21" fill="#FEF08A" opacity="0.24" />

          {/* Auréole dorée flottante */}
          <g className="beer-halo">
            <ellipse
              cx="32"
              cy="10.5"
              rx="14.5"
              ry="4"
              stroke="#EAB308"
              strokeWidth="4.2"
              fill="none"
            />
            <ellipse
              cx="32"
              cy="10.5"
              rx="14.5"
              ry="4"
              stroke="#FEF08A"
              strokeWidth="1.6"
              fill="none"
            />
          </g>

          {/* Petites étoiles brillantes */}
          <path
            d="M11 21L12.3 24.2L15.5 25.5L12.3 26.8L11 30L9.7 26.8L6.5 25.5L9.7 24.2L11 21Z"
            fill="#FACC15"
            stroke={strokeColor}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M54 17L55 19.5L57.5 20.5L55 21.5L54 24L53 21.5L50.5 20.5L53 19.5L54 17Z"
            fill="#FEF08A"
            stroke={strokeColor}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />

          {/* Anse de la chope */}
          <path
            d="M44 30H48.5C51.2 30 53 31.8 53 34.5V44C53 46.7 51.2 48.5 48.5 48.5H44"
            stroke={strokeColor}
            strokeWidth="3.4"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M44 30H48.5C51.2 30 53 31.8 53 34.5V44C53 46.7 51.2 48.5 48.5 48.5H44"
            stroke="#FACC15"
            strokeWidth="1.4"
            strokeLinecap="round"
            fill="none"
          />

          {/* Corps doré de la pinte */}
          <rect
            x="19"
            y="24"
            width="25"
            height="32"
            rx="4.5"
            fill={`url(#${pinteGoldGradientId})`}
            stroke={strokeColor}
            strokeWidth="2.6"
          />

          {/* Reflet & bulles montantes */}
          <rect x="23" y="30" width="3.5" height="20" rx="1.75" fill="#FFFFFF" opacity="0.65" />
          <circle cx="34" cy="48" r="1.8" fill="#FFFBEB" opacity="0.85" />
          <circle cx="38" cy="41" r="1.4" fill="#FFFBEB" opacity="0.85" />
          <circle cx="32" cy="36" r="1.6" fill="#FFFBEB" opacity="0.85" />

          {/* Couronne de mousse épaisse */}
          <path
            d="M17.5 25C17.5 21.8 20.5 19.8 23.8 20.6C25.8 17.8 31.5 17.5 34 20.2C37.2 18.6 41.2 19.8 42.2 22C44.8 22.2 46 24.4 45.2 26.5C44.4 28.5 41.5 28.8 39.8 27.6C38.6 30.8 36.2 31.5 35.2 28.4C32.8 29.6 28.8 29.4 26.8 27.8C24.2 29.2 19.8 29 18.4 27.2C17.8 26.6 17.5 25.8 17.5 25Z"
            fill="#FFFDF7"
            stroke={strokeColor}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        </svg>
      );

    // ------------------------------------------------------------------------
    // 3. GORGE SÈCHE : Verre vide façon désert + petite mouche qui bourdonne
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
          {/* Trajectoire pointillée de la mouche */}
          <path
            d="M21 15C26 10 35 10 41 15"
            stroke="#94A3B8"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeDasharray="3 3"
          />

          {/* Corps du verre vide translucide */}
          <path
            d="M18 22H46L41.8 54.2C41.5 56.4 39.6 58 37.4 58H26.6C24.4 58 22.5 56.4 22.2 54.2L18 22Z"
            fill="#E2E8F0"
            fillOpacity="0.6"
            stroke={strokeColor}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />

          {/* Ouverture elliptique du haut du verre */}
          <ellipse
            cx="32"
            cy="22"
            rx="14"
            ry="3.2"
            fill="#CBD5E1"
            stroke={strokeColor}
            strokeWidth="2.4"
          />

          {/* Minuscule toile d'araignée dans le coin du verre */}
          <path
            d="M19.5 24.5L26.5 31M19.8 29.5L26 25.2M21.5 26C22.8 26.8 23.4 28.2 23.2 29.8"
            stroke="#94A3B8"
            strokeWidth="1.4"
            strokeLinecap="round"
          />

          {/* Triste mini-goutte solitaire tout au fond */}
          <path
            d="M23.2 54.2C25 53.2 29.5 53.6 32.5 54.5C35.5 55.2 39 54.6 40.8 54.2C40.5 55.9 39.1 57 37.4 57H26.6C24.9 57 23.5 55.9 23.2 54.2Z"
            fill="#F59E0B"
            opacity="0.7"
          />

          {/* Reflet sec sur la paroi */}
          <path
            d="M24 29L26.2 48"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.8"
          />

          {/* Petite mouche qui bourdonne au-dessus du verre */}
          <g className="beer-fly">
            {/* Ailes */}
            <ellipse
              cx="44"
              cy="12.5"
              rx="3.8"
              ry="2.2"
              transform="rotate(-25 44 12.5)"
              fill="#FFFFFF"
              stroke={strokeColor}
              strokeWidth="1.5"
            />
            <ellipse
              cx="49.5"
              cy="13"
              rx="3.6"
              ry="2"
              transform="rotate(20 49.5 13)"
              fill="#FFFFFF"
              stroke={strokeColor}
              strokeWidth="1.5"
            />
            {/* Corps de la mouche */}
            <ellipse
              cx="46.5"
              cy="16"
              rx="3.4"
              ry="2.6"
              fill="#334155"
              stroke={strokeColor}
              strokeWidth="1.8"
            />
            {/* Petit œil */}
            <circle cx="44.8" cy="15.6" r="0.8" fill="#F8FAFC" />
          </g>
        </svg>
      );

    // ------------------------------------------------------------------------
    // 4. PSCHITT ! : Bouteille de bière décapsulée + capsule qui fuse + jet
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
            <linearGradient id={bottleGlassGradientId} x1="-10" y1="-20" x2="10" y2="16" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#D97706" />
              <stop offset="55%" stopColor="#B45309" />
              <stop offset="100%" stopColor="#78350F" />
            </linearGradient>
          </defs>

          {/* Jet de pression pétillant & mousse qui jaillit du goulot */}
          <g className="beer-fizz-burst" style={{ transformOrigin: '36px 25px' }}>
            {/* Traînées de gaz vers la capsule */}
            <path
              d="M39 22L45 16M35 19L39 12M42 25L49 21"
              stroke="#FACC15"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            {/* Petit nuage de mousse au bord du goulot */}
            <path
              d="M33.5 23.5C33.2 20.8 35.8 19.2 38 20.5C39.8 19.2 42.5 20.8 41.8 23.2C43.2 24.4 42.2 26.8 40 26.8C38.5 27.6 35.5 27.2 34.5 25.8C33.4 25.4 33 24.4 33.5 23.5Z"
              fill="#FFFBEB"
              stroke={strokeColor}
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
            {/* Bulles pétillantes */}
            <circle cx="33" cy="14" r="2.1" fill="#FEF08A" stroke={strokeColor} strokeWidth="1.2" />
            <circle cx="48" cy="27" r="2" fill="#FFFBEB" stroke={strokeColor} strokeWidth="1.2" />
            <circle cx="43" cy="30" r="1.4" fill="#F59E0B" />
          </g>

          {/* Bouteille de bière inclinée à 42° */}
          <g transform="translate(22 41) rotate(42)">
            {/* Silhouette de la bouteille */}
            <path
              d="M-4 -20.5H4L4.3 -11.5C4.4 -8.2 9.5 -5.8 9.5 -1V14.5C9.5 16.5 8 18 6 18H-6C-8 18 -9.5 16.5 -9.5 14.5V-1C-9.5 -5.8 -4.4 -8.2 -4.3 -11.5L-4 -20.5Z"
              fill={`url(#${bottleGlassGradientId})`}
              stroke={strokeColor}
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
            {/* Rebord / col du goulot */}
            <rect
              x="-5.2"
              y="-21.5"
              width="10.4"
              height="3.2"
              rx="1.5"
              fill="#B45309"
              stroke={strokeColor}
              strokeWidth="2.2"
            />
            {/* Étiquette craft crème & dorée */}
            <rect
              x="-9.2"
              y="0.5"
              width="18.4"
              height="10.8"
              rx="1.2"
              fill="#FEF3C7"
              stroke={strokeColor}
              strokeWidth="2.1"
            />
            <rect x="-7.5" y="3" width="15" height="2.4" rx="1" fill="#F59E0B" />
            <rect x="-5" y="7.2" width="10" height="1.8" rx="0.9" fill="#92400E" opacity="0.7" />
            {/* Reflet brillant sur le verre */}
            <path
              d="M-6 -1.5V14.2"
              stroke="#FDE68A"
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.75"
            />
            <path
              d="M-2.2 -16.5V-10.5"
              stroke="#FEF3C7"
              strokeWidth="1.8"
              strokeLinecap="round"
              opacity="0.7"
            />
          </g>

          {/* Capsule de bière crantée qui fuse en haut à droite */}
          <g className="beer-cap-pop" style={{ transformOrigin: '50px 12px' }}>
            <g transform="translate(50 12) rotate(36)">
              {/* Jupe crantée de la capsule */}
              <path
                d="M-8.5 1L-7.2 4.8L-4 3.8L-2 5.6L0 4.2L2 5.6L4 3.8L7.2 4.8L8.5 1Z"
                fill="#B91C1C"
                stroke={strokeColor}
                strokeWidth="2"
                strokeLinejoin="round"
              />
              {/* Dessus bombé rouge vif */}
              <ellipse
                cx="0"
                cy="0"
                rx="9"
                ry="4.8"
                fill="#EF4444"
                stroke={strokeColor}
                strokeWidth="2.3"
              />
              {/* Reflet métallique */}
              <ellipse cx="0" cy="-0.8" rx="5.5" ry="2.2" fill="#FCA5A5" opacity="0.55" />
            </g>
            {/* Éclats "POP!" autour de la capsule */}
            <path
              d="M55 4L58 2M59 10L62 9M47 4L46 1"
              stroke="#EF4444"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
        </svg>
      );

    // ------------------------------------------------------------------------
    // 5. FAUX-COL : Verre à 80% de mousse débordante + ridicule fond de bière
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
          {/* Corps du grand verre rempli quasi entièrement de mousse */}
          <path
            d="M19 24H45L41.5 54.5C41.2 56.5 39.5 58 37.5 58H26.5C24.5 58 22.8 56.5 22.5 54.5L19 24Z"
            fill="#FFFDF7"
            stroke={strokeColor}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />

          {/* Minuscule fond de bière tout en bas (seulement ~18%) */}
          <path
            d="M21.8 48.5H42.2L41.5 54.5C41.2 56.5 39.5 58 37.5 58H26.5C24.5 58 22.8 56.5 22.5 54.5L21.8 48.5Z"
            fill="#F59E0B"
            stroke={strokeColor}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />

          {/* Ligne comique de niveau dans la mousse */}
          <circle cx="28" cy="38" r="2.2" fill="#E2E8F0" />
          <circle cx="36" cy="42" r="1.8" fill="#E2E8F0" />
          <circle cx="33" cy="32" r="2.5" fill="#F1F5F9" />

          {/* Tour de mousse absurde qui déborde largement du verre */}
          <path
            d="M16 25C13.5 23 14.5 18 18 17.5C18.2 13 22 10 26 11C28 6.5 36.5 6.5 38.5 11C43 10.2 46.5 13.5 46 17.8C49.5 18.5 50.5 23 47.5 25.5C49 28.5 46 31.5 43.8 29.8C43.8 33.5 43.2 37 41.2 37C39.2 37 38.8 32 38.8 28.8C36 30 31.5 29.8 29 28.2C26.2 29.6 22.8 29.4 21 27.6C19.8 31 19 34 17.4 34C15.8 34 15.6 29.5 16 25Z"
            fill="#FFFFFF"
            stroke={strokeColor}
            strokeWidth="2.5"
            strokeLinejoin="round"
            className="beer-foam-blob"
          />

          {/* Petits reflets doux sur la mousse */}
          <path d="M25 14.5C27 12.5 31 12 33 13" stroke="#E2E8F0" strokeWidth="2.2" strokeLinecap="round" />

          {/* Goutte de mousse qui tombe à droite */}
          <path
            d="M47 40C47 40 49.5 43.2 49.5 45C49.5 46.4 48.4 47.5 47 47.5C45.6 47.5 44.5 46.4 44.5 45C44.5 43.2 47 40 47 40Z"
            fill="#FFFFFF"
            stroke={strokeColor}
            strokeWidth="2"
          />
        </svg>
      );

    // ------------------------------------------------------------------------
    // 6. CUL-SEC : Chope retournée à 160° avec éclaboussures dynamiques
    // ------------------------------------------------------------------------
    case 'cul_sec':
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
          {/* Flèche courbe de bascule */}
          <path
            d="M11 26C10 15 19 8 30 9"
            stroke="#EA580C"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeDasharray="4 4"
          />
          <path
            d="M27 6L31.5 9L27.5 12.5"
            stroke="#EA580C"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Jet et éclaboussures de bière qui tombent */}
          <path
            d="M23 41C19 46 18 52 21 56C24 58 29 56 30 51C32 55 37 56 38 52C39 48 35 44 33 41H23Z"
            fill="#F59E0B"
            stroke={strokeColor}
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          <circle cx="14" cy="51" r="2.6" fill="#FBBF24" stroke={strokeColor} strokeWidth="1.8" />
          <circle cx="43" cy="54" r="2.3" fill="#FFFBEB" stroke={strokeColor} strokeWidth="1.6" />
          <circle cx="27" cy="59" r="1.8" fill="#F59E0B" />

          {/* Chope retournée */}
          <g className="beer-flip-mug" transform="rotate(158 34 28)">
            {/* Anse */}
            <path
              d="M44 20H48C50.2 20 51.5 21.8 51.5 24V33C51.5 35.2 50.2 37 48 37H44"
              stroke={strokeColor}
              strokeWidth="3.2"
              strokeLinecap="round"
              fill="none"
            />
            {/* Corps du verre */}
            <rect
              x="23"
              y="15"
              width="21"
              height="27"
              rx="4"
              fill="#FBBF24"
              stroke={strokeColor}
              strokeWidth="2.6"
            />
            {/* Zone vide en haut (en bas visuellement une fois retournée) */}
            <rect x="25.2" y="29" width="16.6" height="10.8" rx="2" fill="#FEF3C7" opacity="0.7" />
            {/* Reflet */}
            <rect x="27" y="19" width="3.2" height="17" rx="1.6" fill="#FFFFFF" opacity="0.65" />
            {/* Mousse qui sort du rebord */}
            <path
              d="M21.5 16C21.5 13 24.5 11.2 27.5 12C29.5 10 34.5 10 36.5 12C39.5 11.2 44.5 12.5 44.5 16C44.5 18 42.5 19 40.5 18.5C38 19.8 34 19.5 32.5 18.5C30 19.8 25.5 19.5 24 18.4C22.5 18.6 21.5 17.5 21.5 16Z"
              fill="#FFFBEB"
              stroke={strokeColor}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
          </g>
        </svg>
      );

    // ------------------------------------------------------------------------
    // 7. MOUSTACHE : Moustache guidon sculptée dans la mousse façon tampon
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
          {/* Macaron tampon d'honneur en arrière-plan */}
          <circle
            cx="32"
            cy="32"
            r="24"
            fill="#FEF3C7"
            stroke="#D97706"
            strokeWidth="2.5"
            strokeDasharray="5 3"
          />
          <circle cx="32" cy="32" r="19.5" fill="#F59E0B" opacity="0.2" />

          {/* Petites étoiles de respect */}
          <circle cx="32" cy="14.5" r="2.2" fill="#D97706" />
          <circle cx="24" cy="16.5" r="1.4" fill="#F59E0B" />
          <circle cx="40" cy="16.5" r="1.4" fill="#F59E0B" />

          {/* Moustache épaisse en mousse crémeuse */}
          <path
            d="M32 30.5C29.5 26 23.5 24.2 18.5 26.8C14.2 29 12.2 33.8 8.8 33.2C6.4 32.8 5.8 30 7.2 28.4C5.2 29.8 4.4 33.5 6.5 36.8C9.2 41 16.5 41.8 22.8 39.2C26.5 37.7 29.8 35.8 32 34.4C34.2 35.8 37.5 37.7 41.2 39.2C47.5 41.8 54.8 41 57.5 36.8C59.6 33.5 58.8 29.8 56.8 28.4C58.2 30 57.6 32.8 55.2 33.2C51.8 33.8 49.8 29 45.5 26.8C40.5 24.2 34.5 26 32 30.5Z"
            fill="#FFFDF9"
            stroke={strokeColor}
            strokeWidth="2.8"
            strokeLinejoin="round"
            className="beer-stache"
          />

          {/* Texture mousseuse & petites bulles sur la moustache */}
          <path
            d="M17 34.2C20.5 35.8 25.5 35.2 28.5 33"
            stroke="#FDE68A"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M47 34.2C43.5 35.8 38.5 35.2 35.5 33"
            stroke="#FDE68A"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="22" cy="30.5" r="1.6" fill="#FEF3C7" />
          <circle cx="42" cy="30.5" r="1.6" fill="#FEF3C7" />
          <circle cx="32" cy="48.5" r="1.8" fill="#D97706" />
        </svg>
      );
  }
}
