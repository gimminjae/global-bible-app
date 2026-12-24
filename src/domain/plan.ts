import { books } from "./common";

export type Passage = { book: number; start: number; end: number };
export type PlanDays = Record<string, Passage[]>;
export type ReadingPlan = {
  title: string;
  days: PlanDays;
  department_id: string | null;
  version: string;
};

export function chaptersOf(ranges: Passage[]) {
  return ranges.flatMap(({ book, start, end }) =>
    Array.from({ length: end - start + 1 }, (_, i) => ({
      book,
      chapter: start + i,
      key: book + "-" + (start + i),
    })),
  );
}
export function passageText(ranges: Passage[]) {
  return ranges
    .map(
      ({ book, start, end }) =>
        books[book - 1].name +
        " " +
        start +
        (start === end ? "" : "–" + end) +
        "장",
    )
    .join(", ");
}
export function validDay(ranges: Passage[]) {
  if (
    !ranges.length ||
    ranges.some(
      (r) =>
        !books[r.book - 1] ||
        !Number.isInteger(r.start) ||
        !Number.isInteger(r.end) ||
        r.start < 1 ||
        r.start > r.end ||
        r.end > books[r.book - 1].size,
    )
  )
    return false;
  const chapters = chaptersOf(ranges);
  return new Set(chapters.map((c) => c.key)).size === chapters.length;
}
export function nearestDay(days: PlanDays, date: string) {
  const dates = Object.keys(days).sort();
  return dates.find((d) => d >= date) ?? dates.at(-1);
}
export const monthOf = (date: string) => Number(date.slice(5, 7));
export const shortDate = (date: string) =>
  monthOf(date) + "월 " + Number(date.slice(-2)) + "일";
