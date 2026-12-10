export function WitchArt({ size = 200 }: { size?: number }) {
  const skin = '#a9d98f';
  const skinShade = '#86c06d';
  const robe = '#5b2c8f';
  const robeDark = '#43206b';
  const hat = '#3b1f63';
  const hair = '#2a1542';
  return (
    <svg className="witch-art" width={size} height={size} viewBox="0 0 220 220" aria-hidden="true">
      <ellipse cx="110" cy="212" rx="70" ry="7" fill="rgba(0,0,0,0.35)" />

      <path d="M70 150 Q110 138 150 150 L182 212 L38 212 Z" fill={robe} />
      <path d="M92 146 L110 172 L128 146 Z" fill={robeDark} />
      <path d="M70 152 Q58 178 66 206 L80 206 Q76 180 84 158 Z" fill={robeDark} />

      <path d="M78 104 Q70 140 84 150 L90 120 Z" fill={hair} />
      <path d="M142 104 Q152 140 136 150 L130 120 Z" fill={hair} />

      <circle cx="110" cy="122" r="30" fill={skin} stroke="#1c120a" strokeWidth="2.5" />
      <path d="M86 132 Q110 154 134 132 Q120 148 110 148 Q100 148 86 132 Z" fill={skinShade} opacity="0.6" />
      <circle cx="94" cy="132" r="5" fill="#e98fa3" opacity="0.55" />
      <circle cx="127" cy="132" r="5" fill="#e98fa3" opacity="0.55" />
      <path d="M93 110 L104 113" stroke="#1c120a" strokeWidth="3" strokeLinecap="round" />
      <path d="M128 110 L117 113" stroke="#1c120a" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="100" cy="120" rx="3.6" ry="4.6" fill="#1c120a" />
      <ellipse cx="121" cy="120" rx="3.6" ry="4.6" fill="#1c120a" />
      <circle cx="101.3" cy="118.4" r="1.2" fill="#fff" />
      <circle cx="122.3" cy="118.4" r="1.2" fill="#fff" />
      <path d="M110 121 Q118 130 112 133" fill={skinShade} stroke="#1c120a" strokeWidth="2" strokeLinejoin="round" />
      <path d="M98 138 Q110 147 123 137" fill="none" stroke="#1c120a" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M114 141.5 L116 146 L118.5 140.5" fill="#fff" stroke="#1c120a" strokeWidth="1.2" />

      <ellipse cx="110" cy="96" rx="60" ry="12" fill={hat} stroke="#1c120a" strokeWidth="2.5" />
      <path d="M80 94 L104 28 Q112 14 132 22 Q150 30 158 44 Q140 36 132 40 L140 94 Z" fill={hat} stroke="#1c120a" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M83 84 L137 84 L139 94 L81 94 Z" fill="#d9a441" stroke="#1c120a" strokeWidth="2" />
      <rect x="102" y="82" width="16" height="13" rx="2" fill="none" stroke="#1c120a" strokeWidth="2.5" />
      <circle cx="150" cy="46" r="3" fill="#f0c46a" className="witch-spark" />

      <g className="witch-toast">
        <path d="M146 154 Q170 140 170 112 L182 110 Q186 146 154 166 Z" fill={robe} stroke="#1c120a" strokeWidth="2" strokeLinejoin="round" />
        <g className="witch-mug">
          <rect x="156" y="60" width="34" height="46" rx="5" fill="#f2a93b" stroke="#1c120a" strokeWidth="2.5" />
          <rect x="161" y="66" width="6" height="34" rx="3" fill="#fff" opacity="0.35" />
          <path d="M190 70 Q204 70 204 84 Q204 98 190 98" fill="none" stroke="#1c120a" strokeWidth="6" strokeLinecap="round" />
          <path d="M190 70 Q204 70 204 84 Q204 98 190 98" fill="none" stroke="#f7d38a" strokeWidth="2.5" strokeLinecap="round" />
          <g className="witch-foam">
            <circle cx="160" cy="60" r="8" fill="#fffaf0" stroke="#1c120a" strokeWidth="2" />
            <circle cx="172" cy="55" r="10" fill="#fffaf0" stroke="#1c120a" strokeWidth="2" />
            <circle cx="185" cy="59" r="8" fill="#fffaf0" stroke="#1c120a" strokeWidth="2" />
            <rect x="156" y="58" width="34" height="9" fill="#fffaf0" />
            <path d="M188 66 Q190 74 187 78" fill="none" stroke="#fffaf0" strokeWidth="4" strokeLinecap="round" />
          </g>
        </g>
        <circle cx="174" cy="108" r="9" fill={skin} stroke="#1c120a" strokeWidth="2.5" />
      </g>
    </svg>
  );
}
