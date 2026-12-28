import { LandscapeArt } from "./avatar-landscapes";
import { useId } from "react";
import type { Scene } from "@/domain/avatar";

function Lilies({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path
        d="M0 70V0M0 46Q-27 37-21 16Q0 23 0 46M0 53Q30 40 21 25Q5 25 0 53"
        stroke="#38857b"
        strokeWidth="3"
        fill="#59b483"
      />
      {Array.from({ length: 6 }, (_, i) => (
        <path
          key={i}
          transform={`rotate(${i * 60})`}
          d="M0 0Q-14-9 0-24Q14-9 0 0"
          fill={i % 2 ? "#fff9dc" : "#fff"}
        />
      ))}
      <circle r="6" fill="#ffb337" />
    </g>
  );
}
function Bunch({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path
        d="M0 0Q-5-20 8-24M-4-3Q-26-3-25-22Q-6-24-4-3"
        fill="#add878"
        stroke="#3c8362"
        strokeWidth="3"
      />
      {[
        [-12, 0],
        [0, -5],
        [12, 0],
        [-7, 11],
        [7, 11],
        [0, 22],
      ].map(([x, y], i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r="8"
          fill={["#8d69c7", "#b388e4", "#7353ad"][i % 3]}
        />
      ))}
    </g>
  );
}
function Town({ night }: { night: boolean }) {
  return (
    <g>
      <path
        d="M0 154V98l22-14 22 14v25h30V98h33v35h25v-20h47V79h28v42h14V98h20v142H0Z"
        fill={night ? "#7265ae" : "#a8c8eb"}
      />
      <path
        d="M-2 240V141h13v-31h29v48h31v-25h39v36h42v-30h32v-32h41v33h20v100Z"
        fill={night ? "#4a4a8f" : "#638fc7"}
      />
      {night && (
        <path d="M11 110q14-33 29 0M184 107q20-43 41 0" fill="#464682" />
      )}
      {[18, 33, 81, 99, 160, 194, 213, 230].map((x, i) => (
        <path
          key={x}
          transform={`translate(${x},${i < 2 || i === 5 || i === 6 ? 126 : 158})`}
          d="M-3 6V0q3-8 6 0v6Z"
          fill="#ffdf89"
        />
      ))}
    </g>
  );
}

function Scenery({ scene }: { scene: Scene }) {
  switch (scene.id) {
    case "lake":
      return (
        <>
          <circle cx="192" cy="44" r="25" fill="#fff6ba" />
          <path
            d="M0 65V51q10-2 18 2Q37 16 60 49q28-5 28 16ZM158 83q6-12 21-10 12-21 32-5 12-18 31-16v31"
            fill="#fff"
            opacity=".85"
          />
          <path d="M0 90Q40 80 95 121Q201 50 240 94V147H0" fill="#67b3bf" />
          <path d="M0 111Q63 91 139 131Q208 95 240 106V173H0" fill="#439ba7" />
          <path d="M0 127H240V240H0" fill="#47c4d7" />
          <path d="M0 176q62-32 136-3t104-4v71H0" fill="#409ae1" />
          <g fill="#fff7df">
            <path d="M15 152l17-44v44Zm22-35 15 35H37Z" />
            <path
              d="M0 167h56m121-17h40m-24 7h35M22 196h39m36-43h33m44 42h46"
              stroke="#adefec"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </g>
          <path d="M7 155h52l-9 9H17" fill="#934f36" />
          <path
            d="M52 26q9-4 15 4 2-7 12-9M16 86q9-3 14 5 2-8 11-8"
            fill="none"
            stroke="#397498"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      );
    case "dawn":
      return (
        <>
          <circle cx="47" cy="95" r="52" fill="#fff6c4" opacity=".42" />
          <circle cx="47" cy="95" r="35" fill="#fffbd5" />
          <path
            d="M115 66h125V51h-16q-18-18-37 3-27-9-38 7h-34ZM3 33h55q-6-9-21-6-13-18-34 6"
            fill="#fff6ce"
            opacity=".8"
          />
          <path d="M0 157V128L73 82l65 44 68-45 34 28v65" fill="#d98181" />
          <path d="M0 157Q126 156 240 106V240H0" fill="#a76689" />
          <path d="M0 132q43-5 127 43t113-3v68H0" fill="#714677" />
          <path
            d="M209 146V64m-18 21h36"
            stroke="#703f64"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <path d="M0 202q54-35 138 0 69-28 102-12v50H0" fill="#4b486e" />
          {[13, 29, 46, 80, 159, 201, 219].map((x, i) => (
            <circle
              key={i}
              cx={x}
              cy={201 + (i % 3) * 8}
              r={i % 2 ? 3 : 5}
              fill="#ffc76f"
            />
          ))}
        </>
      );
    case "garden":
      return (
        <>
          <circle cx="200" cy="48" r="25" fill="#fff8e0" />
          <path
            d="M0 89q29-19 45 1 18-22 51 6 34-32 71 16 25-23 42-10 15-36 35-20v160H0"
            fill="#f396aa"
          />
          <path d="M0 138q95-32 133 15 79-51 107-41v128H0" fill="#77c899" />
          <path d="M0 169q135 48 240-17v88H0" fill="#429c7e" />
          {[
            [13, 115, 0.65],
            [217, 109, 0.6],
            [55, 151, 0.8],
            [162, 140, 0.6],
            [92, 197, 0.7],
            [135, 167, 0.9],
            [24, 175, 1.1],
            [213, 169, 1.2],
            [48, 223, 0.8],
            [189, 222, 0.94],
          ].map(([x, y, s]) => (
            <Lilies key={x} x={x} y={y} scale={s} />
          ))}
          {[
            [20, 39],
            [65, 18],
            [203, 84],
            [226, 32],
            [42, 64],
          ].map(([x, y]) => (
            <ellipse
              key={x}
              cx={x}
              cy={y}
              rx="4"
              ry="8"
              fill="#fff"
              opacity=".8"
              transform={`rotate(40 ${x} ${y})`}
            />
          ))}
        </>
      );
    case "vineyard":
      return (
        <>
          <circle cx="65" cy="78" r="23" fill="#fff8d4" />
          <path d="M0 102Q54 84 118 132Q205 70 240 96V240H0" fill="#94b36a" />
          <path d="M0 127Q126 110 240 126V240H0" fill="#ffdd91" />
          {[0, 1].map((i) => (
            <g key={i} transform={i ? "translate(240) scale(-1 1)" : ""}>
              <path
                d="M0 240v-78l100-32-53 110ZM66 240l44-110-15 110Z"
                fill="#6fac70"
              />
              <path
                d="M24 201V13Q37 41 99 2"
                fill="none"
                stroke="#a26b44"
                strokeWidth="10"
              />
              <path
                fill="#3b8869"
                d="M0 0h97Q86 27 70 24Q56 57 31 37Q35 63 0 81Z"
              />
              <path
                fill="#8bc774"
                d="M19 9q33-8 37 18-20 10-37-18M13 92Q5 71 43 54Q55 82 13 92"
              />
              <Bunch x={28} y={112} />
              <Bunch x={55} y={46} />
            </g>
          ))}
        </>
      );
    case "snow":
      return (
        <>
          <Town night={false} />
          <path d="M0 173q40-19 100 7 94-46 140-19v79H0" fill="#daeefa" />
          <path d="M178 172v-55l30-30 29 30v55" fill="#fffaf4" />
          <path
            stroke="#be5260"
            strokeLinecap="round"
            strokeWidth="6"
            fill="none"
            d="M174 119l34-35 30 33M208 90V59m-9 11h18"
          />
          <circle cx="207" cy="120" r="9" fill="#ffc567" />
          <path fill="#9c655b" d="M197 175v-22q10-19 20 0v22Z" />
          {[0, 1, 2].map((i) => (
            <g
              key={i}
              transform={`translate(${[29, 63, 228][i]} ${[171, 180, 195][i]}) scale(${[1, 0.64, 0.49][i]})`}
            >
              <path fill="#307887" d="M0-88l36 85h-72Z" />
              <path
                fill="white"
                d="M0-93l16 33-16-5-16 5ZM-18-49l18-8 18 8 6 15-24-9-24 9Z"
              />
            </g>
          ))}
          <path fill="white" d="M0 172q49 18 125 9 68 13 115 3v56H0" />
          {Array.from({ length: 38 }, (_, i) => (
            <circle
              key={i}
              cx={(i * 101 + 21) % 240}
              cy={(i * 47 + 24) % 182}
              r={(i % 3) + 1}
              fill="#fff"
            />
          ))}
        </>
      );
    case "bethlehem":
      return (
        <>
          <Town night />
          <path d="M0 172q81 36 128 14 55-18 112-15v69H0" fill="#343578" />
          <path d="M0 211q95-34 151-10 54 23 89 7v32H0" fill="#242855" />
          {[...Array(29)].map((_, i) => (
            <circle
              key={i}
              cx={(i * 87 + 22) % 240}
              cy={(i * 37 + 18) % 97}
              r={(i % 2) + 1.3}
              fill="#fff7c9"
            />
          ))}
          <circle cx="203" cy="43" r="33" fill="#ffe695" opacity=".16" />
          <circle cx="203" cy="43" r="22" fill="#ffd677" opacity=".3" />
          <path fill="#fff3af" d="M203 6l6 30 24 7-24 6-6 40-6-40-24-6 24-7Z" />
          <path fill="#fffad2" d="M30 16q-11 32 23 27Q40 63 22 48T30 16" />
        </>
      );
    default:
      return <LandscapeArt scene={scene} />;
  }
}

export function SceneBackground({ scene }: { scene: Scene }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <>
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor={scene.sky} />
          <stop offset=".6" stopColor={scene.light} />
        </linearGradient>
      </defs>
      <rect width="240" height="240" fill={`url(#${id})`} />
      <Scenery scene={scene} />
    </>
  );
}
export function SceneArt({ scene }: { scene: Scene }) {
  return (
    <svg className="avatarArt" viewBox="0 0 240 240" aria-hidden="true">
      <SceneBackground scene={scene} />
    </svg>
  );
}
