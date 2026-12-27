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
  david: {
    name: "목동 다윗",
    price: 5,
    color: "#65924b",
    accent: "#fed378",
    sky: "#daefab",
  },
  esther: {
    name: "왕비 에스더",
    price: 12,
    color: "#ae67a8",
    accent: "#ffd57c",
    sky: "#fbd5e9",
  },
  joseph: {
    name: "채색옷 요셉",
    price: 16,
    color: "#e36d5b",
    accent: "#76d4d4",
    sky: "#ffe2ac",
  },
  ruth: {
    name: "이삭 줍는 룻",
    price: 20,
    color: "#df8c4b",
    accent: "#ffeab0",
    sky: "#ffe7a0",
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
  wheat: { name: "보리 이삭", price: 2 },
  scroll: { name: "말씀 두루마리", price: 4 },
  fish: { name: "작은 물고기", price: 6 },
  lamp: { name: "빛의 등잔", price: 8 },
  dove: { name: "평화의 비둘기", price: 10 },
  lamb: { name: "아기 양", price: 12 },
  harp: { name: "다윗의 수금", price: 15 },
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
export type Wallet = {
  chapters: number;
  comments: number;
  spent: number;
  owned: string[];
  version: string | null;
  look: Look | null;
  visible: boolean;
};
export const balance = (w: Wallet) => w.chapters + w.comments - w.spent;
export function purchases(look: Look, owned: string[]) {
  return [
    { id: look.outfit, ...outfits[look.outfit] },
    { id: look.prop, ...props[look.prop] },
  ].filter((item) => item.price && !owned.includes(item.id));
}
export const points = (n: number) => n.toLocaleString("ko-KR") + "P";
