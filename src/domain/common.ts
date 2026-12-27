import type { Look, Wallet } from "./avatar";
import type { ReadingPlan } from "./plan";
import books from "./books.json";
export { books };
export const REFLECTION_LIMIT = 2000;
export const today = (at = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(at);
export const currentYear = () => Number(today().slice(0, 4));
export const percent = (count: number, total = 1189) =>
  total ? Math.round((count / total) * 10000) / 100 : 0;
export function ranks<T>(
  rows: T[],
  score: (row: T) => number,
  label: (row: T) => string,
) {
  let rank = 0,
    prev = -1;
  return [...rows]
    .sort(
      (a, b) => score(b) - score(a) || label(a).localeCompare(label(b), "ko"),
    )
    .map((row) => {
      const n = score(row);
      if (n !== prev) {
        prev = n;
        rank++;
      }
      return { ...row, rank };
    });
}
export type Person = {
  preferPhoto?: boolean;
  avatar: Look | null;
  id: string;
  name: string;
  department_id: string | null;
  photo: string | null;
  admin: boolean;
  editor: boolean;
  active: boolean;
};
export type Member = Person & {
  super_admin: boolean;
  login_name: string;
  must_change: boolean;
};
export type Department = {
  id: string;
  name: string;
  color: string;
  photo: string | null;
  active: boolean;
};
export type Stats = {
  count: number;
  total: number;
  rounds: number;
  ot: number;
};
export type Team = Department & { total: number; rank: number };
export type Reader = Person & {
  monthly: number;
  count: number;
  included: boolean;
  group_id: string | null;
};
export type Sheet = Stats & {
  id: string;
  year: number;
  name: string;
  archived: boolean;
  member_id: string;
};
export type Entry = {
  id: string;
  sheet_id: string;
  sheet_name: string;
  book_id: number;
  chapter: number;
  end_chapter: number;
  delta: number;
  date: string;
  by: string;
  avatar: Look | null;
  reflection: string | null;
};
export type Audit = {
  id: string;
  actor: string;
  avatar: Look | null;
  action: string;
  target: string;
  reason: string | null;
  reflection: string | null;
  time: string;
  detail: Record<string, unknown>;
};
export type MissionComment = {
  avatar: Look | null;
  id: string;
  name: string;
  mine: boolean;
  passage: string;
  body: string;
  time: string;
};
export const COMMENT_PAGE_SIZE = 30;
export type CommentStatsRow = Pick<
  Person,
  "id" | "name" | "department_id" | "active" | "avatar"
> & {
  total: number;
  months: Record<string, number>;
};
export type Dashboard = {
  wallet: Wallet;
  commentStats: CommentStatsRow[];
  commentCounts: Record<string, number>;
  comments: MissionComment[];
  ownerStats: Stats;
  ownerIncluded: boolean;
  firstSheetId: string | null;
  me: Member;
  year: number;
  years: { year: number; closed: boolean }[];
  departments: Department[];
  teams: Team[];
  month: number;
  monthly: number;
  plan: ReadingPlan | null;
  ownPlan: boolean;
  completed: string[];
  roster: Reader[];
  members: (Member & { included: boolean | null; group_id: string | null })[];
  owner: Person;
  sheets: Sheet[];
  sheet: Sheet | null;
  counts: Record<string, number>;
  entries: Entry[];
  logs: Audit[];
  updated: string;
};

// Group only chapters with the same multiplicity. Ranges never bridge a gap.
export function chapterGroups(counts: Record<number, number>) {
  const groups = new Map<number, number[]>();
  for (const [chapter, times] of Object.entries(counts)) {
    const group = groups.get(times) ?? [];
    group.push(Number(chapter));
    groups.set(times, group);
  }
  return Array.from(groups, ([times, chapters]) => ({ times, chapters }));
}

export function chapterRuns(numbers: number[]) {
  const runs: { start: number; end: number }[] = [];
  for (const n of [...new Set(numbers)].sort((a, b) => a - b)) {
    const last = runs.at(-1);
    if (last && last.end + 1 === n) last.end = n;
    else runs.push({ start: n, end: n });
  }
  return runs;
}
export function rangeLabel(start: number, end: number) {
  return start === end ? String(start) : start + "–" + end;
}
export function entryLabel(e: Entry) {
  return (
    books[e.book_id - 1].name +
    " " +
    rangeLabel(e.chapter, e.end_chapter ?? e.chapter) +
    "장" +
    (e.delta < 0
      ? " · " + -e.delta + "회 차감"
      : e.delta > 1
        ? " · " + e.delta + "회"
        : "")
  );
}
