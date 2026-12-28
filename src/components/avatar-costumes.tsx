import { outfits, type Outfit } from "@/domain/avatar";

const sides = ["", "translate(240) scale(-1 1)"];

function Note({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(8)`} fill="#f7c95b">
      <ellipse rx="6" ry="4.5" cy="7" />
      <path d="M4 7V-13l11 4v6l-8-4V7Z" />
    </g>
  );
}

function Wings() {
  return (
    <>
      {sides.map((t) => (
        <g key={t} transform={t}>
          <path
            fill="#fffcf3"
            stroke="#a7bce3"
            strokeWidth="2.5"
            d="M81 186Q29 177 9 140Q-3 162 16 181Q5 186 26 203Q22 211 43 217Q49 231 68 225Z"
          />
          <path
            stroke="#dae5fc"
            fill="none"
            strokeWidth="5"
            strokeLinecap="round"
            d="M18 180l28 15m-16 8 20 6"
          />
        </g>
      ))}
    </>
  );
}
export function CostumeBack({ outfit }: { outfit: Outfit }) {
  switch (outfit) {
    case "angel":
      return <Wings />;
    case "hannah":
      return (
        <path
          fill="#dc7d9d"
          d="M43 120Q34 61 79 34L168 35Q208 57 200 133L218 226Q140 207 28 226Z"
        />
      );
    case "paul":
      return <path fill="#994332" d="M68 159Q32 167 29 240H116L181 177Z" />;
    case "bee":
    case "jonah":
      return (
        <rect
          x="36"
          y="24"
          width="168"
          height="161"
          rx="74"
          fill={outfits[outfit].color}
        />
      );
    default:
      return null;
  }
}

export function CostumeTop({ outfit }: { outfit: Outfit }) {
  const { accent, color } = outfits[outfit];
  switch (outfit) {
    case "bee":
      return (
        <>
          <path
            d="M75 181Q120 206 165 181L178 197Q120 225 62 197ZM55 215Q120 239 185 215L190 234Q120 253 50 234Z"
            fill={accent}
          />
          <path fill="#fff4b1" d="M108 189l12-7 12 7v14l-12 7-12-7Z" />
        </>
      );
    case "berry":
      return (
        <>
          <path
            fill="#ffeadc"
            d="M80 177q25 1 40 16q22-16 40-16l10 9q-17 38-50 9-36 26-50-10Z"
          />
          <path
            fill="#328b59"
            d="M120 193q-31-22-26 8t26-1q27 30 26 1t-26-8Z"
          />
          <circle cx="120" cy="198" r="7" fill="#ffcd5f" />
          <circle cx="120" cy="225" r="4" fill="#ffe3b7" />
        </>
      );
    case "choir":
      return (
        <>
          <path
            d="M78 176L120 194L162 176L177 195L120 224L63 195Z"
            fill={accent}
          />
          <path
            d="M72 192L120 215L168 192M120 211v29"
            stroke="#ffcf6a"
            fill="none"
            strokeWidth="4"
          />
          <path fill={accent} d="M72 212h6v18h-6zm-4 4h14v5H68z" />
        </>
      );
    case "jonah":
      return (
        <>
          <path d="M81 178l39 20 39-20 17 12-56 43-56-43Z" fill={accent} />
          <path
            d="M75 187l45 34 45-34"
            fill="none"
            stroke="#357fb6"
            strokeWidth="4"
          />
          <path fill="#ff8163" d="M120 193l-15 4 9 11-6 32h22l-5-32 10-12Z" />
        </>
      );
    case "hannah":
      return (
        <>
          <path
            d="M83 172Q87 215 156 240M158 174Q132 218 85 240"
            stroke={accent}
            strokeWidth="18"
            fill="none"
          />
          <path
            d="M120 196q-15-18-23-2t23 24q31-9 23-24t-23 2Z"
            fill="#ffe493"
          />
        </>
      );
    case "deborah":
    case "abraham":
    case "paul":
      return (
        <>
          <path
            d="M78 175L120 202L162 175L174 191L120 225L66 191Z"
            fill={outfit === "abraham" ? "#503581" : "#ffeed1"}
          />
          <path
            d="M78 190l42 27 42-27"
            stroke={accent}
            strokeWidth="4"
            fill="none"
          />
          {outfit === "paul" ? (
            <>
              <path d="M74 177L173 240H123L55 210Z" fill="#287e86" />
              <circle cx="91" cy="204" r="10" fill={accent} />
            </>
          ) : (
            <path fill={accent} d="M120 192l12 16-12 17-12-17Z" />
          )}
          {outfit === "deborah" && (
            <path fill="#43bfaa" d="M120 198l7 10-7 9-7-9Z" />
          )}
          {outfit === "abraham" && (
            <path fill={accent} d="M60 215l9-3 3-11 4 11 8 3-8 3-4 10-3-10Z" />
          )}
        </>
      );
    case "aaron":
      return (
        <>
          <path
            d="M81 172l20 38m58-38-20 38"
            stroke={accent}
            strokeWidth="13"
          />
          <rect x="89" y="189" width="62" height="51" rx="7" fill={accent} />
          {[
            "#cc374b",
            "#49afbb",
            "#4574c3",
            "#8363ad",
            "#319873",
            "#e47048",
            "#913857",
            "#49bdaf",
            "#de575d",
            "#fff3b7",
            "#3584ce",
            "#a661b4",
          ].map((fill, i) => (
            <rect
              key={i}
              x={94 + (i % 4) * 14}
              y={194 + Math.floor(i / 4) * 15}
              width="11"
              height="12"
              rx="3"
              fill={fill}
            />
          ))}
        </>
      );
    case "angel":
      return (
        <>
          <path d="M78 175q42 45 84 0l10 11q-52 57-104 0Z" fill="#f3c362" />
          <path
            d="M120 184l5 13 13 4-13 5-5 16-5-16-13-5 13-4Z"
            fill={accent}
            stroke={color}
            strokeWidth="2"
          />
        </>
      );
    default:
      return null;
  }
}

export function CostumeHat({ outfit }: { outfit: Outfit }) {
  const { accent, color } = outfits[outfit];
  switch (outfit) {
    case "bee":
      return (
        <>
          <path
            fill={color}
            d="M40 112Q24 22 120 22Q216 22 200 112L177 78Q120 55 63 78Z"
          />
          {[86, 113, 140].map((x) => (
            <path
              key={x}
              d={`M${x} 25q-6 17-4 39`}
              fill="none"
              stroke={accent}
              strokeWidth="12"
              strokeLinecap="round"
            />
          ))}
          {sides.map((t) => (
            <g key={t} transform={t}>
              <path
                d="M79 50Q85 25 63 20"
                fill="none"
                stroke={accent}
                strokeWidth="5"
              />
              <circle cx="62" cy="19" r="11" fill={accent} />
              <circle cx="59" cy="16" r="3" fill="white" />
            </g>
          ))}
          <path
            d="M53 83Q120 51 187 83"
            fill="none"
            stroke="#ffdb6c"
            strokeLinecap="round"
            strokeWidth="10"
          />
        </>
      );
    case "berry":
      return (
        <g transform="rotate(-10 120 55)">
          <path
            fill={color}
            d="M43 70Q24 45 64 28Q116 5 169 30Q206 45 187 68Q116 45 43 70Z"
          />
          <path
            d="M50 72Q119 49 185 71"
            fill="none"
            stroke="#a82d56"
            strokeWidth="11"
            strokeLinecap="round"
          />
          <path
            fill="#459d61"
            d="M117 25q-29 19-43 6 8-13 32-14-7-20 15-12l1 10q30-9 41 7-6 9-30 4-3 13-16 16Z"
          />
          {[63, 85, 105, 134, 155, 176].map((x, i) => (
            <ellipse
              key={x}
              cx={x}
              cy={[52, 46, 50, 43, 47, 55][i]}
              rx="2.8"
              ry="5"
              fill="#ffda95"
            />
          ))}
        </g>
      );
    case "choir":
      return (
        <>
          <path
            fill={accent}
            d="M46 73Q41 20 121 18Q182 14 197 50L183 70Q124 45 46 73Z"
          />
          <path
            d="M47 78Q106 49 190 72"
            fill="none"
            stroke="#fffcf5"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <Note x={118} y={43} />
          <Note x={24} y={90} />
          <Note x={207} y={64} />
        </>
      );
    case "jonah":
      return (
        <>
          <path
            fill="#5fb5ed"
            d="M118 36Q93 33 102 6Q121 11 122 22Q131 6 148 13Q147 31 118 36Z"
          />
          <path d="M36 102Q36 24 120 24T204 102Q120 41 36 102" fill={color} />
          <path d="M53 92Q120 38 187 92Q120 63 53 92" fill="#f6ffff" />
          {sides.map((t) => (
            <g key={t} transform={t}>
              <circle cx="85" cy="53" r="5" fill="#203952" />
              <ellipse cx="72" cy="61" rx="8" ry="4" fill="#ffb5bd" />
              <path fill={accent} d="M47 73Q17 66 21 100Q40 97 47 73" />
            </g>
          ))}
          <path
            d="M111 53q9 9 18 0"
            stroke="#233c56"
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          />
        </>
      );
    case "hannah":
      return (
        <>
          <path
            d="M39 119Q19 14 120 14T201 119Q191 75 120 50Q55 67 39 119Z"
            fill={accent}
          />
          <path
            d="M42 111Q56 64 120 47Q181 59 197 110"
            fill="none"
            stroke="#fff1dd"
            strokeWidth="8"
          />
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <ellipse
              key={a}
              transform={`translate(176 61) rotate(${a})`}
              cy="-10"
              rx="7"
              ry="10"
              fill="#d94978"
            />
          ))}
          <circle cx="176" cy="61" r="8" fill="#ffe89d" />
        </>
      );
    case "deborah":
      return (
        <>
          {sides.map((t) => (
            <g key={t} transform={t}>
              <path
                d="M44 55Q81 72 120 69"
                fill="none"
                stroke={color}
                strokeWidth="11"
              />
              {[0, 1, 2, 3].map((i) => (
                <g
                  key={i}
                  transform={`translate(${51 + i * 16} ${53 + i * 4}) rotate(${-20 + i * 5})`}
                >
                  <path d="M9 9Q-7 2-4-18Q12-14 9 9" fill="#ffe381" />
                  <path d="M10 8Q4 24-16 18Q-10 5 10 8" fill="#e3a337" />
                </g>
              ))}
            </g>
          ))}
          <path
            d="M120 48l14 19-14 20-14-20Z"
            fill="#159887"
            stroke={accent}
            strokeWidth="5"
          />
        </>
      );
    case "abraham":
      return (
        <>
          <path
            fill="#f1d6ff"
            d="M39 95Q39 19 118 17Q197 13 201 88L165 65L93 68Z"
          />
          <path fill="#be92df" d="M42 68Q87 67 171 29L196 60Q130 46 40 93Z" />
          <path
            stroke={color}
            strokeWidth="9"
            fill="none"
            d="M42 80Q110 39 199 76"
          />
          <path
            d="M118 29l7 19 21 3-16 14 4 20-16-10-17 10 4-20-16-14 22-3Z"
            fill={accent}
            stroke="#fff6b7"
            strokeWidth="3"
          />
        </>
      );
    case "paul":
      return (
        <>
          <path
            fill="#f7e2bd"
            d="M43 98Q37 36 82 30L135 16Q200 27 198 98Q165 46 110 73Q78 81 43 98"
          />
          <path fill="#d59a63" d="M69 39Q156 73 191 58L197 85Q150 68 69 39" />
          <path fill="#357c7a" d="M44 76Q120 47 196 66L199 80Q127 63 45 91Z" />
          <path fill="#357c7a" d="M54 77L18 61L29 91L12 125L49 100Z" />
          <circle cx="51" cy="82" r="11" fill={accent} />
        </>
      );
    case "aaron":
      return (
        <>
          <path d="M54 79L69 23Q120 7 171 23L186 79Z" fill="#fffcf1" />
          <path d="M67 33Q120 19 173 33L175 42Q120 30 65 42Z" fill="#cde4f1" />
          <path d="M55 61Q120 39 185 61L188 75Q120 58 52 75Z" fill={color} />
          <rect
            x="80"
            y="45"
            width="80"
            height="27"
            rx="6"
            fill={accent}
            stroke="#fff0a5"
            strokeWidth="3"
          />
          <path d="M119 47l10 11-10 12-10-12Z" fill="#be4557" />
        </>
      );
    case "angel":
      return (
        <>
          <ellipse
            cx="120"
            cy="29"
            rx="65"
            ry="17"
            stroke="#fff5af"
            strokeWidth="15"
            fill="none"
          />
          <ellipse
            cx="120"
            cy="29"
            rx="65"
            ry="17"
            stroke="#ffbf3e"
            strokeWidth="6"
            fill="none"
          />
          <path
            fill="white"
            d="M63 9l4 12 10 4-10 3-4 15-3-15-10-3 10-4ZM180 25l4 12 10 4-10 3-4 15-3-15-10-3 10-4Z"
          />
        </>
      );
    default:
      return null;
  }
}
