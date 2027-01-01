// Custom SVG artwork inspired by Jesus the Living Bread Church's wooden slat cross
// and 5-piece worship team stage setup. Theme-aware for light and dark modes.

const SLAT_ROWS = [
  [3, 88, 0], [5, 86, 1], [1, 89, 2], [7, 83, 0], [4, 87, 3],
  [2, 90, 1], [6, 85, 2], [3, 88, 0], [8, 84, 3], [1, 87, 1],
  [5, 89, 2], [3, 85, 0], [7, 88, 3], [2, 86, 1], [4, 90, 2],
  [6, 83, 0], [1, 88, 3], [5, 86, 1], [3, 89, 2], [7, 85, 0],
  [2, 87, 3], [4, 88, 1], [6, 84, 2], [3, 89, 0], [5, 86, 3],
  [1, 88, 1], [4, 85, 2],
];

/** The wooden slat wall with glowing white cross shining through. */
export function SlatCross({ class: cls = '', id = 'sc' }) {
  const clipId = `slat-clip-${id}`;
  return (
    <svg class={`slats ${cls}`} viewBox="0 0 100 132" aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          {SLAT_ROWS.map(([x, w], i) => (
            <rect key={i} x={x} y={i * 4.8 + 1} width={w} height="4.1" rx="0.6" />
          ))}
        </clipPath>
      </defs>
      <g>
        {SLAT_ROWS.map(([x, w, tone], i) => (
          <rect key={i} class={`w${tone}`} x={x} y={i * 4.8 + 1} width={w} height="4.1" rx="0.6" />
        ))}
      </g>
      <g clip-path={`url(#${clipId})`}>
        <rect class="cross" x="46" y="14" width="8" height="114" rx="1" />
        <rect class="cross" x="24" y="42" width="52" height="8" rx="1" />
      </g>
      {/* subtle halo behind the glowing cross */}
      <rect class="cross-glow" x="45" y="14" width="10" height="114" rx="2" opacity="0.22" />
      <rect class="cross-glow" x="24" y="41" width="52" height="10" rx="2" opacity="0.22" />
    </svg>
  );
}

/** Individual worship team member silhouettes matching the church stage setup. */
function BandSilhouettes({ offsetY = 0 }) {
  return (
    <g class="band-sil" transform={`translate(0 ${offsetY})`}>
      {/* 1. Drummer seated on cajon/drum kit */}
      <g transform="translate(52 74)">
        {/* cymbals & stands */}
        <line class="gear" x1="-18" y1="68" x2="-18" y2="26" stroke-width="1.6" />
        <line class="gear" x1="-22" y1="68" x2="-14" y2="68" stroke-width="1.4" />
        <ellipse cx="-18" cy="25" rx="9" ry="1.8" class="gear-fill" />
        <line class="gear" x1="18" y1="68" x2="18" y2="16" stroke-width="1.6" />
        <line class="gear" x1="14" y1="68" x2="22" y2="68" stroke-width="1.4" />
        <ellipse cx="18" cy="15" rx="10" ry="1.9" class="gear-fill" />
        {/* snare & cajon */}
        <rect x="-11" y="40" width="22" height="5" rx="1.5" class="gear-fill" />
        <rect x="-9" y="52" width="18" height="16" rx="2" class="gear-fill" opacity="0.85" />
        {/* head & torso */}
        <circle cx="0" cy="14" r="6" />
        <path d="M-3 20h6l8 6 4 14-5 2-4-11v13h9v24h-6v-19h-14v19h-6V44h9V31l-4 11-5-2 4-14z" />
        {/* sticks */}
        <line class="gear" x1="-12" y1="36" x2="-3" y2="41" stroke-width="1.5" stroke-linecap="round" />
        <line class="gear" x1="12" y1="36" x2="3" y2="41" stroke-width="1.5" stroke-linecap="round" />
      </g>

      {/* 2. Standing Guitarist (left) with mic stand */}
      <g transform="translate(128 60)">
        <line class="gear" x1="0" y1="82" x2="0" y2="19" stroke-width="1.6" />
        <path class="gear" d="M-8 82l8-4 8 4" fill="none" stroke-width="1.5" />
        <circle cx="0" cy="19" r="2.2" class="gear-fill" />
        {/* body */}
        <circle cx="0" cy="12" r="6.2" />
        <path d="M-4 19h8l10 8 4 18-5 2-5-14v21l3 28h-7l-4-24-4 24h-7l3-28V33l-5 14-5-2 4-18z" />
        {/* guitar */}
        <g transform="rotate(-18 2 44)">
          <rect x="-11" y="38" width="22" height="12" rx="6" class="gear-fill" />
          <circle cx="-3" cy="44" r="3.5" class="gear-cut" opacity="0.25" />
          <rect x="10" y="42" width="26" height="2.8" rx="1" class="gear-fill" />
        </g>
      </g>

      {/* 3. Center Worship Leader / Female Guitarist (in front of cross) */}
      <g transform="translate(200 58)">
        <circle cx="0" cy="12" r="6.2" />
        {/* long hair */}
        <path d="M-6 12c0 6-3 12-4 17l4 1 3-9h2l3 9 4-1c-1-5-4-11-4-17z" />
        <path d="M-4 19h8l9 8 5 18-5 2-5-14v21l3 30h-7l-4-25-4 25h-7l3-30V33l-5 14-5-2 5-18z" />
        {/* guitar */}
        <g transform="rotate(-19 2 45)">
          <rect x="-11" y="39" width="22" height="12" rx="6" class="gear-fill" />
          <rect x="10" y="43" width="26" height="2.8" rx="1" class="gear-fill" />
        </g>
      </g>

      {/* 4. Standing Guitarist / Bassist (right) with music stand */}
      <g transform="translate(272 60)">
        {/* music stand */}
        <line class="gear" x1="-18" y1="82" x2="-18" y2="38" stroke-width="1.6" />
        <path class="gear" d="M-26 82l8-4 8 4" fill="none" stroke-width="1.5" />
        <rect x="-30" y="32" width="24" height="14" rx="1.5" class="gear-fill" />
        {/* body */}
        <circle cx="0" cy="12" r="6.2" />
        <path d="M-4 19h8l10 8 5 18-5 2-6-14v21l3 28h-7l-4-24-4 24h-7l3-28V33l-5 14-5-2 4-18z" />
        {/* guitar / bass */}
        <g transform="rotate(-22 2 44)">
          <rect x="-11" y="38" width="23" height="12" rx="6" class="gear-fill" />
          <rect x="11" y="42" width="30" height="2.8" rx="1" class="gear-fill" />
        </g>
      </g>

      {/* 5. Keyboardist (far right) on X-stand with boom mic */}
      <g transform="translate(346 60)">
        {/* boom mic */}
        <line class="gear" x1="-22" y1="82" x2="-22" y2="42" stroke-width="1.4" />
        <line class="gear" x1="-22" y1="42" x2="-4" y2="20" stroke-width="1.5" stroke-linecap="round" />
        <circle cx="-3" cy="19" r="2.2" class="gear-fill" />
        {/* body */}
        <circle cx="0" cy="12" r="6.2" />
        <path d="M-4 19h8l10 8 3 17h-5l-4-12v14h-16V32l-4 12h-5l3-17z" />
        <path d="M-8 50h6v32h-6zM2 50h6v32H2z" />
        {/* keyboard & X-stand */}
        <rect x="-28" y="46" width="56" height="5" rx="1.5" class="gear-fill" />
        <line class="gear" x1="-16" y1="51" x2="16" y2="82" stroke-width="2.4" stroke-linecap="round" />
        <line class="gear" x1="16" y1="51" x2="-16" y2="82" stroke-width="2.4" stroke-linecap="round" />
      </g>
    </g>
  );
}

/** Full church stage scene: truss rail, warm spotlights, wooden slat cross, and 5-piece worship team. */
export function StageBand({ class: cls = '', id = 'sb' }) {
  const spots = [52, 128, 200, 272, 346];
  return (
    <svg class={`stage-band ${cls}`} viewBox="0 0 400 165" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <defs>
        <linearGradient id={`beam-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffd97d" stop-opacity="0.46" />
          <stop offset="70%" stop-color="#ffd97d" stop-opacity="0.12" />
          <stop offset="100%" stop-color="#ffd97d" stop-opacity="0" />
        </linearGradient>
      </defs>
      {/* overhead rail */}
      <rect class="rail" x="14" y="6" width="372" height="3" rx="1.5" />
      {/* light beams behind band */}
      {spots.map((x, i) => (
        <g key={i}>
          <polygon points={`${x - 4},10 ${x + 4},10 ${x + 28},148 ${x - 28},148`} fill={`url(#beam-${id})`} />
          <rect class="lamp" x={x - 5} y="8" width="10" height="5" rx="1.2" />
        </g>
      ))}
      {/* wooden slat cross behind center worship leader */}
      <g transform="translate(154 17) scale(0.92 0.96)">
        <SlatCross id={`${id}-cross`} />
      </g>
      {/* floor ellipse */}
      <ellipse class="stage-floor" cx="200" cy="147" rx="184" ry="8" />
      {/* worship team silhouettes */}
      <BandSilhouettes offsetY={4} />
    </svg>
  );
}

/** Compact silhouette strip without spotlights (for subtle headers/footers on Storage, Welcome, etc.). */
export function BandStrip({ class: cls = '' }) {
  return (
    <svg class={`band-strip ${cls}`} viewBox="0 0 400 94" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <BandSilhouettes offsetY={-54} />
    </svg>
  );
}
