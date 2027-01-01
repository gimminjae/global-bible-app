import { currentYear } from "@/domain/common";
import type { View } from "./ui";

// Older builds put the selected year in every menu URL. A restored landing
// page should ask the server for its Seoul-year default, not replay that filter.
// A link to an actual sheet, mission, plan or report keeps its original scope.
export function followsCalendar(v: View) {
  return (
    v.path === "/" ||
    (["/reading", "/rankings", "/departments", "/me"].includes(v.path) &&
      !v.member &&
      !v.sheet &&
      !v.day &&
      !v.draft &&
      !v.department &&
      !v.chapter &&
      !v.book &&
      !v.logPage &&
      !v.page &&
      !v.list &&
      !v.month)
  );
}

export function entryView(v: View, year = currentYear()): View {
  if (!followsCalendar(v) || !v.year || v.year === year) return v;
  return { path: v.path };
}
