import type { Dashboard } from "@/domain/common";
import type { View } from "./ui";
import type { Screen } from "@/server/dashboard";

const paths: Record<string, Screen> = {
  "/": "home",
  "/avatar": "avatar",
  "/plans": "plans",
  "/mission": "mission",
  "/comment-stats": "comment-stats",
  "/reading": "reading",
  "/rankings": "rankings",
  "/departments": "departments",
  "/me": "profile",
  "/admin": "admin",
};

// Keep purely local choices (draft IDs, open book, rank tab) out of request keys.
export function screenRequest(
  v: View,
  current?: Dashboard | null,
  save = false,
) {
  const screen = paths[v.path] ?? "home";
  const q = new URLSearchParams();
  const year = v.year ?? current?.year;
  if (year) q.set("year", String(year));
  if (
    v.month &&
    [
      "home",
      "rankings",
      "departments",
      "reading",
      "plans",
      "comment-stats",
    ].includes(screen)
  )
    q.set("month", String(v.month));
  if (screen === "mission") {
    if (v.day) q.set("day", v.day);
    if (v.page) q.set("page", String(v.page));
  }
  if (screen === "reading") {
    if (!v.sheet && !v.list && !v.draft && !v.member) q.set("primary", "1");
    if (v.member && v.member !== current?.me.id) q.set("member", v.member);
    if (v.sheet) q.set("sheet", v.sheet);
    if (v.chapter && v.book) {
      q.set("book", String(v.book));
      q.set("chapter", String(v.chapter));
    }
    if (v.page) q.set("page", String(v.page));
  }
  if (["departments", "plans"].includes(screen) && v.department)
    q.set("department", v.department);
  if (screen === "admin" && v.all && v.all !== "members") q.set("all", v.all);
  if (v.logPage && ["admin", "profile", "reading"].includes(screen))
    q.set("logPage", String(v.logPage));
  if (save) q.set("screen", screen);
  return (save ? "change" : screen) + (q.size ? "?" + q.toString() : "");
}

const ttl = 30_000;
const limit = 24;
export class ScreenCache {
  private entries = new Map<string, { value: Dashboard; until: number }>();
  current: Dashboard | null = null;
  clear() {
    this.entries.clear();
    this.current = null;
  }
  invalidate() {
    this.entries.clear();
  }
  get(v: View) {
    if (
      !this.current ||
      v.path === "/avatar" ||
      v.path === "/admin" ||
      v.path === "/mission" ||
      v.path === "/comment-stats" ||
      (v.path === "/departments" && v.department) ||
      (v.member && v.member !== this.current.me.id) ||
      (v.path === "/plans" && (this.current.me.editor || this.current.me.admin))
    )
      return;
    const key = screenRequest(v, this.current);
    const item = this.entries.get(key);
    if (item && Date.now() < item.until) return item.value;
    this.entries.delete(key);
  }
  remember(v: View, d: Dashboard) {
    const prev = this.current?.me;
    if (
      prev &&
      (prev.id !== d.me.id ||
        prev.admin !== d.me.admin ||
        prev.editor !== d.me.editor ||
        prev.department_id !== d.me.department_id)
    )
      this.clear();
    this.current = d;
    if (v.path === "/comment-stats" || v.path === "/avatar") return;
    const key = screenRequest(v, d);
    this.entries.delete(key);
    if (this.entries.size >= limit)
      this.entries.delete(this.entries.keys().next().value!);
    this.entries.set(key, { value: d, until: Date.now() + ttl });
  }
}
