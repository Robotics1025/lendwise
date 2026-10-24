/**
 * Animated welcome illustration: a phone receiving mobile money, with coins and sparkles drifting.
 * Inline SVG (crisp, a few hundred bytes, follows the theme) rather than a GIF. The motion is slow
 * and stops entirely for people who ask for reduced motion (see globals.css).
 */
export function WelcomeArt({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 300 200" aria-hidden="true" className={className}>
      <path
        d="M58 120c-6-50 36-92 98-96 64-4 122 26 128 78 6 50-34 88-98 92-66 4-122-24-128-74Z"
        className="fill-[#FCE3D3] dark:fill-white/5"
      />
      <path d="M248 40c14 8 18 24 10 36" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="4 6" strokeLinecap="round" opacity=".5" />

      {/* phone */}
      <g className="anim-float">
        <g transform="rotate(-8 150 104)">
          <rect x="112" y="28" width="84" height="156" rx="16" className="fill-white dark:fill-[#0B1724]" stroke="currentColor" strokeWidth="3" />
          <rect x="139" y="36" width="30" height="6" rx="3" fill="currentColor" />
          <rect x="124" y="54" width="60" height="42" rx="9" fill="#22D172" />
          <path d="m140 75 8 8 16-16" fill="none" stroke="#07213C" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" className="anim-draw" />
          <rect x="124" y="108" width="60" height="7" rx="3.5" fill="currentColor" opacity=".8" />
          <rect x="132" y="122" width="44" height="6" rx="3" fill="currentColor" opacity=".35" />
          <rect x="128" y="146" width="52" height="18" rx="9" fill="#07213C" />
          <rect x="140" y="153" width="28" height="4" rx="2" fill="#22D172" />
        </g>
      </g>

      {/* coins */}
      <g className="anim-float-slow">
        <ellipse cx="70" cy="150" rx="24" ry="8" fill="#F59565" stroke="currentColor" strokeWidth="2.5" />
        <path d="M46 142v8c0 4.4 10.7 8 24 8s24-3.6 24-8v-8" fill="#F59565" stroke="currentColor" strokeWidth="2.5" />
        <ellipse cx="70" cy="142" rx="24" ry="8" fill="#FBB48F" stroke="currentColor" strokeWidth="2.5" />
        <ellipse cx="84" cy="124" rx="19" ry="6.5" fill="#22D172" stroke="currentColor" strokeWidth="2.5" />
        <path d="M65 118v6c0 3.6 8.5 6.5 19 6.5s19-2.9 19-6.5v-6" fill="#22D172" stroke="currentColor" strokeWidth="2.5" />
        <ellipse cx="84" cy="118" rx="19" ry="6.5" fill="#7FE8AE" stroke="currentColor" strokeWidth="2.5" />
      </g>

      {/* receipt */}
      <g className="anim-float" style={{ animationDelay: "1.4s" }}>
        <g transform="rotate(10 240 120)">
          <path d="M218 92h44v62l-5.5-4-5.5 4-5.5-4-5.5 4-5.5-4-5.5 4-5.5-4-5.5 4Z" className="fill-white dark:fill-[#0B1724]" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M227 108h26M227 119h20M227 130h23" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M227 142h14" stroke="#F59565" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      </g>

      {/* sparkles */}
      <path d="M44 66l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z" fill="#22D172" className="anim-twinkle" />
      <path d="M222 40l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill="#F59565" className="anim-twinkle" style={{ animationDelay: "0.8s" }} />
      <circle cx="262" cy="176" r="4" fill="#22D172" className="anim-twinkle" style={{ animationDelay: "1.6s" }} />
    </svg>
  );
}
