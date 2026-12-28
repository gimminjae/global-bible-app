import type { Scene } from "@/domain/avatar";

const sides = ["", "translate(240) scale(-1 1)"];
function Stars({ lights = false }: { lights?: boolean }) {
  return (
    <>
      {Array.from({ length: 26 }, (_, i) => (
        <g
          key={i}
          transform={`translate(${(29 + i * 107) % 238} ${(i * 67 + 29) % (lights ? 224 : 108)})`}
        >
          {lights && <circle r={7 + (i % 6)} fill="#e9ff7a" opacity=".2" />}
          <circle
            r={lights ? 2.6 + (i % 2) : 1 + (i % 2)}
            fill={lights ? "#fbff8d" : "#fff9db"}
          />
        </g>
      ))}
    </>
  );
}
function Clouds() {
  return (
    <path
      fill="#fff"
      opacity=".88"
      d="M-7 60Q4 31 27 44Q45 20 64 49Q78 45 91 60ZM146 81Q155 66 172 71Q185 44 207 65Q239 34 252 81Z"
    />
  );
}
function Pine({ x, y, fill }: { x: number; y: number; fill: string }) {
  return (
    <path
      transform={`translate(${x} ${y})`}
      fill={fill}
      d="M0-113l23 47h-10l19 32H17L39 0H-39L-18-34h-13l19-32h-11Z"
    />
  );
}
function Tree({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path
        d="M-3 0L0-60M0-22L-23-41M0-27L26-51"
        fill="none"
        stroke="#8f4c49"
        strokeWidth="9"
      />
      {[-32, -16, 0, 23, 40].map((v, i) => (
        <circle
          key={v}
          cx={v}
          cy={[-51, -69, -58, -76, -49][i]}
          r="28"
          fill={i % 2 ? "#ffb8c8" : "#f28ea7"}
        />
      ))}
      <path
        fill="#ffd5de"
        d="M-57-68Q-56-100-19-99Q-1-125 23-103Q58-109 63-76Q44-62 25-77Q7-62-11-78Q-35-55-57-68Z"
      />
    </g>
  );
}
export function LandscapeArt({ scene }: { scene: Scene }) {
  switch (scene.id) {
    case "pasture":
      return (
        <>
          <circle cx="193" cy="37" r="24" fill="#fff4b0" />
          <Clouds />
          <path d="M0 143L78 68L119 113L155 77L240 158Z" fill="#7abcb0" />
          <path
            d="M53 92L78 68L104 97L81 90L73 96L68 87ZM138 96L155 77L172 92L157 89L150 95Z"
            fill="#fffdf2"
          />
          <path d="M0 131Q71 92 190 148L240 156V240H0Z" fill="#97cc6b" />
          <path d="M240 116Q130 116 0 191V240H240Z" fill="#61b86d" />
          <path d="M0 154Q98 150 240 211V240H0Z" fill="#3d9973" />
          {[
            [32, 143, 1],
            [76, 126, 0.6],
            [207, 174, 1.23],
          ].map(([x, y, k]) => (
            <g key={x} transform={`translate(${x} ${y}) scale(${k})`}>
              <path stroke="#504655" strokeWidth="5" d="M-9 0v16M8 0v16" />
              <ellipse rx="19" ry="13" fill="#fffced" />
              <circle cx="15" cy="-5" r="9" fill="#5a4850" />
              <circle cx="18" cy="-7" r="1.8" fill="white" />
            </g>
          ))}
          {[12, 39, 61, 173, 192, 228].map((x, i) => (
            <circle
              key={x}
              cx={x}
              cy={183 + ((i * 27) % 51)}
              r={i % 2 ? 3 : 5}
              fill={i % 2 ? "#ffcc5e" : "#fffcf1"}
            />
          ))}
        </>
      );
    case "clouds":
      return (
        <>
          {["#fa8194", "#fbb368", "#ffea8a", "#7ed7aa", "#84bdf7"].map(
            (color, i) => (
              <circle
                key={color}
                cx="112"
                cy="155"
                r={125 - i * 11}
                stroke={color}
                strokeWidth="12"
                fill="none"
              />
            ),
          )}
          {[0, 1, 2].map((i) => (
            <path
              key={i}
              transform={`translate(0 ${i * 38})`}
              d="M-12 126Q0 87 32 99Q52 66 84 106Q116 88 140 122Q153 89 177 95Q193 45 234 85L251 90V248H-12Z"
              fill={["#fff9f2", "#ffe1df", "#ffaabf"][i]}
            />
          ))}
          <path
            fill="#fffac3"
            d="M24 16l6 17 17 5-17 5-6 18-5-18-16-5 16-5ZM188 5l3 9 10 4-10 3-3 10-4-10-9-3 9-4Z"
          />
        </>
      );
    case "blossom":
      return (
        <>
          <circle cx="135" cy="68" r="37" fill="#fff7d5" />
          <path d="M0 96Q50 89 126 136Q185 80 240 96V240H0Z" fill="#adb57e" />
          <path d="M0 143L118 131L240 139V240H0Z" fill="#ee88a0" />
          <path
            d="M113 131Q89 157 132 166Q192 177 173 240H43Q146 186 101 169Q70 157 113 131Z"
            fill="#ffdfcd"
          />
          {sides.map((t) => (
            <g key={t} transform={t}>
              <Tree x={82} y={131} scale={0.5} />
              <Tree x={54} y={150} scale={0.9} />
              <Tree x={12} y={182} scale={1.62} />
            </g>
          ))}
          {Array.from({ length: 24 }, (_, i) => (
            <ellipse
              key={i}
              transform={`translate(${(19 + i * 87) % 240} ${(34 + i * 73) % 239}) rotate(${i * 14})`}
              rx="5"
              ry="2.8"
              fill="#fff6ea"
            />
          ))}
        </>
      );
    case "oasis":
      return (
        <>
          <circle cx="177" cy="52" r="34" fill="#fff7b5" />
          <path d="M0 128L88 54L175 136L212 92L240 111V240H0Z" fill="#d7784b" />
          <path d="M0 128L88 54L70 140M168 141L212 92L210 169" fill="#ffa957" />
          <path d="M0 110Q78 148 240 137V240H0Z" fill="#ffd172" />
          <path d="M0 188Q38 150 135 165T240 148V240H0Z" fill="#f7a052" />
          <ellipse cx="117" cy="174" rx="94" ry="27" fill="#37afaf" />
          <path
            stroke="#bffff1"
            strokeWidth="4"
            strokeLinecap="round"
            d="M65 174h42m9 11h23m9-17h21"
          />
          {sides.map((t, i) => (
            <g key={t} transform={t}>
              <g
                transform={i ? "translate(-2 8) scale(.76)" : "translate(5 68)"}
              >
                <path
                  d="M19 132Q10 65 34 46"
                  stroke="#995235"
                  strokeWidth="13"
                  fill="none"
                />
                <path
                  fill="#178574"
                  d="M32 45Q-11 8-32 64L14 49Q-22 70 5 103L33 51Q65 107 81 85L46 48Q78 64 96 34Q45 24 32 45Z"
                />
                <path
                  fill="#449851"
                  d="M34 43Q26-1 68-8L37 47Q61 21 99 52L53 49Q94 66 57 101L37 50Z"
                />
              </g>
            </g>
          ))}
        </>
      );
    case "harvest":
      return (
        <>
          <Clouds />
          <path d="M0 157Q84 67 169 117L240 87V240H0Z" fill="#739e59" />
          <path d="M0 101Q128 123 240 165V240H0Z" fill="#ffc751" />
          <path d="M512 220L0 157V240H240Z" fill="#e38b32" />
          <path d="M240 118Q130 127 0 232V240H240Z" fill="#f6a938" />
          <path d="M172 147L180 77H208L217 146Z" fill="#fff5d2" />
          <path d="M171 83L194 55L218 83Z" fill="#b94b33" />
          {[0, 90, 180, 270].map((a) => (
            <path
              key={a}
              transform={`translate(194 80) rotate(${a + 33})`}
              d="M-2 0V-50H11L5-14H2V0Z"
              fill="#ffffef"
              stroke="#ac6848"
              strokeWidth="2"
            />
          ))}
          <circle cx="194" cy="80" r="6" fill="#844c3b" />
          {[3, 26, 52, 84, 178, 203, 235].map((x, i) => (
            <g
              key={x}
              transform={`translate(${x} ${227 + (i % 3) * 11}) rotate(${i % 2 ? 12 : -7})`}
            >
              <path d="M0 18V-78" stroke="#a8612a" strokeWidth="4" />
              <path
                d="M0-72q-15-12 0-26Q15-84 0-72q19-17 17-3T0-55Q-18-61-16-80ZM0-44Q-25-67-17-44T0-31Q19-31 17-53Z"
                fill="#ffe875"
              />
            </g>
          ))}
        </>
      );
    case "beacon":
      return (
        <>
          <circle cx="66" cy="79" r="35" fill="#fff8d3" />
          <path fill="#57b7c1" d="M0 121H240V240H0Z" />
          <path
            stroke="#fff3b5"
            strokeWidth="5"
            d="M25 142h78m-59 16h38m-63 15h40"
          />
          <path fill="#2c676c" d="M240 121L187 139L152 157L126 202L240 223Z" />
          <path fill="#fff8e3" d="M175 147L184 59H209L221 140Z" />
          <path
            fill="#dc4c4d"
            d="M180 94L211 76L215 95L177 116ZM176 133L217 112L220 132L188 145Z"
          />
          <path d="M181 63V40L196 25L212 40V63Z" fill="#344566" />
          <path d="M186 45h21v12h-21Z" fill="#ffed6b" />
          <path d="M0 194q31-24 62 0t62 0t62 0t62 0v48H0Z" fill="#267c9b" />
          <path
            d="M0 212q31-24 62 0t62 0t62 0t62 0"
            stroke="#c8fff7"
            strokeWidth="6"
            fill="none"
          />
          <path
            stroke="#705061"
            strokeWidth="3"
            fill="none"
            d="M22 38q9-4 16 5 6-12 17-9m38 19q8-6 15 3 6-8 17-8"
          />
        </>
      );
    case "coral":
      return (
        <>
          <path
            d="M53 0H101L9 225H-35ZM137 0H158L70 240H30ZM207 0H232L171 199H141Z"
            fill="#fff"
            opacity=".26"
          />
          <path d="M0 160Q92 226 240 151V240H0Z" fill="#3079aa" />
          <path d="M0 188Q105 230 240 186V240H0Z" fill="#ffdb95" />
          {sides.map((t, i) => (
            <g key={t} transform={t}>
              <path
                d="M40 225V122M40 195Q6 187 13 157M42 169Q74 151 59 135M40 148L22 131"
                fill="none"
                stroke={i ? "#ff846a" : "#f78ba8"}
                strokeWidth="13"
                strokeLinecap="round"
              />
              <g transform={i ? "translate(29 68)" : "translate(40 95)"}>
                <path
                  fill={i ? "#ffae47" : "#ff725d"}
                  d="M-20 0L-39-16V16ZM-22 0Q-8-30 25 0Q-3 30-22 0"
                />
                <path stroke="#fff3d1" d="M0-11V11" strokeWidth="7" />
                <circle cx="11" cy="-3" r="3" fill="#3d4666" />
              </g>
              <g stroke="#ddffff" fill="none" strokeWidth="2">
                <circle cx="27" cy="23" r="12" />
                <circle cx="61" cy="44" r="7" />
              </g>
            </g>
          ))}
        </>
      );
    case "tent":
      return (
        <>
          <Stars />
          <path
            fill="#fff5a6"
            d="M45 12Q30 47 69 44Q44 68 27 44Q15 22 45 12Z"
          />
          <path fill="#694085" d="M0 137L45 81L78 117L152 61L240 110V240H0Z" />
          <path fill="#372953" d="M0 156Q80 117 240 139V240H0Z" />
          <path d="M100 173L153 90L199 174Z" fill="#ffcd74" />
          <path d="M153 90L210 109L246 170L199 174Z" fill="#cd6e4f" />
          <path d="M124 173L153 111L177 174Z" fill="#903d45" />
          <circle cx="46" cy="173" r="40" fill="#fd8a40" opacity=".25" />
          <path
            d="M21 211l47-18m-45 0 49 19"
            stroke="#ae5b40"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            fill="#ff8235"
            d="M46 201Q8 189 32 152L40 165L50 129Q90 186 46 201"
          />
          <path fill="#ffe964" d="M46 201Q22 188 48 161Q68 190 46 201" />
        </>
      );
    case "firefly":
      return (
        <>
          <circle cx="178" cy="61" r="30" fill="#fff3aa" />
          <path d="M0 161Q84 104 240 149V240H0Z" fill="#188078" />
          {[42, 95, 150, 195].map((x, i) => (
            <Pine key={x} x={x} y={147 + (i % 2) * 18} fill="#166363" />
          ))}
          <path d="M0 142Q129 121 154 166T240 148V240H0Z" fill="#104856" />
          <path d="M4 240Q142 190 88 145Q177 189 89 240Z" fill="#398e8c" />
          {sides.map((t) => (
            <g key={t} transform={t}>
              <path
                fill="#153851"
                d="M0 0H28L20 72L63 22L28 97L40 176L85 220L0 229Z"
              />
            </g>
          ))}
          <Stars lights />
        </>
      );
    case "aurora":
      return (
        <>
          <Stars />
          {["#8c88ff", "#58d8e7", "#73ffbf"].map((fill, i) => (
            <path
              key={fill}
              transform={`translate(0 ${i * 19})`}
              d="M0 12Q39 91 124 35T240 23V64Q195 28 134 70T0 32"
              fill={fill}
              opacity=".72"
            />
          ))}
          <path
            fill="#7993cc"
            d="M0 155L51 93L101 150L156 99L188 122L222 91L240 121V240H0Z"
          />
          <path
            fill="#e6ffff"
            d="M18 134L51 93L86 133L59 120L52 125L42 117ZM194 118L222 91L240 121L218 110Z"
          />
          <path d="M0 166Q73 129 240 168V240H0Z" fill="#e5f5ff" />
          <path d="M0 195Q105 210 240 178V240H0" fill="#b1cadf" />
          <Pine x={33} y={208} fill="#15365a" />
          <Pine x={218} y={188} fill="#21416a" />
        </>
      );
    default:
      return null;
  }
}
