import type { ReactNode } from 'react'
import s from './StepPicture.module.css'

/* One drawing per tag and per variant (tags.json: file name tag or tag-variant). The board's lower third
   stays quiet because the step text sits over it. Everything is drawn in a 640 × 340 box. */

const delay = (sec: number) => ({ animationDelay: `${sec}s` })

function Scissors({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle cx="0" cy="10" r="13" className={s.line} />
      <circle cx="0" cy="38" r="13" className={s.line} />
      <path d="M10 18 L70 4 M10 30 L70 44" className={s.line} />
    </g>
  )
}

function Needle({ x, y, angle = -35 }: { x: number; y: number; angle?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`}>
      <line x1="0" y1="0" x2="80" y2="0" className={s.line} />
      <ellipse cx="72" cy="0" rx="5" ry="2" className={s.sunk} />
    </g>
  )
}

function Iron({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 60 h130 a10 10 0 0 0 10 -10 c0 -40 -34 -64 -88 -64 h-28 a20 20 0 0 0 -20 20 z" className={s.inkFill} />
      <path d="M52 -14 v-22 h40" className={s.line} />
    </g>
  )
}

function Pin({ x, y, angle = 0, d = 0 }: { x: number; y: number; angle?: number; d?: number }) {
  return (
    <g className={s.pop} style={delay(d)}>
      <g transform={`translate(${x} ${y}) rotate(${angle})`}>
        <line x1="0" y1="0" x2="0" y2="62" className={s.thin} />
        <circle cx="0" cy="0" r="7" className={s.orangeFill} />
      </g>
    </g>
  )
}

function Foot({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-10" y="-90" width="20" height="70" rx="4" className={s.inkFill} />
      <path d="M-28 -20 h56 l10 16 h-76 z" className={s.inkFill} />
    </g>
  )
}

function Tee() {
  return <path d="M250 80 L295 60 H345 L390 80 L430 120 L402 140 L384 126 V218 H256 V126 L238 140 L210 120 Z" className={s.g} />
}

function Fabric({ x = 150, y = 50, w = 340, h = 170 }: { x?: number; y?: number; w?: number; h?: number }) {
  return <rect x={x} y={y} width={w} height={h} rx="10" className={s.g} />
}

function Drop({ x, y, d }: { x: number; y: number; d: number }) {
  return (
    <g className={s.drop} style={delay(d)}>
      <path transform={`translate(${x} ${y})`} d="M0 0 C6 10 10 16 10 22 A10 10 0 0 1 -10 22 C-10 16 -6 10 0 0 Z" className={s.tealFill} />
    </g>
  )
}

const PICTURES: Record<string, ReactNode> = {
  'prepare-wash': (
    <>
      <Tee />
      <Drop x={290} y={12} d={0} />
      <Drop x={350} y={18} d={0.9} />
    </>
  ),
  'prepare-flatten': (
    <>
      <Tee />
      <rect x="292" y="120" width="56" height="40" rx="18" className={s.sunk} />
      <g className={s.slideL}>
        <line x1="270" y1="190" x2="240" y2="190" className={s.seam} />
      </g>
      <g className={s.slideR}>
        <line x1="370" y1="190" x2="400" y2="190" className={s.seam} />
      </g>
    </>
  ),
  measure: (
    <>
      <Fabric y={80} />
      <rect x="150" y="46" width="290" height="26" rx="3" className={`${s.orangeFill} ${s.extend}`} />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <line key={i} x1={166 + i * 30} y1="46" x2={166 + i * 30} y2="58" className={s.thin} />
      ))}
      <rect x="436" y="30" width="64" height="58" rx="12" className={s.inkFill} />
    </>
  ),
  'mark-line': (
    <>
      <Fabric />
      <line x1="170" y1="135" x2="470" y2="135" className={`${s.seam} ${s.dash}`} />
      <line x1="170" y1="135" x2="470" y2="135" pathLength={1} className={`${s.accent} ${s.draw}`} />
    </>
  ),
  'mark-around_damage': (
    <>
      <Fabric />
      <ellipse cx="320" cy="135" rx="26" ry="16" className={s.hole} />
      <circle cx="320" cy="135" r="52" className={`${s.accent} ${s.dash} ${s.march}`} />
    </>
  ),
  'mark-pattern': (
    <>
      <Fabric />
      <path d="M250 80 h140 l-20 110 h-100 z" className={s.paper} />
      <path d="M240 70 h160 l-22 130 h-116 z" className={`${s.accent} ${s.dash} ${s.march}`} />
    </>
  ),
  'cut-straight': (
    <>
      <rect x="200" y="30" width="150" height="190" rx="10" className={s.g} />
      <line x1="170" y1="130" x2="380" y2="130" className={`${s.accent} ${s.dash}`} />
      <g className={s.moveX}>
        <Scissors x={330} y={106} />
      </g>
    </>
  ),
  'cut-curve': (
    <>
      <Fabric />
      <path d="M170 170 C 240 70, 330 70, 400 140 S 470 180, 480 120" className={`${s.accent} ${s.dash}`} />
      <g className={s.moveX}>
        <Scissors x={380} y={96} />
      </g>
    </>
  ),
  'cut-circle': (
    <>
      <Fabric />
      <circle cx="300" cy="135" r="62" className={`${s.accent} ${s.dash} ${s.march}`} />
      <Scissors x={372} y={110} />
    </>
  ),
  'cut-around_damage': (
    <>
      <Fabric />
      <ellipse cx="420" cy="170" rx="22" ry="14" className={s.hole} />
      <rect x="190" y="70" width="170" height="110" className={`${s.accent} ${s.dash} ${s.march}`} />
      <Scissors x={364} y={46} />
    </>
  ),
  'cut-strips': (
    <>
      {[0, 1, 2].map((i) => (
        <rect key={i} x="170" y={50 + i * 44} width="300" height="34" rx="4" className={s.g} />
      ))}
      <g className={s.slideR}>
        <rect x="170" y="182" width="300" height="34" rx="4" className={s.gDark} />
      </g>
    </>
  ),
  unpick: (
    <>
      <rect x="150" y="60" width="340" height="70" rx="8" className={s.g} />
      <rect x="150" y="130" width="340" height="70" rx="8" className={s.gDark} />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <line key={`s${i}`} className={`${s.seam} ${s.pop}`} style={delay(i * 0.25)} x1={190 + i * 36} y1="130" x2={206 + i * 36} y2="130" />
      ))}
      <g transform="translate(440 120) rotate(-20)">
        <rect x="0" y="-8" width="80" height="16" rx="8" className={s.inkFill} />
        <path d="M0 0 h-40 m0 0 c-10 0 -14 -12 -4 -16" className={s.line} />
      </g>
    </>
  ),
  pin: (
    <>
      <rect x="150" y="70" width="340" height="80" rx="8" className={s.gDark} />
      <rect x="150" y="96" width="340" height="80" rx="8" className={s.g} />
      {[0, 1, 2, 3, 4].map((i) => (
        <Pin key={i} x={200 + i * 60} y={70} angle={-12} d={i * 0.3} />
      ))}
    </>
  ),
  'stitch_hand-running': (
    <>
      <Fabric y={70} h={150} />
      <line x1="170" y1="160" x2="460" y2="160" className={`${s.seam} ${s.dash}`} />
      <g className={s.moveX}>
        <Needle x={380} y={160} />
      </g>
    </>
  ),
  'stitch_hand-back': (
    <>
      <Fabric y={70} h={150} />
      <line x1="170" y1="170" x2="380" y2="170" className={s.seam} />
      <path d="M380 170 C 410 170, 430 140, 450 120" className={s.accent} />
      <g className={s.moveX}>
        <Needle x={420} y={150} />
      </g>
    </>
  ),
  'stitch_hand-whip': (
    <>
      <Fabric y={70} h={110} />
      <rect x="150" y="160" width="340" height="24" rx="6" className={s.gDark} />
      <path
        d="M180 150 c10 50 20 50 26 0 c10 50 20 50 26 0 c10 50 20 50 26 0 c10 50 20 50 26 0 c10 50 20 50 26 0 c10 50 20 50 26 0 c10 50 20 50 26 0 c10 50 20 50 26 0 c10 50 20 50 26 0 c10 50 20 50 26 0"
        pathLength={1}
        className={`${s.accent} ${s.draw}`}
      />
    </>
  ),
  'stitch_hand-blanket': (
    <>
      <Fabric y={60} h={130} />
      <path
        d="M170 190 v-28 h26 v28 m0 -28 h26 v28 m0 -28 h26 v28 m0 -28 h26 v28 m0 -28 h26 v28 m0 -28 h26 v28 m0 -28 h26 v28 m0 -28 h26 v28 m0 -28 h26 v28 m0 -28 h26 v28 m0 -28 h26 v28"
        pathLength={1}
        className={`${s.accent} ${s.draw}`}
      />
    </>
  ),
  'stitch_machine-straight': (
    <>
      <Fabric y={90} h={130} />
      <line x1="170" y1="160" x2="470" y2="160" className={`${s.seam} ${s.dash}`} />
      <g className={s.moveX}>
        <Foot x={300} y={170} />
      </g>
    </>
  ),
  'stitch_machine-zigzag': (
    <>
      <Fabric y={90} h={130} />
      <polyline
        points="170,150 185,170 200,150 215,170 230,150 245,170 260,150 275,170 290,150 305,170 320,150 335,170 350,150 365,170 380,150"
        pathLength={1}
        className={`${s.seam} ${s.draw}`}
      />
      <Foot x={392} y={170} />
    </>
  ),
  'hem-fold': (
    <>
      <Fabric y={50} h={130} />
      <rect x="150" y="160" width="340" height="40" rx="6" className={`${s.gDark} ${s.fold}`} />
    </>
  ),
  'hem-double_fold': (
    <>
      <Fabric y={50} h={130} />
      <rect x="150" y="160" width="340" height="30" rx="6" className={s.gDark} />
      <rect x="150" y="172" width="340" height="26" rx="6" className={`${s.g} ${s.fold}`} />
      <line x1="170" y1="186" x2="470" y2="186" className={`${s.seam} ${s.dashSmall}`} />
    </>
  ),
  'join-sides': (
    <>
      <rect x="226" y="40" width="200" height="180" rx="10" className={s.gDark} />
      <rect x="214" y="52" width="200" height="180" rx="10" className={s.g} />
      <path d="M232 60 V214 M396 60 V214" pathLength={1} className={`${s.accent} ${s.draw}`} />
    </>
  ),
  'join-base': (
    <>
      <path d="M240 50 h160 v160 h-160 z" className={s.g} />
      <ellipse cx="320" cy="50" rx="80" ry="14" className={s.gDark} />
      <line x1="244" y1="200" x2="396" y2="200" pathLength={1} className={`${s.accent} ${s.draw}`} />
    </>
  ),
  'join-panels': (
    <>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <rect
          key={i}
          x={200 + (i % 3) * 82}
          y={50 + Math.floor(i / 3) * 82}
          width="80"
          height="80"
          className={`${i % 2 ? s.gDark : i === 2 ? s.tealFill : s.g} ${s.pop}`}
          style={delay(i * 0.2)}
        />
      ))}
    </>
  ),
  'patch-outside': (
    <>
      <Fabric />
      <ellipse cx="320" cy="135" rx="26" ry="16" className={s.hole} />
      <g className={s.fall}>
        <rect x="272" y="98" width="96" height="74" rx="6" className={s.orangeFill} />
        <rect x="280" y="106" width="80" height="58" rx="4" className={`${s.thin} ${s.dashSmall}`} />
      </g>
    </>
  ),
  'patch-inside': (
    <>
      <g className={s.slideL}>
        <rect x="300" y="96" width="110" height="80" rx="6" className={s.tealFill} />
      </g>
      <path d="M150 50 h340 v170 h-340 z M300 120 a26 16 0 1 0 52 0 a26 16 0 1 0 -52 0 z" fillRule="evenodd" className={s.g} />
    </>
  ),
  'decorate-sashiko': (
    <>
      <rect x="220" y="40" width="200" height="180" rx="8" className={s.g} />
      {[0, 1, 2, 3, 4].map((i) => (
        <line key={i} x1="236" y1={64 + i * 34} x2="404" y2={64 + i * 34} className={`${s.seam} ${s.dashSmall} ${s.pop}`} style={delay(i * 0.25)} />
      ))}
      {[0, 1, 2, 3, 4].map((i) => (
        <line key={`v${i}`} x1={250 + i * 35} y1="54" x2={250 + i * 35} y2="206" className={`${s.seam} ${s.dashSmall}`} />
      ))}
    </>
  ),
  'decorate-embroidery': (
    <>
      <Fabric />
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse key={a} cx="320" cy="104" rx="14" ry="30" transform={`rotate(${a} 320 134)`} pathLength={1} className={`${s.accent} ${s.draw}`} />
      ))}
      <circle cx="320" cy="134" r="10" className={s.tealFill} />
    </>
  ),
  'decorate-applique': (
    <>
      <Tee />
      <circle cx="320" cy="160" r="22" className={s.hole} />
      <g className={s.fall}>
        <path d="M320 196 C 270 160, 280 118, 320 136 C 360 118, 370 160, 320 196 Z" className={s.tealFill} />
        <path d="M320 186 C 282 158, 290 128, 320 144 C 350 128, 358 158, 320 186 Z" className={`${s.thin} ${s.dashSmall}`} />
      </g>
    </>
  ),
  'decorate-fabric_paint': (
    <>
      <Fabric />
      <path d="M260 160 l20 -50 l20 50 l-46 -32 h52 z" className={s.orangeFill} />
      <g className={s.moveX}>
        <g transform="translate(320 150) rotate(-40)">
          <line x1="0" y1="0" x2="90" y2="0" className={s.line} />
          <path d="M-4 -7 q-22 7 0 14 z" className={s.orangeFill} />
        </g>
      </g>
    </>
  ),
  'knot-fringe': (
    <>
      <rect x="170" y="40" width="300" height="70" rx="8" className={s.g} />
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i} className={s.sway} style={delay(i * 0.2)}>
          <path d={`M${190 + i * 58} 110 l12 50 m14 -50 l-12 50 m-2 0 v40`} className={s.line} />
          <circle cx={202 + i * 58} cy="160" r="7" className={s.inkFill} />
        </g>
      ))}
    </>
  ),
  'knot-tie': (
    <>
      <path d="M150 90 C 250 90, 280 130, 320 135" className={`${s.line}`} strokeWidth="18" />
      <path d="M490 90 C 390 90, 360 130, 320 135" className={`${s.line}`} strokeWidth="18" />
      <path d="M300 160 L250 210 M340 160 L390 210" className={s.line} strokeWidth="14" />
      <circle cx="320" cy="140" r="22" className={`${s.g} ${s.pulse}`} />
    </>
  ),
  'braid-yarn': (
    <>
      <rect x="150" y="110" width="140" height="30" rx="6" className={s.g} />
      <path
        d="M290 125 c 14 -24 30 24 44 0 c 14 -24 30 24 44 0 c 14 -24 30 24 44 0 c 14 -24 30 24 44 0"
        pathLength={1}
        className={`${s.teal} ${s.draw}`}
        strokeWidth="12"
      />
    </>
  ),
  'braid-plait': (
    <>
      <path d="M200 70 C 240 110, 280 50, 320 90 S 400 70, 440 110" className={`${s.line}`} strokeWidth="14" />
      <path d="M200 110 C 240 70, 280 130, 320 90 S 400 130, 440 90" pathLength={1} className={`${s.teal} ${s.draw}`} strokeWidth="14" />
      <path d="M200 150 C 240 120, 280 160, 320 130 S 400 160, 440 130" className={s.accent} strokeWidth="14" />
    </>
  ),
  'attach-strap': (
    <>
      <rect x="230" y="90" width="180" height="130" rx="10" className={s.g} />
      <g className={s.fall}>
        <path d="M262 110 V40 Q320 0 378 40 V110" className={s.line} strokeWidth="14" />
      </g>
      <line x1="248" y1="104" x2="392" y2="104" className={`${s.seam} ${s.dashSmall}`} />
    </>
  ),
  'attach-button': (
    <>
      <rect x="200" y="40" width="240" height="180" rx="10" className={s.g} />
      <path d="M200 40 h240 l-120 90 z" className={s.gDark} />
      <g className={s.pulse}>
        <circle cx="320" cy="140" r="20" className={s.orangeFill} />
        {[
          [-6, -6],
          [6, -6],
          [-6, 6],
          [6, 6],
        ].map(([dx, dy]) => (
          <circle key={`${dx}${dy}`} cx={320 + dx!} cy={140 + dy!} r="2.5" className={s.inkFill} />
        ))}
      </g>
    </>
  ),
  'attach-elastic': (
    <>
      <rect x="150" y="100" width="340" height="60" rx="30" className={s.g} />
      <line x1="120" y1="130" x2="300" y2="130" className={s.accent} strokeWidth="8" />
      <g className={s.moveX}>
        <g transform="translate(300 130)">
          <path d="M0 0 h50 a10 10 0 0 0 0 -20 h-46" className={s.line} />
        </g>
      </g>
    </>
  ),
  'attach-zip': (
    <>
      <Fabric />
      <line x1="180" y1="135" x2="460" y2="135" className={s.line} strokeWidth="12" strokeDasharray="4 4" />
      <Pin x={200} y={90} angle={10} />
      <Pin x={440} y={90} angle={-10} d={0.4} />
      <g className={s.moveX}>
        <rect x="220" y="122" width="24" height="40" rx="5" className={s.orangeFill} />
      </g>
    </>
  ),
  fill: (
    <>
      <rect x="200" y="90" width="240" height="130" rx="18" className={s.g} />
      <rect x="290" y="82" width="60" height="16" rx="6" className={s.hole} />
      <g className={s.moveY}>
        <circle cx="300" cy="44" r="16" className={s.sunk} />
        <circle cx="322" cy="34" r="18" className={s.sunk} />
        <circle cx="344" cy="46" r="15" className={s.sunk} />
      </g>
    </>
  ),
  press: (
    <>
      <Fabric y={110} h={110} />
      <line x1="170" y1="164" x2="470" y2="164" className={`${s.seam} ${s.dash}`} />
      <Iron x={250} y={50} />
      <g className={s.steam}>
        <path d="M230 100 c10 -10 0 -20 10 -30 M210 100 c10 -10 0 -20 10 -30" className={s.teal} strokeWidth="3" />
      </g>
    </>
  ),
  'finish-trim': (
    <>
      <Fabric y={60} h={130} />
      <line x1="170" y1="140" x2="470" y2="140" className={s.seam} />
      <g className={s.fall}>
        <path d="M300 140 q6 16 -4 30 M330 140 q-6 18 6 28" className={s.accent} strokeWidth="2" />
      </g>
      <Scissors x={350} y={120} />
    </>
  ),
  'finish-turn_out': (
    <>
      <path d="M240 60 h160 v160 h-160 z" className={s.g} />
      <g className={s.pulse}>
        <path d="M230 230 l-24 -6 m24 6 l-6 -24" className={s.accent} />
        <path d="M410 230 l24 -6 m-24 6 l6 -24" className={s.accent} />
      </g>
    </>
  ),
  'finish-photo': (
    <>
      <rect x="250" y="80" width="140" height="120" rx="8" className={s.g} />
      <path d="M272 80 V48 Q320 18 368 48 V80" className={s.line} strokeWidth="10" />
      <g className={s.pulse}>
        <path d="M220 60 v-24 h24 M396 36 h24 v24 M420 196 v24 h-24 M244 220 h-24 v-24" className={s.accent} />
      </g>
    </>
  ),
}

/** The default picture for a tag with no variant (tags.json picture_rules: tag.svg). */
const TAG_DEFAULT: Record<string, string> = {
  prepare: 'prepare-flatten',
  mark: 'mark-line',
  cut: 'cut-straight',
  stitch_hand: 'stitch_hand-running',
  stitch_machine: 'stitch_machine-straight',
  hem: 'hem-fold',
  join: 'join-sides',
  patch: 'patch-outside',
  decorate: 'decorate-sashiko',
  knot: 'knot-tie',
  braid: 'braid-plait',
  attach: 'attach-strap',
  finish: 'finish-trim',
}

export const PICTURE_KEYS = Object.keys(PICTURES)

/** Resolve the backend's picture key ("tag" or "tag-variant"), falling back to the tag's default drawing. */
export function resolvePicture(key: string): string {
  if (key in PICTURES) return key
  const tag = key.split('-')[0] ?? key
  return TAG_DEFAULT[tag] ?? (tag in PICTURES ? tag : 'prepare-flatten')
}

export function StepPicture({ picture, alt }: { picture: string; alt: string }) {
  return (
    <svg viewBox="0 0 640 340" className={s.svg} role="img" aria-label={alt} preserveAspectRatio="xMidYMid meet">
      {PICTURES[resolvePicture(picture)]}
    </svg>
  )
}
