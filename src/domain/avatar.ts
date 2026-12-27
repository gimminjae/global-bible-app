export const outfits = {
  mint: {
    name: "새싹 후드",
    price: 0,
    color: "#3cae91",
    accent: "#a3ecbd",
    sky: "#bdece5",
  },
  sailor: {
    name: "하늘 셔츠",
    price: 0,
    color: "#518dd1",
    accent: "#f4e6c0",
    sky: "#c9e8ff",
  },
  fleece: {
    name: "포근한 양",
    price: 0,
    color: "#ead1b6",
    accent: "#c68978",
    sky: "#ffdce4",
  },
  david: {
    name: "목동 다윗",
    price: 5,
    color: "#65924b",
    accent: "#fed378",
    sky: "#daefab",
  },
  daniel: {
    name: "다니엘과 사자",
    price: 8,
    color: "#dd7938",
    accent: "#ffe28c",
    sky: "#ffe2a0",
  },
  esther: {
    name: "왕비 에스더",
    price: 12,
    color: "#ae67a8",
    accent: "#ffd57c",
    sky: "#fbd5e9",
  },
  miriam: {
    name: "찬양하는 미리암",
    price: 14,
    color: "#168a9e",
    accent: "#84ebdc",
    sky: "#b4f4ef",
  },
  joseph: {
    name: "채색옷 요셉",
    price: 16,
    color: "#e36d5b",
    accent: "#76d4d4",
    sky: "#ffe2ac",
  },
  lydia: {
    name: "자주옷 루디아",
    price: 18,
    color: "#8d529c",
    accent: "#f7c1ec",
    sky: "#e0c7ff",
  },
  ruth: {
    name: "이삭 줍는 룻",
    price: 20,
    color: "#df8c4b",
    accent: "#ffeab0",
    sky: "#ffe7a0",
  },
  joshua: {
    name: "여호수아",
    price: 22,
    color: "#456184",
    accent: "#ffcf72",
    sky: "#cedcff",
  },
  peter: {
    name: "어부 베드로",
    price: 25,
    color: "#357bb5",
    accent: "#8bddd6",
    sky: "#a7e4f9",
  },
  moses: {
    name: "모세",
    price: 30,
    color: "#ae5142",
    accent: "#f5c26f",
    sky: "#ffc8ac",
  },
  solomon: {
    name: "지혜의 솔로몬",
    price: 35,
    color: "#284f99",
    accent: "#ffd875",
    sky: "#b2daff",
  },
  noah: {
    name: "노아",
    price: 40,
    color: "#5169ab",
    accent: "#f1ab60",
    sky: "#d5d8ff",
  },
} as const;
export const props = {
  none: { name: "소품 없음", price: 0 },
  sprig: { name: "올리브 가지", price: 0 },
  bible: { name: "작은 성경책", price: 0 },
  wheat: { name: "보리 이삭", price: 2 },
  grapes: { name: "포도 한 송이", price: 3 },
  scroll: { name: "말씀 두루마리", price: 4 },
  fish: { name: "작은 물고기", price: 6 },
  bread: { name: "오병이어", price: 7 },
  lamp: { name: "빛의 등잔", price: 8 },
  star: { name: "베들레헴 별", price: 9 },
  dove: { name: "평화의 비둘기", price: 10 },
  trumpet: { name: "금빛 나팔", price: 11 },
  lamb: { name: "아기 양", price: 12 },
  harp: { name: "다윗의 수금", price: 15 },
  lion: { name: "아기 사자", price: 18 },
} as const;
export const hairs = [
  "구름펌",
  "단발",
  "가르마",
  "긴 머리",
  "양갈래",
  "올림머리",
];
export const expressions = ["방긋", "활짝", "윙크", "수줍음", "반짝"];
export const skinTones = [
  "#ffe3c6",
  "#ffcea5",
  "#eeb084",
  "#c58560",
  "#90543d",
];
export const hairColors = [
  "#51362f",
  "#292839",
  "#9c5435",
  "#e9ac56",
  "#96628b",
  "#437573",
];
export const backgrounds = [
  "auto",
  "#adeddb",
  "#afdfff",
  "#ffd4dc",
  "#ffdf9e",
  "#ded3ff",
];
// Background values 0–5 are the original free palette. Scene numbers are permanent.
export const scenes = [
  {
    id: "lake",
    index: 6,
    name: "갈릴리 호수",
    price: 0,
    sky: "#6ccefa",
    light: "#e3fbeb",
  },
  {
    id: "dawn",
    index: 7,
    name: "새벽 언덕",
    price: 0,
    sky: "#ffa1ab",
    light: "#ffe99a",
  },
  {
    id: "garden",
    index: 8,
    name: "백합 정원",
    price: 4,
    sky: "#ffbada",
    light: "#fff2d6",
  },
  {
    id: "vineyard",
    index: 9,
    name: "포도원",
    price: 7,
    sky: "#bbb2fa",
    light: "#fff2c9",
  },
  {
    id: "snow",
    index: 10,
    name: "눈 내린 예배당",
    price: 12,
    sky: "#6f9bdb",
    light: "#e4f7ff",
  },
  {
    id: "bethlehem",
    index: 11,
    name: "별빛 베들레헴",
    price: 15,
    sky: "#393575",
    light: "#9c82d5",
  },
] as const;
export type Scene = (typeof scenes)[number];
export const sceneFor = (index: number) =>
  scenes.find((s) => s.index === index);
export type Outfit = keyof typeof outfits;
export type Prop = keyof typeof props;
export type Look = {
  outfit: Outfit;
  prop: Prop;
  hair: number;
  skin: number;
  hairColor: number;
  expression: number;
  glasses: boolean;
  background: number;
};
export const initialLook: Look = {
  outfit: "mint",
  prop: "none",
  hair: 0,
  skin: 0,
  hairColor: 0,
  expression: 0,
  glasses: false,
  background: 0,
};
// A stable, free look for a member who hasn't visited the wardrobe yet.
// Never base appearance on names, departments, or the order of a list.
export function starterLook(seed: number): Look {
  let value = seed >>> 0;
  const pick = (count: number) => {
    const index = value % count;
    value = Math.floor(value / count);
    return index;
  };
  return {
    ...initialLook,
    hair: pick(hairs.length),
    hairColor: pick(hairColors.length),
    background: 1 + pick(backgrounds.length - 1),
    expression: pick(expressions.length),
    outfit: pick(2) ? "mint" : "sailor",
    glasses: pick(4) === 0,
    prop: pick(3) === 0 ? "sprig" : "none",
  };
}
export const RANDOM_COST = 5;
export type Wallet = {
  chapters: number;
  comments: number;
  spent: number;
  randomSpent: number;
  owned: string[];
  version: string | null;
  look: Look | null;
  visible: boolean;
};
// A used roll is not an owned item. Corrections can exhaust all purchases,
// in which case new earnings cover the outstanding fee before they are spendable.
export const netPoints = (w: Wallet) =>
  w.chapters + w.comments - w.spent - (w.randomSpent ?? 0);
export const balance = (w: Wallet) => Math.max(0, netPoints(w));
export function purchases(look: Look, owned: string[]) {
  const scene = sceneFor(look.background);
  return [
    ...(scene ? [scene] : []),
    { id: look.outfit, ...outfits[look.outfit] },
    { id: look.prop, ...props[look.prop] },
  ].filter((item) => item.price && !owned.includes(item.id));
}
export const points = (n: number) => n.toLocaleString("ko-KR") + "P";

export type RecoveredItem = { id: string; name: string; cost: number };
export function recoveryNotice(items?: RecoveredItem[]) {
  if (!items?.length) return "";
  const names =
    items.length === 1
      ? items[0].name
      : items[0].name + " 외 " + (items.length - 1) + "개";
  return (
    names +
    " 회수 · 구매액 " +
    points(items.reduce((sum, i) => sum + i.cost, 0)) +
    " 복원"
  );
}
export const randomSettlement =
  "이미 쓴 랜덤 사용료 중 부족한 금액은 다음 적립분에서 먼저 정산해요.";
export const recoveryWarning =
  "적립한 포인트보다 사용한 포인트가 많아지면 잔액이 0P 이상이 될 때까지 구매 아이템을 무작위로 회수하고 구매액을 돌려드려요. 무료 아이템은 유지돼요.";

export function deductionWarning(wallet: Wallet, amount: number) {
  return [
    wallet.spent > 0 && recoveryWarning,
    netPoints(wallet) + wallet.spent < amount && randomSettlement,
  ]
    .filter(Boolean)
    .join(" ");
}
