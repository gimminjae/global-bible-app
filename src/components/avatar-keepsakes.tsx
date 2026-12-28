import type { Prop } from "@/domain/avatar";

function Flower({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse
          key={a}
          transform={`rotate(${a})`}
          cy="-9"
          rx="7"
          ry="10"
          fill={color}
        />
      ))}
      <circle r="6" fill="#ffb330" />
    </g>
  );
}
export function Keepsake({ item }: { item: Prop }) {
  switch (item) {
    case "envelope":
      return (
        <g transform="rotate(-11)">
          <rect
            x="-41"
            y="-32"
            width="82"
            height="57"
            rx="7"
            fill="#fff8dc"
            stroke="#cc7e69"
            strokeWidth="3"
          />
          <path
            stroke="#fcaa92"
            fill="#ffddc4"
            strokeLinejoin="round"
            strokeWidth="3"
            d="M-38 21L0-9 38 21Z"
          />
          <path
            d="M-39-28L0 4 39-28Z"
            fill="#fffdf1"
            stroke="#f4a889"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path d="M0-5C-19-25-29 0 0 15C29 0 19-25 0-5" fill="#e9586e" />
        </g>
      );
    case "posy":
      return (
        <>
          <path d="M-9 31L-34-26H34L8 31Z" fill="#c7864a" />
          <path d="M-27-5L9 22L0 34L-44-22Z" fill="#f4bc71" />
          <path
            d="M-37-11Q-59-44-22-31M30-6Q58-36 26-40M2-29Q8-66 27-55"
            fill="#379472"
          />
          <Flower x={-19} y={-29} color="#fe8299" />
          <Flower x={2} y={-40} color="#fff4a8" />
          <Flower x={21} y={-24} color="#b89bfc" />
          <Flower x={-2} y={-13} color="#fffdf3" />
          <path
            fill="#bd3f54"
            d="M-1 15Q-30-6-23 16T0 20Q31 38 21 10Q18 4-1 15"
          />
        </>
      );
    case "pot":
      return (
        <>
          <path
            d="M0 2Q5-23-6-40"
            fill="none"
            stroke="#29704b"
            strokeWidth="5"
          />
          <path d="M-1-23Q-35-15-38-48Q-7-57-1-23Z" fill="#75b957" />
          <path d="M0-10Q-6-47 40-43Q36-9 0-10Z" fill="#3e9c62" />
          <path
            d="M-25-41l20 15M25-34L1-11"
            strokeWidth="3"
            strokeLinecap="round"
            stroke="#c7eb87"
          />
          <path d="M-29-4h58l-6 32q-1 8-23 8t-23-8Z" fill="#d87852" />
          <rect x="-34" y="-10" width="68" height="14" rx="6" fill="#fc9f6e" />
          <path
            d="M-11 13v2m22-2v2m-15 1q4 5 8 0"
            fill="none"
            stroke="#622f38"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </>
      );
    case "jar":
      return (
        <g transform="rotate(12)">
          <ellipse
            cx="21"
            cy="-13"
            rx="20"
            ry="19"
            stroke="#9e4e3e"
            strokeWidth="8"
            fill="none"
          />
          <path
            d="M-17-45Q-9-25-29-14Q-45 2-23 31H18Q42 3 27-11Q9-26 17-45"
            fill="#c56640"
          />
          <path d="M-32-11Q0-6 30-11L34 2Q0 9-35 2Z" fill="#ffda8c" />
          <path
            d="M-28-4l12 5 12-5 12 5 12-5"
            stroke="#358782"
            fill="none"
            strokeWidth="4"
          />
          <rect x="-21" y="-49" width="42" height="10" rx="4" fill="#e99258" />
          <path
            d="M-22-17l6-8"
            stroke="#ffd2a3"
            strokeWidth="5"
            strokeLinecap="round"
          />
        </g>
      );
    case "anchor":
      return (
        <g
          transform="rotate(12)"
          fill="none"
          stroke="#356198"
          strokeWidth="10"
          strokeLinecap="round"
        >
          <circle cy="-38" r="13" />
          <path d="M0-25V31M-34 3Q-31 21 0 31Q31 21 34 3" />
          <path d="M-20-14H20" stroke="#f1b134" />
          <path
            stroke="none"
            fill="#356198"
            d="M-45 8l10-18 13 17ZM45 8L35-10 22 7Z"
          />
          <path stroke="#86d3eb" strokeWidth="3" d="M-2-4v24M15 20l7-5" />
        </g>
      );
    case "tambourine":
      return (
        <g transform="translate(0 -7) rotate(-20)">
          <circle r="36" fill="#fff2ca" stroke="#c34650" strokeWidth="10" />
          <circle r="26" stroke="#ffb64e" strokeWidth="3" fill="none" />
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <ellipse
              transform={`rotate(${a})`}
              key={a}
              cy="-37"
              rx="11"
              ry="6"
              fill="#ffdb50"
              stroke="#cb7d34"
              strokeWidth="2"
            />
          ))}
          <path
            fill="#43988d"
            d="M-8-13l22-6V8Q6 22 0 11Q-1 4 9 4V-9L-3-6v20q-8 11-15 3-4-8 10-8Z"
          />
        </g>
      );
    case "crook":
      return (
        <g transform="rotate(13)">
          <path
            d="M-9 36v-70q0-24 19-24t19 18q0 15-14 15"
            strokeWidth="12"
            stroke="#995532"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M-12-25v-14q3-15 15-15"
            fill="none"
            stroke="#ebad69"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path d="M-9-10Q-38-33-36-11T-9-7Q18 15 14-8T-9-10" fill="#409c99" />
          <circle cx="-9" cy="-9" r="7" fill="#ffcd63" />
        </g>
      );
    case "rainbow":
      return (
        <>
          {[
            "#ed616d",
            "#fc9953",
            "#ffdb57",
            "#6abc80",
            "#509bea",
            "#9467cc",
          ].map((fill, i) => (
            <path
              key={fill}
              d={`M${-44 + i * 6} 9a${44 - i * 6} ${44 - i * 6} 0 0 1 ${88 - i * 12} 0`}
              fill="none"
              stroke={fill}
              strokeWidth="7"
            />
          ))}
          {[-30, 30].map((x) => (
            <g key={x} transform={`translate(${x} 10)`}>
              <path
                fill="#fffeff"
                stroke="#bce0f7"
                strokeWidth="2"
                d="M-14 14q-20-6-6-21 4-3 8-2 11-25 25-1 19-2 14 14-2 10-17 10Z"
              />
            </g>
          ))}
        </>
      );
    case "whale":
      return (
        <>
          <path
            fill="#599fdb"
            d="M29 8Q27-15 52-22L44-4Q35 24 2 25C-50 27-52-37-8-37Q15-37 23-9Z"
          />
          <path
            fill="#4284c4"
            d="M40-8Q19-10 22-32Q38-30 41-19Q52-30 58-23Q59-12 40-8"
          />
          <path fill="#c8f2ff" d="M-37 3Q-19 22 22 15Q-11 44-37 3" />
          <circle cx="-20" cy="-11" r="4.5" fill="#133963" />
          <circle cx="-21" cy="-12" r="1.8" fill="#fff" />
          <ellipse cx="-12" cy="-3" rx="6" ry="3" fill="#ffb8b4" />
          <path
            d="M-9-40q-23-17-10-19 10-1 10 19m4 0q0-17 12-15 10 3-12 15"
            fill="#4ecbe9"
          />
        </>
      );
    case "ark":
      return (
        <>
          <path d="M-30-33H30V2H-30Z" fill="#edac58" />
          <path d="M-39-28L-17-48h32l24 20Z" fill="#bd533e" />
          {[-16, 0, 16].map((x) => (
            <rect
              key={x}
              x={x - 5}
              y="-23"
              rx="4"
              width="10"
              height="13"
              fill="#76413a"
            />
          ))}
          <path d="M-49-8H49L29 22H-27Z" fill="#a25d41" />
          <path
            d="M-48-5H48M-36 6H36"
            stroke="#f5bd73"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <path
            fill="#58b5d8"
            d="M-50 13Q-38 26-25 13Q-12 26 0 13Q12 26 25 13Q38 26 50 13L34 29H-34Z"
          />
        </>
      );
    default:
      return null;
  }
}
