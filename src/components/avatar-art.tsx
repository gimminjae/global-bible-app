import { useId } from "react";
import {
  backgrounds,
  hairColors,
  outfits,
  skinTones,
  type Look,
  type Outfit,
  type Prop,
} from "@/domain/avatar";

function Spark({
  x,
  y,
  s = 1,
  fill = "#fffbed",
}: {
  x: number;
  y: number;
  s?: number;
  fill?: string;
}) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      fill={fill}
      d="M0-10Q1-1 8 0Q1 1 0 10Q-1 1-8 0Q-1-1 0-10Z"
    />
  );
}
function Bloom({
  x,
  y,
  s = 1,
  color = "white",
}: {
  x: number;
  y: number;
  s?: number;
  color?: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {[0, 72, 144, 216, 288].map((angle) => (
        <ellipse
          key={angle}
          transform={`rotate(${angle})`}
          cy="-5"
          rx="3.8"
          ry="5.5"
          fill={color}
        />
      ))}
      <circle r="4" fill="#ffc047" />
    </g>
  );
}
function Landscape({ outfit }: { outfit: Outfit }) {
  const shore = outfit === "noah" || outfit === "peter";
  const court = outfit === "esther" || outfit === "joseph";
  const sand = outfit === "moses" || outfit === "ruth";
  return (
    <>
      {outfit === "noah" &&
        ["#fa9097", "#ffce73", "#fcf0a4", "#83dabe", "#7fb1e4"].map(
          (color, i) => (
            <circle
              key={color}
              fill="none"
              stroke={color}
              strokeWidth="7"
              cx="160"
              cy="146"
              r={137 - i * 7}
            />
          ),
        )}
      <circle cx="198" cy="47" r="26" fill="#fff6c6" />
      <path
        fill="#fff"
        opacity=".8"
        d="M-4 68V48q6-6 15-4a19 19 0 0 1 37 5q17-4 21 11q15-2 18 8zM170 85q3-14 18-10q10-21 27-6q4-24 29-19v35Z"
      />
      {court ? (
        <g fill={outfit === "esther" ? "#bc86bd" : "#e49b6b"} opacity=".62">
          <path d="M0 122V88Q21 70 22 60Q25 75 45 88v21h157V96q13-5 20-19q4 13 18 19v144H0Z" />
          {[21, 54, 178, 222].map((x) => (
            <path
              key={x}
              fill="#fff0ba"
              d={`M${x - 6} 142v-29q6-12 12 0v29Z`}
            />
          ))}
          <path fill="#fff0ce" d="M0 160Q130 115 240 160v80H0Z" />
        </g>
      ) : shore ? (
        <>
          <path d="M0 130q25-10 60 0t60 0t60 0t60 0v110H0Z" fill="#62b5df" />
          <path d="M0 154q25-9 60 0t60 0t60 0t60 0v86H0Z" fill="#58c7cd" />
          <path d="M0 187q30-12 60 0t60 0t60 0t60 0v53H0Z" fill="#3e91be" />
          <path
            fill="none"
            stroke="#dcfcf7"
            strokeWidth="3"
            d="M5 142h16m-5 23h21m166-18h10m5 0h13m-29 37h25M10 207h19"
          />
          <path d="M7 121h42l-8 9H15Z" fill="#b96f41" />
          <path d="M28 93l-18 25h18Zm3 6v19h14Z" fill="#fff9e9" />
        </>
      ) : (
        <>
          <path
            fill={sand ? "#e9a262" : "#88cba1"}
            d="M0 135Q26 94 80 136L182 128Q225 82 240 110V240H0Z"
          />
          <path
            fill={sand ? "#ffd682" : "#b5de8f"}
            d="M0 119Q56 134 124 171Q188 127 240 136v104H0Z"
          />
          <path
            fill={sand ? "#e9a553" : "#62bb8b"}
            d="M0 163q70-15 140 41q39-39 100-35v71H0Z"
          />
        </>
      )}
      {!shore &&
        [0, 1].map((i) => (
          <g key={i} transform={i ? "translate(240 12) scale(-1 1)" : ""}>
            <path
              d="M-6 240v-66q21 1 26 24q-1-30 22-41q9 22-8 47q12-9 27-10l-7 46Z"
              fill={sand ? "#ba733c" : court ? "#9f7fba" : "#399e77"}
            />
            <path
              d="M-8 217q24-1 34 16q1-20 19-29l3 36H-8Z"
              fill={sand ? "#ffd35f" : court ? "#da98bf" : "#77c976"}
            />
            <Bloom x={18} y={207} s={0.86} />
            <Bloom x={43} y={183} s={0.58} color="#ffe787" />
            <Bloom x={46} y={225} s={0.48} />
          </g>
        ))}
      <Spark x={48} y={29} s={0.92} />
      <Spark x={21} y={101} s={0.75} />
      <Spark x={216} y={117} s={0.88} />
      <Spark x={184} y={21} s={0.55} />
    </>
  );
}

function Clothes({ outfit, skin }: { outfit: Outfit; skin: string }) {
  const { color, accent } = outfits[outfit];
  return (
    <>
      <path fill={color} d="M49 240q3-55 44-71q27-11 54 0q41 13 44 71Z" />
      <path
        fill="#332751"
        opacity=".15"
        d="M69 240l12-31v31Zm102 0l-12-31v31Z"
      />
      <path fill={skin} d="M102 151h36v29q-19 23-36 0Z" />
      {outfit === "mint" ? (
        <>
          <path
            fill={accent}
            d="M113 200q-40-7-39-26q2-16 20-10l26 26l26-26q20-6 20 10q-1 18-42 26Z"
          />
          <path
            fill="none"
            stroke="#fffbe1"
            strokeWidth="4"
            d="M106 197v16m28-16v20"
          />
          <path
            fill="#efffad"
            d="M120 231q-10-12-15-6q-4 6 15 12q19-6 15-12q-5-6-15 6"
          />
        </>
      ) : (
        <>
          {outfit === "joseph" && (
            <g strokeWidth="10">
              {[
                "#ffb93e",
                "#538db6",
                "#77cba2",
                "#f3e4a6",
                "#b467ab",
                "#5d9dbd",
                "#ffc456",
                "#75cfbc",
                "#fb9175",
                "#fcbb54",
                "#7dbcb6",
              ].map((c, i) => (
                <path
                  key={i}
                  stroke={c}
                  d={`M${80 + 8 * i} 182l${(i - 5) * 4} 62`}
                />
              ))}
            </g>
          )}
          <path fill="#fff3d9" d="M89 172L120 192L151 172L120 240Z" />
          <path fill={accent} d="M80 181l11-10l29 21l29-21l11 10l-40 27Z" />
          {(outfit === "david" ||
            outfit === "moses" ||
            outfit === "peter" ||
            outfit === "ruth") && (
            <>
              <path
                fill={outfit === "moses" ? "#f5cf98" : "#ffedbf"}
                d="M146 169l14 10l-43 61H84Z"
              />
              <path stroke={color} strokeWidth="3" d="M154 175l-48 65" />
            </>
          )}
          {outfit === "sailor" && (
            <path
              fill="#d85a52"
              d="M119 199l-22-9v19l19-6l-7 29l11-4l11 4l-7-29l19 6v-19Z"
            />
          )}
          {outfit === "esther" && (
            <>
              <path
                stroke="#ffe697"
                strokeWidth="4"
                fill="none"
                d="M74 188q46 63 92 0"
              />
              <circle fill="#ffd569" cx="120" cy="218" r="12" />
              <path fill="#51ada9" d="M120 209l7 9l-7 9l-7-9Z" />
            </>
          )}
          {outfit === "noah" && (
            <path
              fill="none"
              stroke={accent}
              strokeWidth="5"
              d="M79 190l41 29l41-29m-41 29v21"
            />
          )}
        </>
      )}
      <path
        fill="#66373b"
        opacity=".12"
        d="M74 169q49 40 92 0Q120 140 74 169"
      />
    </>
  );
}

const bangs = [
  "M55 110Q39 103 48 84Q39 60 62 56Q63 30 90 36Q106 15 126 31Q150 16 163 40Q188 38 189 64Q207 77 190 97L182 108L173 83Q155 98 142 80Q123 101 108 83Q88 102 72 84L62 112Z",
  "M52 101Q42 32 118 30Q190 28 188 102L178 134L166 84L164 96H132L127 74L125 96H90L85 82L83 96H72L62 134Z",
  "M56 116Q27 49 92 39Q100 23 133 31Q202 33 185 110Q158 102 136 67Q120 93 72 94L62 119Z",
  "M55 130Q29 35 111 28Q187 21 189 107L179 134Q179 90 147 66Q121 93 71 92L61 140Z",
  "M53 115Q34 39 112 32Q188 21 188 112L178 120L170 87Q140 96 126 71Q108 97 72 92L60 123Z",
  "M55 112Q42 73 60 54Q91 24 129 37Q191 22 189 107L179 113L164 84Q124 101 106 70Q96 92 70 95L61 120Z",
];

function Headdress({ outfit }: { outfit: Outfit }) {
  if (outfit === "esther")
    return (
      <g strokeLinejoin="round">
        <path
          fill="#ffd265"
          stroke="#bc752e"
          strokeWidth="2.4"
          d="M73 53l-6-32l24 17l7-18l9 10l13-22l14 22l8-10l7 18l24-17l-6 32Q120 43 73 53Z"
        />
        <path
          stroke="#fff5b7"
          strokeWidth="4"
          fill="none"
          d="M76 47q44-8 88 0"
        />
        <path
          fill="#2fa8aa"
          stroke="#fff9bf"
          strokeWidth="3"
          d="M120 20l10 13l-10 13l-10-13Z"
        />
        {[68, 120, 172].map((x, i) => (
          <circle key={x} fill="#ffe481" cx={x} cy={i === 1 ? 9 : 21} r="5" />
        ))}
      </g>
    );
  if (outfit === "david")
    return (
      <>
        <path fill="#f0ae45" d="M49 75q64-34 143 0v11Q124 55 49 86Z" />
        <path
          fill="#b4de7c"
          d="M58 77Q25 71 28 48Q54 48 58 77Q41 49 55 36Q76 55 58 77Z"
        />
        <Bloom x={59} y={78} s={1.3} />
      </>
    );
  if (outfit === "ruth" || outfit === "moses")
    return (
      <>
        <path
          d="M49 120Q30 35 98 23Q182 5 196 79L189 133L173 73Q121 40 69 73Z"
          fill={outfit === "ruth" ? "#ffb886" : "#fff0c6"}
        />
        <path
          fill="none"
          stroke={outfit === "ruth" ? "#fedf9c" : "#aa5140"}
          strokeWidth="9"
          d="M48 69Q120 37 192 69"
        />
        {outfit === "ruth" && (
          <>
            <Bloom x={62} y={62} s={1.4} />
            <Bloom x={48} y={75} s={0.85} color="#fff3a8" />
          </>
        )}
      </>
    );
  if (outfit === "peter" || outfit === "noah")
    return (
      <g>
        <path
          d="M50 70Q54 25 106 24Q163 14 189 69Z"
          fill={outfit === "peter" ? "#4498bb" : "#5869a8"}
        />
        <path
          fill={outfit === "peter" ? "#74d5d0" : "#ffb55e"}
          d="M48 63Q120 44 192 63Q202 67 194 85Q120 67 46 85Q36 70 48 63Z"
        />
        <path
          fill="none"
          stroke="#fff1cc"
          strokeWidth="3"
          strokeDasharray="4 6"
          d="M48 74q72-18 144 0"
        />
        <circle fill="#fff2c8" cx="162" cy="68" r="13" />
        <path fill="#426c91" d="M152 67l13-7v6l7-4v12l-7-5v6Z" />
      </g>
    );
  if (outfit === "joseph")
    return (
      <>
        <path
          stroke="#ffcb5e"
          strokeWidth="8"
          fill="none"
          d="M48 74q73-30 144 0"
        />
        <path
          fill="#64e1d1"
          stroke="#fff2b8"
          strokeWidth="3"
          d="M120 46l12 14l-12 14l-12-14Z"
        />
      </>
    );
  if (outfit === "mint")
    return (
      <path
        d="M121 43Q89 43 88 21Q110 17 119 35Q120 11 146 11Q150 34 121 43Z"
        fill="#92ce68"
        stroke="#4f995d"
        strokeWidth="2.6"
      />
    );
  return null;
}

function Face({ look }: { look: Look }) {
  const skin = skinTones[look.skin],
    hair = hairColors[look.hairColor],
    eye = "#392b34";
  const soft = look.expression === 1 || look.expression === 3;
  return (
    <>
      {look.hair === 4 &&
        [57, 183].map((x) => (
          <g fill={hair} key={x}>
            <circle cx={x} cy="110" r="31" />
            <circle cx={x} cy="145" r="27" />
            <circle cx={x} cy="169" r="19" />
            <Bloom x={x} y={83} color="#ffb7b2" />
          </g>
        ))}
      {look.hair === 5 && (
        <ellipse fill={hair} cx="117" cy="31" rx="35" ry="25" />
      )}
      <path
        d="M52 117C36 44 85 32 120 32Q199 30 188 117"
        stroke={hair}
        strokeWidth="6"
        fill={hair}
      />
      <g fill={skin} stroke="#754332" strokeOpacity=".35" strokeWidth="2">
        <circle cx="57" cy="123" r="15" />
        <circle cx="183" cy="123" r="15" />
        <path d="M57 113Q57 49 120 49Q184 49 183 113L183 131C183 194 57 194 57 131Z" />
      </g>
      <path
        fill="#bc674d"
        opacity=".13"
        d="M60 109Q103 89 169 99l11 23L169 70L66 79Z"
      />
      <path fill={hair} d={bangs[look.hair]} />
      <path
        stroke="#fff3d3"
        strokeOpacity=".19"
        strokeLinecap="round"
        strokeWidth="8"
        fill="none"
        d="M75 61l11-8m11-3l2-1"
      />
      {[0, 1].map((i) => (
        <g key={i} transform={i ? "translate(240 0) scale(-1 1)" : ""}>
          <ellipse
            fill="#ff7980"
            opacity=".54"
            cx="80"
            cy="138"
            rx="12"
            ry="6.5"
          />
          <path
            d="M78 137l-1 2m6-2l-1 2"
            opacity=".65"
            stroke="#fff1de"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M84 106q7-5 14-2"
            fill="none"
            stroke={hair}
            strokeWidth="3.3"
            strokeLinecap="round"
          />
          {soft || (look.expression === 2 && i === 1) ? (
            <path
              d="M82 124q9-14 18 0"
              fill="none"
              stroke={eye}
              strokeWidth="4.5"
              strokeLinecap="round"
            />
          ) : (
            <g>
              <ellipse cx="92" cy="122" rx="8" ry="10" fill={eye} />
              <ellipse cx="92" cy="127" rx="5" ry="3" fill="#986551" />
              {look.expression === 4 ? (
                <Spark x={92} y={120} s={0.91} fill="#fff397" />
              ) : (
                <circle cx={i ? 95 : 89} cy="118" r="3.4" fill="#fff" />
              )}
              <circle cx={i ? 89 : 95} cy="126" r="1.7" fill="#fff9ea" />
            </g>
          )}
        </g>
      ))}
      {look.glasses && (
        <g stroke="#714541" fill="none" strokeWidth="3.5">
          <circle cx="91" cy="123" r="21" />
          <circle cx="149" cy="123" r="21" />
          <path d="M112 121q8-6 16 0M70 119l-12-4m112 4l12-4" />
        </g>
      )}
      <path
        stroke="#b96755"
        strokeWidth="3"
        strokeLinecap="round"
        opacity=".48"
        d="M118 134h3"
      />
      {look.expression === 1 || look.expression === 2 ? (
        <>
          <path d="M108 143q12 3 24 0q-1 15-12 15t-12-15" fill="#692e36" />
          <ellipse cx="120" cy="154" rx="7" ry="4" fill="#fa8487" />
        </>
      ) : (
        <path
          d={look.expression === 3 ? "M115 146q5 5 10 0" : "M111 144q9 10 18 0"}
          fill="none"
          stroke={eye}
          strokeWidth="3.4"
          strokeLinecap="round"
        />
      )}
      <Headdress outfit={look.outfit} />
    </>
  );
}

function Accessory({ item }: { item: Prop }) {
  switch (item) {
    case "none":
      return null;
    case "sprig":
      return (
        <g>
          <path
            d="M-15 30Q8-1 13-40"
            stroke="#755432"
            strokeWidth="4"
            fill="none"
          />
          <path
            fill="#397651"
            d="M5-7Q-19-6-20-33Q6-32 5-7M11-31Q4-60 30-62Q37-39 11-31M-3 12Q13-11 34 0Q21 21-3 12"
          />
          <path
            fill="#94c95a"
            d="M-9 12Q-31 10-29-17Q-10-16-9 12M6-9Q18-36 39-28Q37-6 6-9"
          />
          <Bloom x={1} y={-7} s={0.95} />
        </g>
      );
    case "wheat":
      return (
        <g transform="rotate(20)">
          <path stroke="#aa622e" strokeWidth="4" d="M0 38V-53" fill="none" />
          {[-34, -18, -2, 14].map((y) => (
            <path
              key={y}
              transform={`translate(0 ${y})`}
              fill="#ffd05f"
              stroke="#ce852d"
              strokeWidth="2"
              d="M0 0Q-23 0-17-20Q0-18 0 0Q0-18 17-20Q23 0 0 0Z"
            />
          ))}
          <path fill="#ffdc76" d="M0-32Q-15-45 0-64Q15-45 0-32" />
        </g>
      );
    case "scroll":
      return (
        <g transform="rotate(17)" stroke="#a56035" strokeWidth="2.5">
          <rect x="-24" y="-36" width="48" height="61" fill="#ffedb3" />
          {[-34, 22].map((y) => (
            <rect
              key={y}
              x="-30"
              y={y}
              width="60"
              height="11"
              rx="5"
              fill="#ffd684"
            />
          ))}
          <path
            d="M0-18v19m-8-12H8m-22 18h28m-28 7h17"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      );
    case "fish":
      return (
        <g transform="rotate(-12)">
          <path d="M-11 2Q-5-30 14-21L23 13Q6 31-11 2" fill="#2984a6" />
          <path
            fill="#77deec"
            stroke="#2e7eaa"
            strokeWidth="2.5"
            d="M-37 0Q-15-31 17-6L38-19L35 19L17 6Q-16 28-37 0Z"
          />
          <circle cx="-21" cy="-3" r="4" fill="#304f71" />
          <path
            d="M-6-13q11 14 0 26m17-22q8 9 0 18"
            fill="none"
            stroke="#fff6d8"
            strokeWidth="5"
          />
        </g>
      );
    case "lamp":
      return (
        <g>
          <circle cy="-6" r="41" fill="#ffe66e" opacity=".25" />
          <rect
            x="-21"
            y="-30"
            width="42"
            height="53"
            rx="8"
            fill="#ffcf49"
            stroke="#9a552f"
            strokeWidth="4"
          />
          <path fill="#fffcce" d="M0 19Q-20 10-8-8V0Q2-6 1-20Q27 11 0 19" />
          <path
            stroke="#854726"
            strokeWidth="4"
            fill="#d8873c"
            strokeLinejoin="round"
            d="M-27-27L0-48L27-27ZM-25 22h50v7h-50Z"
          />
          <circle cy="-49" r="8" stroke="#854726" strokeWidth="4" fill="none" />
          <Spark x={25} y={-33} s={0.9} />
        </g>
      );
    case "dove":
      return (
        <g strokeLinejoin="round" stroke="#bfd1dc" strokeWidth="2">
          <path
            fill="white"
            d="M-35-14C-33-31-11-33-5-11Q3-27 22-40L19-24L31-32Q31-7 15 3L38 0L28 17L16 10Q-27 36-35-14Z"
          />
          <circle cx="-24" cy="-16" r="3" fill="#493543" stroke="none" />
          <path d="M-34-16l-12 6l12 2Z" fill="#eda444" stroke="none" />
          <path
            d="M-37-9Q-47-27-56-19Q-59-12-37-9"
            fill="#63944a"
            stroke="none"
          />
        </g>
      );
    case "lamb":
      return (
        <g stroke="#d2a675" strokeWidth="2" fill="#fffdf2">
          <path d="M-25 25Q-44 21-35 3Q-48-13-30-20Q-27-39-8-32Q6-46 19-32Q42-33 35-13Q48-2 36 10Q41 32 22 31Q5 44-9 33Q-25 40-25 25Z" />
          <path
            fill="#c48860"
            d="M-18-11Q-47-18-35 1Q-29 7-18-1M18-11Q47-18 35 1Q29 7 18-1"
          />
          <ellipse cy="2" rx="23" ry="20" fill="#ffdeb6" />
          <path d="M-23-11Q-24-27-8-20Q0-33 9-20Q25-25 23-10Q13-2 9-9Q0-1-8-9Q-17-3-23-11" />
          <g fill="#483345" stroke="none">
            <circle cx="-11" r="3.5" />
            <circle cx="11" r="3.5" />
            <path d="M-4 6h8Q0 15-4 6" />
          </g>
          <circle cy="28" r="6" fill="#ffca42" />
        </g>
      );
    case "harp":
      return (
        <g transform="rotate(10)">
          <path
            fill="none"
            d="M-18-32v50M-7-29v56M4-30v56M15-37v58"
            stroke="#fff4b2"
            strokeWidth="3"
          />
          <path
            d="M-28-38Q-28 64 24 14L25-46Q0-19-28-38Z"
            fill="none"
            stroke="#a35b36"
            strokeWidth="12"
            strokeLinejoin="round"
          />
          <path
            d="M-28-38Q-28 64 24 14L25-46Q0-19-28-38Z"
            fill="none"
            stroke="#ffce61"
            strokeWidth="8"
            strokeLinejoin="round"
          />
          <circle cx="25" cy="-46" r="8" fill="#fff29d" />
          <Spark x={-31} y={-30} s={1.25} />
        </g>
      );
  }
}

export function AvatarArt({
  look,
  mini = false,
  compact = false,
}: {
  look: Look;
  mini?: boolean;
  compact?: boolean;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const { outfit, prop } = look;
  const sky = look.background
    ? backgrounds[look.background]
    : outfits[outfit].sky;
  const skin = skinTones[look.skin],
    hair = hairColors[look.hairColor];
  return (
    <svg
      className="avatarArt"
      viewBox={mini ? "23 9 194 194" : compact ? "8 3 224 224" : "0 0 240 240"}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor={sky} />
          <stop offset=".69" stopColor="#fff7da" />
        </linearGradient>
      </defs>
      <rect width="240" height="240" fill={`url(#${id})`} />
      {!mini && !compact && <Landscape outfit={outfit} />}
      {[1, 3].includes(look.hair) && (
        <rect
          x="48"
          y="62"
          width="144"
          height={look.hair === 1 ? 100 : 154}
          rx="39"
          fill={hair}
        />
      )}
      {["moses", "ruth"].includes(outfit) && (
        <path
          fill={outfit === "moses" ? "#f1c786" : "#f29563"}
          d="M48 63Q47 159 30 188L74 204H166L210 188Q193 159 192 63Z"
        />
      )}
      {outfit === "moses" && (
        <path
          fill="none"
          stroke="#875630"
          strokeWidth="10"
          strokeLinecap="round"
          d="M42 240V116C45 86 9 93 15 116"
        />
      )}
      <Clothes outfit={outfit} skin={skin} />
      <Face look={look} />
      {!mini && prop !== "none" && (
        <g transform="translate(173 203) scale(.91)">
          <Accessory item={prop} />
          <ellipse
            transform="rotate(27)"
            cx="-3"
            cy="23"
            rx="14"
            ry="10"
            fill={skin}
            stroke="#945548"
            strokeOpacity=".35"
            strokeWidth="2"
          />
        </g>
      )}
    </svg>
  );
}

export function PropArt({ item }: { item: Prop }) {
  return (
    <svg className="propArt" viewBox="-65 -74 130 130" aria-hidden="true">
      <Accessory item={item} />
    </svg>
  );
}
