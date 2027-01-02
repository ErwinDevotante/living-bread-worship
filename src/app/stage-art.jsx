// Custom SVG artwork inspired by Jesus the Living Bread Church's real sanctuary:
// warm staggered cedar/walnut wood slat wall with soft backlit white cross,
// matte charcoal accent wall with fairy string lights & glowing "Jesus" script,
// left projection screen glow, 4 warm ceiling spotlights, podium with JLBC crest,
// and 5-piece worship team. Theme-aware for light, dark, and OLED modes.

const SLAT_ROWS = [
  [3, 90, 0], [6, 86, 2], [2, 92, 1], [8, 84, 3], [4, 89, 0],
  [1, 91, 2], [7, 85, 1], [3, 90, 3], [6, 86, 0], [2, 91, 2],
  [5, 88, 1], [2, 87, 3], [8, 84, 0], [3, 89, 2], [5, 90, 1],
  [7, 83, 3], [2, 90, 0], [6, 86, 2], [4, 91, 1], [8, 85, 3],
  [2, 88, 0], [5, 89, 2], [7, 84, 1], [3, 90, 3], [6, 86, 0],
  [2, 89, 2], [5, 86, 1],
];

/** The warm cedar/walnut wood slat wall with a softly backlit ivory cross shining through. */
export function SlatCross({ class: cls = '', id = 'sc' }) {
  const clipId = `slat-clip-${id}`;
  const glowId = `cross-halo-${id}`;
  const beamId = `cross-core-${id}`;
  return (
    <svg class={`slats ${cls}`} viewBox="0 0 100 132" aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          {SLAT_ROWS.map(([x, w], i) => (
            <rect key={i} x={x} y={i * 4.8 + 1} width={w} height="3.85" rx="0.7" />
          ))}
        </clipPath>
        <radialGradient id={glowId} cx="50%" cy="36%" r="54%">
          <stop offset="0%" stop-color="#fffdf4" stop-opacity="0.78" />
          <stop offset="35%" stop-color="#ffe7a8" stop-opacity="0.34" />
          <stop offset="72%" stop-color="#e9a955" stop-opacity="0.08" />
          <stop offset="100%" stop-color="#e9a955" stop-opacity="0" />
        </radialGradient>
        <linearGradient id={beamId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffffff" />
          <stop offset="65%" stop-color="#fff9ec" />
          <stop offset="100%" stop-color="#f7ecd4" />
        </linearGradient>
      </defs>
      {/* warm recessed backlight behind the wooden slats */}
      <ellipse cx="50" cy="48" rx="44" ry="52" fill={`url(#${glowId})`} />
      {/* subtle dark backing behind the recessed slats */}
      <g class="slat-shadow">
        {SLAT_ROWS.map(([x, w], i) => (
          <rect key={i} x={x} y={i * 4.8 + 1.8} width={w} height="3.85" rx="0.7" opacity="0.22" />
        ))}
      </g>
      {/* staggered horizontal cedar/walnut wood slats */}
      <g>
        {SLAT_ROWS.map(([x, w, tone], i) => (
          <rect key={i} class={`w${tone}`} x={x} y={i * 4.8 + 1} width={w} height="3.85" rx="0.7" />
        ))}
      </g>
      {/* recessed glowing white cross softly masked to the slats & gaps */}
      <g class="cross-soft-back" opacity="0.42">
        <rect x="44" y="13" width="12" height="114" rx="3" fill="#fff7e2" />
        <rect x="22" y="40" width="56" height="12" rx="3" fill="#fff7e2" />
      </g>
      <g clip-path={`url(#${clipId})`}>
        <rect class="cross" x="45.5" y="14" width="9" height="112" rx="1.2" fill={`url(#${beamId})`} />
        <rect class="cross" x="23.5" y="41.5" width="53" height="9" rx="1.2" fill={`url(#${beamId})`} />
      </g>
    </svg>
  );
}

/** Individual 5-piece worship team member silhouettes matching the JLBC sanctuary layout. */
function BandSilhouettes({ offsetY = 0, showPodium = false }) {
  return (
    <g class="band-sil" transform={`translate(0 ${offsetY})`}>
      {/* 1. Drummer seated on kit/cajon (far left) */}
      <g transform="translate(52 74)">
        <line class="gear" x1="-18" y1="68" x2="-18" y2="26" stroke-width="1.5" />
        <line class="gear" x1="-22" y1="68" x2="-14" y2="68" stroke-width="1.4" />
        <ellipse cx="-18" cy="25" rx="9" ry="1.8" class="gear-fill" />
        <line class="gear" x1="18" y1="68" x2="18" y2="17" stroke-width="1.5" />
        <line class="gear" x1="14" y1="68" x2="22" y2="68" stroke-width="1.4" />
        <ellipse cx="18" cy="16" rx="10" ry="1.9" class="gear-fill" />
        <rect x="-11" y="41" width="22" height="5" rx="1.5" class="gear-fill" />
        <rect x="-9" y="52" width="18" height="16" rx="2" class="gear-fill" opacity="0.88" />
        <circle cx="0" cy="14" r="5.8" />
        <path d="M-3 20h6l8 6 4 14-5 2-4-11v13h9v24h-6v-19h-14v19h-6V44h9V31l-4 11-5-2 4-14z" />
        <line class="gear" x1="-12" y1="36" x2="-3" y2="41" stroke-width="1.4" stroke-linecap="round" />
        <line class="gear" x1="12" y1="36" x2="3" y2="41" stroke-width="1.4" stroke-linecap="round" />
      </g>

      {/* 2. Electric Guitarist (left) with mic stand */}
      <g transform="translate(142 61)">
        <line class="gear" x1="-1" y1="81" x2="-1" y2="19" stroke-width="1.4" />
        <path class="gear" d="M-8 81l7-3.5 7 3.5" fill="none" stroke-width="1.4" />
        <circle cx="-1" cy="19" r="2.1" class="gear-fill" />
        <circle cx="0" cy="12" r="5.9" />
        <path d="M-4 19h8l10 8 4 18-5 2-5-14v21l3 27h-7l-4-23-4 23h-7l3-27V33l-5 14-5-2 4-18z" />
        <g transform="rotate(-17 2 44)">
          <rect x="-11" y="38" width="22" height="11.5" rx="5.5" class="gear-fill" />
          <rect x="10" y="42" width="25" height="2.6" rx="1" class="gear-fill" />
        </g>
      </g>

      {/* 3. Center Worship Leader at podium in front of the glowing slat cross */}
      <g transform="translate(200 57)">
        <circle cx="0" cy="11.5" r="6.2" />
        <path d="M-4.5 18.5h9l10 8 4 18-5 2-5-13v22l3 29h-7l-4-24-4 24h-7l3-29V33l-5 13-5-2 4-18z" />
        <circle cx="1" cy="22" r="1.9" class="gear-fill" />
        {showPodium && (
          <g class="podium-group">
            <rect x="-15" y="42" width="30" height="4" rx="1.2" class="podium-top" />
            <path d="M-12 46h24l-2.5 39h-19z" class="podium-body" />
            <circle cx="0" cy="61" r="6.6" class="podium-seal-ring" />
            <circle cx="0" cy="61" r="4.6" class="podium-seal-inner" />
            <rect x="-0.8" y="57.6" width="1.6" height="6.8" rx="0.4" fill="#fff9ea" />
            <rect x="-2.6" y="59.4" width="5.2" height="1.5" rx="0.4" fill="#fff9ea" />
          </g>
        )}
      </g>

      {/* 4. Bassist (right) with music stand */}
      <g transform="translate(258 61)">
        <line class="gear" x1="-18" y1="81" x2="-18" y2="38" stroke-width="1.4" />
        <path class="gear" d="M-25 81l7-3.5 7 3.5" fill="none" stroke-width="1.4" />
        <rect x="-29" y="32" width="22" height="13" rx="1.5" class="gear-fill" />
        <circle cx="0" cy="12" r="5.9" />
        <path d="M-4 19h8l10 8 5 18-5 2-6-14v21l3 27h-7l-4-23-4 23h-7l3-27V33l-5 14-5-2 4-18z" />
        <g transform="rotate(-21 2 44)">
          <rect x="-11" y="38" width="23" height="11.5" rx="5.5" class="gear-fill" />
          <rect x="11" y="42" width="29" height="2.6" rx="1" class="gear-fill" />
        </g>
      </g>

      {/* 5. Keyboardist (far right) on X-stand with boom mic */}
      <g transform="translate(346 60)">
        <line class="gear" x1="-22" y1="82" x2="-22" y2="42" stroke-width="1.3" />
        <line class="gear" x1="-22" y1="42" x2="-4" y2="20" stroke-width="1.4" stroke-linecap="round" />
        <circle cx="-3" cy="19" r="2.1" class="gear-fill" />
        <circle cx="0" cy="12" r="6" />
        <path d="M-4 19h8l10 8 3 17h-5l-4-12v14h-16V32l-4 12h-5l3-17z" />
        <path d="M-8 50h6v32h-6zM2 50h6v32H2z" />
        <rect x="-28" y="46" width="56" height="5.2" rx="1.5" class="gear-fill" />
        <line class="gear" x1="-16" y1="51" x2="16" y2="82" stroke-width="2.3" stroke-linecap="round" />
        <line class="gear" x1="16" y1="51" x2="-16" y2="82" stroke-width="2.3" stroke-linecap="round" />
      </g>
    </g>
  );
}

/** Full JLBC sanctuary stage scene inspired by the church front/stage photo. */
export function StageBand({ class: cls = '', id = 'sb' }) {
  const spots = [76, 152, 248, 336];
  const lights = [260, 276, 294, 312, 330, 348, 366];
  return (
    <svg class={`stage-band ${cls}`} viewBox="0 0 400 168" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <defs>
        <linearGradient id={`beam-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffe59a" stop-opacity="0.34" />
          <stop offset="55%" stop-color="#ffd570" stop-opacity="0.1" />
          <stop offset="100%" stop-color="#ffd570" stop-opacity="0" />
        </linearGradient>
        <linearGradient id={`scr-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#d8ecf5" stop-opacity="0.45" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0.06" />
        </linearGradient>
        <radialGradient id={`jesus-glow-${id}`} cx="50%" cy="50%" r="55%">
          <stop offset="0%" stop-color="#fff4c4" stop-opacity="0.32" />
          <stop offset="100%" stop-color="#fff4c4" stop-opacity="0" />
        </radialGradient>
      </defs>

      {/* sanctuary back walls: soft projection screen (left) + matte charcoal accent wall (right) */}
      <rect class="wall-screen" x="18" y="18" width="136" height="90" rx="4" />
      <rect x="20" y="20" width="132" height="86" rx="3" fill={`url(#scr-${id})`} />
      {/* subtle projection lyric glow */}
      <g class="scr-lines" opacity="0.42">
        <rect x="52" y="45" width="66" height="3" rx="1.5" />
        <rect x="44" y="54" width="82" height="3" rx="1.5" />
        <rect x="58" y="63" width="54" height="3" rx="1.5" />
      </g>

      <rect class="wall-accent" x="236" y="18" width="146" height="128" rx="4" />
      {/* delicate warm hanging fairy string lights on right accent wall */}
      <g class="fairy-lights">
        {lights.map((lx, i) => {
          const drop = [24, 34, 28, 38, 26, 35, 25][i];
          return (
            <g key={i}>
              <line x1={lx} y1="18" x2={lx} y2={18 + drop} stroke="#ffd98a" stroke-opacity="0.28" stroke-width="0.6" />
              <circle cx={lx} cy={18 + drop * 0.55} r="1" fill="#ffe7ad" opacity="0.65" />
              <circle cx={lx} cy={18 + drop} r="1.4" fill="#fff2cc" opacity="0.9" />
            </g>
          );
        })}
      </g>
      {/* glowing cream/gold "Jesus" script motif */}
      <ellipse cx="308" cy="64" rx="46" ry="20" fill={`url(#jesus-glow-${id})`} />
      <text class="jesus-script" x="308" y="70" text-anchor="middle">Jesus</text>

      {/* overhead ceiling rail & 4 warm recessed spotlights */}
      <rect class="rail" x="14" y="6" width="372" height="3" rx="1.5" />
      {spots.map((x, i) => (
        <g key={i}>
          <polygon points={`${x - 4},10 ${x + 4},10 ${x + 36},148 ${x - 36},148`} fill={`url(#beam-${id})`} />
          <rect class="lamp" x={x - 5} y="8" width="10" height="4.5" rx="1.2" />
        </g>
      ))}

      {/* center wooden slat wall with backlit white cross */}
      <g transform="translate(152 17) scale(0.96 0.96)">
        <SlatCross id={`${id}-cross`} />
      </g>

      {/* floor */}
      <ellipse class="stage-floor" cx="200" cy="150" rx="184" ry="8" />

      {/* 5-piece worship band with center podium */}
      <BandSilhouettes offsetY={5} showPodium />
    </svg>
  );
}

/** Compact silhouette strip without spotlights (for subtle headers/footers on Storage, Home, etc.). */
export function BandStrip({ class: cls = '' }) {
  return (
    <svg class={`band-strip ${cls}`} viewBox="0 0 400 94" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <BandSilhouettes offsetY={-54} showPodium />
    </svg>
  );
}
