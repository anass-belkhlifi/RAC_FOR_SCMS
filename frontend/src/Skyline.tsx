const series = (count: number) => Array.from({ length: count }, (_, i) => i)
function Palm({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-9 0 Q4 -68 -2 -122 Q-1 -71 4 0" fill="#165177" />
      <g transform="translate(-2 -119)" fill="#147c89">
        {[0, 1].map((i) => (
          <g key={i} transform={i ? 'scale(-1 1)' : ''}>
            {[35, 5, -32, -58].map((a, j) => (
              <path
                key={a}
                transform={`rotate(${a + i * 8}) scale(${1 - j * 0.085})`}
                fill={['#175779', '#0d7286', '#229494', '#339f9e'][j]}
                d="M0 2Q16 -35 59 8Q40 -1 34 2L27 -4L29 1L19 -3L21 0Q11 -3 0 2"
              />
            ))}
          </g>
        ))}
      </g>
    </g>
  )
}
export default function Skyline() {
  return (
    <svg className="scene" viewBox="135 -85 690 605" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#86c9fa" />
          <stop offset=".57" stopColor="#f9f6e6" />
        </linearGradient>
        <path
          id="portal"
          d="M177 526V310C145 110 320 65 412 2Q453 -25 480 -57Q506 -25 548 2C640 65 815 110 783 310V526Z"
        />
        <clipPath id="doorway">
          <use href="#portal" />
        </clipPath>
        <pattern id="lattice" width="66" height="66" patternUnits="userSpaceOnUse">
          <path
            d="M0 0H20L33 13L46 0H66V20L53 33L66 46V66H46L33 53L20 66H0V46L13 33L0 20Z M13 13H53V53H13Z M5 33L33 5L61 33L33 61Z"
            fill="none"
            stroke="#fff"
            strokeWidth="1.4"
          />
        </pattern>
        <linearGradient id="stone" x2="0" y2="1">
          <stop stopColor="#fff8e8" />
          <stop offset="1" stopColor="#f3b485" />
        </linearGradient>
        <linearGradient id="sea" x2="0.2" y2="1">
          <stop stopColor="#57bcec" />
          <stop offset="1" stopColor="#d8f2fa" />
        </linearGradient>
        <linearGradient id="sun" x2="0" y2="1">
          <stop stopColor="#ffc979" />
          <stop offset="1" stopColor="#ffefc2" />
        </linearGradient>
        <pattern id="tiles" width="14" height="24" patternUnits="userSpaceOnUse">
          <path d="M0 12L7 0l7 12-7 12Z" fill="none" stroke="#bc8266" strokeWidth="1.4" />
        </pattern>
        <pattern id="windows" width="12" height="15" patternUnits="userSpaceOnUse">
          <path fill="#4276a2" d="M3 4h4v7H3z" />
        </pattern>
        <path id="arch" d="M0 45V18Q-3 8 13 0Q29 8 26 18V45Z" />
        <path
          id="bird"
          d="M0 0q10 -1 15 6q2 -9 13 -11"
          stroke="#315f8f"
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />
      </defs>
      <use
        href="#portal"
        fill="#fff"
        stroke="#c8daf0"
        strokeWidth="1.4"
        transform="translate(-25 -20) scale(1.052 1.05)"
      />
      <use
        href="#portal"
        fill="#e6effe"
        stroke="#9abff6"
        strokeWidth="1.2"
        transform="translate(-15 -12) scale(1.03125 1.03)"
      />
      <use href="#portal" fill="url(#lattice)" transform="translate(-15 -12) scale(1.03125 1.03)" />
      <g clipPath="url(#doorway)">
        <rect x="120" y="-64" width="740" height="580" fill="url(#sky)" />
        <g className="sunrise">
          <circle cx="543" cy="221" r="135" fill="#fffcdd" opacity=".38" />
          <circle cx="543" cy="221" r="120" fill="url(#sun)" />
        </g>
        <g className="clouds" fill="white" opacity=".9">
          <path d="M160 188q25 -14 49 -10q29 -49 76 -16q28 -2 32 14l50 11z" />
          <path d="M554 149q12 -10 38 -12q27 -57 76 -22q25 -7 44 17l72 17Z" />
          <path d="M314 88h104q-16 -10 -31 -9q-25 -22 -47 1Z" />
        </g>
        <g className="gulls">
          <use href="#bird" x="297" y="122" />
          <use href="#bird" transform="translate(347 143) scale(.7)" />
          <use href="#bird" transform="translate(366 106) scale(.54)" />
        </g>
        <path
          fill="#c6def5"
          d="M0 361l128 -58 105 -48 41 9 95 -64 109 60 156 -62 48 8 94 -42 44 40v188H0Z"
        />
        <path fill="#a8cbed" d="M0 362l93 -16 130 -48 49 2 48 -31 176 42 90 -46 56 6 178 -63v180H0Z" />
        <g>
          {series(35).map((i) => {
            const h = 22 + ((i * 37) % 69)
            return (
              <g key={i} transform={`translate(${98 + i * 21} ${352 - h})`}>
                <path d={`M0 0h28v${h}H0z`} fill={['#fff', '#e5f3ff', '#ffedd9'][i % 3]} />
                <path d={`M20 0h9v${h}h-9z`} fill="#92bce3" />
                <rect width="18" height={h} fill="url(#windows)" opacity=".53" />
              </g>
            )
          })}
        </g>
        <path fill="#457ea4" d="M0 358Q121 350 222 338t280 -5L820 290v99H0Z" />
        <rect y="362" width="820" height="158" fill="url(#sea)" />
        <g className="ripples">
          {series(44).map((i) => (
            <path
              key={i}
              stroke="white"
              strokeLinecap="round"
              opacity=".64"
              strokeWidth={(i % 4) + 1}
              d={`M${(i * 193) % 808} ${372 + ((i * 39) % 145)}h${8 + ((i * 15) % 79)}`}
            />
          ))}
        </g>
        <g transform="translate(450 37) scale(1 .88)">
          <path d="M0 322V138l51 -4v188" fill="url(#stone)" />
          <path fill="#cf8865" d="M51 134l19 6v180H51Z" />
          <path fill="url(#tiles)" d="M5 166h41v116H5Z" />
          <path d="M56 166l9 2v114h-9Z" fill="#a36555" />
          {[150, 214, 277].map((y) => (
            <g key={y} transform={`translate(12 ${y}) scale(.4 .57)`} fill="#9d593d">
              <use href="#arch" />
              <use href="#arch" x="39" />
            </g>
          ))}
          <path fill="#117687" d="M-4 124h59v16H-4zM10 76L30 54l22 22z" />
          <path fill="#135672" d="M55 124l18 5v16l-18 -5zM30 54l28 25-10 -2z" />
          <path fill="#ffe1ac" d="M12 77h35v49H12Z" />
          <path fill="#c48159" d="M47 77l10 2v47H47Z" />
          <use href="#arch" transform="translate(23 85) scale(.48 .62)" fill="#925a48" />
          <path stroke="#a66c42" strokeWidth="2" d="M30 56V23" />
          {[3, 4, 6].map((r, i) => (
            <circle key={i} cx="30" cy={29 + i * 10} r={r} fill="#c48142" />
          ))}
          {series(9).map((i) => (
            <rect key={i} x={-3 + i * 7} y="119" width="5" height="7" fill="#ffe1ac" />
          ))}
          <path d="M-6 128h62m-62 8h62" stroke="#6bd1c4" strokeWidth="2" />
        </g>
        <path d="M265 359v-53h47v-18h119v-27h55v15h115v-20h59v112Z" fill="url(#stone)" />
        <path fill="#197b81" d="M295 290l50 -39h50l48 39zM477 277l35 -34h61l42 34Z" />
        <path fill="#116175" d="M395 251l-20 39h68zM573 243l-25 34h67z" />
        {series(11).map((i) => (
          <use
            key={i}
            href="#arch"
            fill="#9f624e"
            transform={`translate(${300 + i * 30} ${i < 5 ? 302 : 291}) scale(.8 1)`}
          />
        ))}
        <Palm x={276} y={362} s={0.66} />
        <Palm x={407} y={349} s={0.51} />
        <path fill="#165884" d="M210 449Q412 386 461 358L820 307v213H514Z" />
        <path fill="#f1bb84" d="M498 406v-94l89 -22 78 6 155 -25v123l-219 43Z" />
        <path fill="#cb8158" d="M587 290l78 6v110l-78 14Z" />
        <path fill="#dc9160" d="M485 318v-16l104 -21 76 6 155 -26v15l-155 23-76 -5Z" />
        <g fill="#ffe1ae">
          {series(17).map((i) => (
            <rect
              key={i}
              x={491 + 20 * i}
              y={294 - Math.min(i, 5) * 4 - Math.max(0, i - 9) * 3}
              width="13"
              height="13"
            />
          ))}
        </g>
        <use href="#arch" transform="translate(528 324) scale(1.52 2)" fill="#93533f" />
        <Palm x={702} y={374} s={1.42} />
        <Palm x={758} y={409} s={1.02} />
        <path
          fill="#2c948b"
          d="M336 462q12 -53 100 -50q26 -67 89 -18q47 -14 81 16q24 -76 106 -42q62 -52 108 -47v199H375Z"
        />
        <path fill="#146181" d="M473 461q47 -49 123 -34q62 -61 114 -19q37 -42 110 -32v144H520Z" />
        <g transform="translate(0 17) rotate(4 420 390)">
          <path
            d="M60 420H850v200h-32q-12 -216 -153 -136l-26 68h-58q-54 -170 -152 -71l-20 60h-40q-28 -137 -110 -71l-15 24h-25q-3 -78 -156 -60Z"
            fill="#88a8c9"
          />
          <path d="M70 419H840v17H70Z" fill="#416b99" />
          <g className="train">
            <path fill="white" d="M177 418q-35 -2 7 -21q70 -34 132 -35h510v56Z" />
            <path fill="#173f70" d="M196 395q56 -25 107 -26l-28 19Z" />
            <path fill="#e95746" d="M166 405L302 393l517 1v4l-514 -1Z" />
            <path fill="#c6e2ef" d="M155 413h670v6H174Z" />
            {series(22).map((i) => (
              <rect key={i} x={312 + i * 24} y="373" width="18" height="13" rx="4" fill="#1d507d" />
            ))}
            <path stroke="#55769a" strokeWidth="4" d="M489 362v56m218 -56v56" />
            <path stroke="#fff" strokeWidth="1.5" d="M293 366h522" />
            <path fill="#30658e" d="M177 418h650v3H189Z" />
          </g>
        </g>
        <path fill="#113e69" d="M530 520q47 -60 108 -43q54 -58 103 -12q47 -53 79 -37v92Z" />
      </g>
    </svg>
  )
}
