// Original scalable illustration shared by the sign-in screen and reading summary.
import { writeFileSync } from "node:fs";
let seed = 435;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
const tree = (x, y, h, fill, shape = "pine") =>
  `<use href="#${shape}" transform="translate(${x} ${y}) scale(${h / 100})" fill="${fill}"/>`;
const grove = (x, y, n, span, h, c) =>
  repeat(n, (i) =>
    tree(
      Math.round(x + (i * span) / n),
      y + Math.round(rand() * 12),
      Math.floor(h * (0.5 + rand() * 0.65)),
      c,
      rand() < 0.65 ? "pine" : "oak",
    ),
  );
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 960" fill="none">
<defs>
<linearGradient id="sky" x2="0" y2="1"><stop stop-color="#b8e0d8"/><stop offset=".36" stop-color="#e2eee0"/><stop offset=".61" stop-color="#fff0c9"/><stop offset="1" stop-color="#f7dea0"/></linearGradient>
<linearGradient id="grass" x2=".25" y2="1"><stop stop-color="#a3c381"/><stop offset="1" stop-color="#458974"/></linearGradient>
<linearGradient id="field" x2="0" y2="1"><stop stop-color="#66a077"/><stop offset="1" stop-color="#236958"/></linearGradient>
<radialGradient id="light"><stop stop-color="#fff3bc"/><stop offset="1" stop-color="#ffe9a7" stop-opacity="0"/></radialGradient>
<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence baseFrequency=".64" numOctaves="3" stitchTiles="stitch"/></filter>
<path id="pine" d="M-3 0v-12l-20 1 13-26-10 3 12-24-6 1L0-100l13 43-6-1 12 26-9-3 14 25-21-2V0Z"/>
<path id="oak" d="M-4 0v-21Q-30-26-19-63Q-8-110 4-98Q17-94 22-59Q34-19 3-21L4 0Z"/>
<g id="fl"><circle r="4" fill="#fff6c8"/><circle cy="-5" r="3.4" fill="#fffde9"/><circle cx="5" r="3.4" fill="#fffde9"/><circle cx="-5" r="3.4" fill="#fffde9"/><circle cy="5" r="3.4" fill="#fffde9"/><circle r="2.8" fill="#f3b039"/></g>
</defs>
<path fill="url(#sky)" d="M0 0h900v960H0z"/>
<circle fill="url(#light)" cx="342" cy="495" r="305"/><circle cx="342" cy="484" r="69" fill="#fffbe4"/>
<g fill="#fffdf2" opacity=".74"><path d="M-100 369q76-17 131-10 80-50 129-9 49-4 112 16Z"/><path d="M525 320q63-17 105-15 66-51 104-11 81-5 94 19l145 9Z"/><path d="M141 450q40-7 74-7 54-21 94 0l116 8Z"/></g>
<g stroke="#507f73" stroke-linecap="round" stroke-width="3.3"><path d="M481 393q12-1 20 8 6-14 22-16M538 373q10 0 15 7 7-11 16-12M451 365q8 0 14 6 3-7 13-10"/></g>
<path fill="#cddbb9" d="M0 460Q140 465 298 535C444 546 517 447 690 467L900 395V960H0Z"/>
<path fill="#a6c8ac" d="M0 463C104 497 113 516 259 546S516 552 636 502Q765 468 900 481V960H0Z"/>
<path fill="#86b7a1" d="M900 449Q827 452 765 497C529 562 509 579 328 589L0 582V960H900Z"/>
<path fill="#649d8c" d="M0 482Q97 520 179 560T511 611L900 553V960H0Z"/>
${grove(0, 567, 30, 207, 68, "#649d8c")}
<path fill="#b2cb88" d="M0 603Q300 635 580 566Q748 531 900 573V960H0Z"/>
${grove(712, 567, 29, 190, 100, "#477f69")}
${tree(544, 581, 135, "#377965", "oak")}${tree(517, 586, 83, "#60946a", "oak")}${tree(738, 565, 161, "#386d59", "oak")}
<g transform="translate(578 388)">
<path d="M0 115L51 56l51 59v72H0Z" fill="#fff8dc"/>
<path d="M102 115h56v64l-56 8" fill="#e4c794"/>
<path d="M51 56h64l52 62h-66Z" fill="#b66042"/><path d="M-6 117l57-65 56 65" stroke="#874f39" stroke-width="8"/>
<path d="M32 81V43h39v38Z" fill="#fff5d2"/><path d="M64 44h15v38H64z" fill="#dbbf8f"/>
<path d="M24 45L48-13l26 58Z" fill="#315e52"/><path d="M48-13l35 58H69Z" fill="#244b44"/>
<path d="M48-13V-44M37-33h22" stroke="#765943" stroke-width="5"/>
<path d="M43 72V59q5-10 10 0v13Z" fill="#3b6456"/>
<circle cx="51" cy="108" r="10" fill="#507665" stroke="#e9d8ae" stroke-width="4"/>
<path d="M35 187v-37a16 16 0 0 1 32 0v37" fill="#86563d"/><path d="M51 136V187" stroke="#5f4432" stroke-width="2"/>
<path d="M12 163v-23q6-12 12 0v23Zm66 0v-23q6-12 12 0v23Zm34 0v-23q6-12 12 0v23Zm24-3v-23q6-12 12 0v23Z" fill="#396757"/></g>
${grove(739, 573, 11, 154, 79, "#356d59")}${grove(474, 588, 12, 100, 44, "#5e995f")}
<path fill="url(#grass)" d="M0 715C270 651 537 508 900 579V960H0Z"/>
<path fill="#e9da9f" d="M615 573C561 601 778 607 555 659S477 785 651 824L785 864C603 778 383 735 587 669S572 597 641 573Z"/>
<path fill="#478775" d="M0 561Q154 550 431 726L0 904Z"/>
${grove(-4, 623, 23, 197, 149, "#36755f")}
<path fill="url(#field)" d="M0 592C214 599 452 799 900 803V960H0Z"/>
<path fill="#2f795f" d="M900 621Q784 658 681 728T276 899H900Z"/>
${grove(803, 696, 12, 122, 170, "#22634f")}
<path fill="#1b594c" d="M900 684Q746 716 620 819T190 960H900Z"/>
<path fill="#184f44" d="M0 744Q244 791 477 960H0Z"/>
${repeat(415, () => {
  const x = Math.floor(rand() * 930),
    y = Math.floor(rand() * 300 + 617);
  if (y < 710 && x > 300 && x < 690) return "";
  return `<ellipse cx="${x}" cy="${y}" rx="${Math.floor(2 + rand() * 5)}" ry="1.5" fill="#f6df82" opacity="${rand() * 0.7}"/>`;
})}
${repeat(112, () => {
  const x = Math.floor(rand() * 960),
    y = Math.round(800 + 170 * rand() + 110 * Math.sin((Math.PI * x) / 900)),
    h = Math.round(23 + rand() * 87);
  return `<g transform="translate(${x} ${y}) rotate(${Math.round(rand() * 58 - 29)})"><path d="M0 0q-7 -23 0 -${h}" stroke="#92b974" stroke-width="2"/><path d="M-2 -12q-22 0-23-23Q-6-33-2-12M-2-21q2-22 21-24Q18-26-2-21" fill="${rand() < 0.5 ? "#6e9c61" : "#478660"}"/><g transform="translate(0 -${h})">${rand() < 0.52 ? '<use href="#fl"/>' : '<circle r="5" fill="#efc459"/>'}</g></g>`;
})}
<path fill="#000" opacity=".083" filter="url(#grain)" d="M0 0h900v960H0z" style="mix-blend-mode:multiply"/></svg>`;
writeFileSync("public/valley.svg", svg);
