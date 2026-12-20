export function PaperArtwork() {
  return <svg className="paper-art" viewBox="0 0 320 210" fill="none" aria-hidden="true">
    <defs>
      <filter id="paper-shadow" x="-40%" y="-40%" width="180%" height="190%"><feGaussianBlur stdDeviation="8" /></filter>
      <linearGradient id="sheet" x1="80" y1="20" x2="230" y2="190" gradientUnits="userSpaceOnUse"><stop stopColor="#fff"/><stop offset="1" stopColor="#eef0ff"/></linearGradient>
    </defs>
    <ellipse cx="163" cy="183" rx="99" ry="11" fill="#4c53a6" opacity=".13" filter="url(#paper-shadow)" />
    <g transform="rotate(-12 150 107)"><rect x="79" y="30" width="134" height="156" rx="10" fill="#b9c0f5" stroke="#a3ace9"/><path d="M96 55h76M96 66h95M96 77h80M96 88h94" stroke="#929ee3" strokeWidth="4" strokeLinecap="round"/></g>
    <g transform="rotate(9 172 104)"><rect x="108" y="25" width="134" height="159" rx="10" fill="url(#sheet)" stroke="#c7cdf0" strokeWidth="1.5"/>
      <rect x="124" y="43" width="52" height="7" rx="3.5" fill="#535ed2"/>
      <path d="M125 65h98M125 77h88M125 89h98M125 101h70M125 125h98M125 137h92M125 149h68" stroke="#c4caeb" strokeWidth="4" strokeLinecap="round"/>
    </g>
    <circle cx="261" cy="57" r="17" fill="#5a63d9"/><path d="m254 57 5 5 9-10" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M55 98v12m-6-6h12M273 130v9m-4.5-4.5h9" stroke="#929ce4" strokeWidth="2" strokeLinecap="round"/>
  </svg>
}
