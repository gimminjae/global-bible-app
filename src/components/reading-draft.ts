import { useEffect, useRef, useState } from "react";
import { today, type Sheet } from "@/domain/common";
import type { ReadingBatch } from "@/server/commands";
import { useApp } from "./ui";

type Part = ReadingBatch["sheets"][number];
type BookDraft = { counts: Record<number, number>; reflection: string };
type Decrement = Part["decrements"][number];
type SheetDraft = {
  settings?: Part["settings"];
  date: string;
  byDate: Record<string, Record<number, BookDraft>>;
  planDate?: string;
  decrements: Record<string, Decrement>;
};
type Drafts = Record<string, SheetDraft>;
export const emptyBook: BookDraft = { counts: {}, reflection: "" };

export function useReadingDraft() {
  const { data, view, go, notify, hasDraft, save } = useApp();
  const { year, owner, me } = data;
  const [drafts, setDrafts] = useState<Drafts>({});
  const [review, setReview] = useState(false);
  const [jump, setJump] = useState<{ sheet: string; book: number } | null>(
    null,
  );
  const retry = useRef<{ payload: string; id: string } | null>(null);
  const blank: SheetDraft = {
    date:
      view.day && data.plan?.days[view.day] && view.day <= today()
        ? view.day
        : [today(), year + "-12-31"].sort()[0],
    byDate: {},
    decrements: {},
  };
  function update(id: string, edit: (prev: SheetDraft) => SheetDraft) {
    setDrafts((prev) => ({ ...prev, [id]: edit(prev[id] ?? blank) }));
  }
  const sheets = data.sheets.map((s) => {
    const settings = drafts[s.id]?.settings;
    return settings
      ? { ...s, name: settings.name, archived: settings.archived }
      : s;
  });
  for (const [id, { settings }] of Object.entries(drafts)) {
    if (settings?.before === null && !sheets.some((s) => s.id === id))
      sheets.push({
        id,
        name: settings.name,
        archived: settings.archived,
        year,
        member_id: owner.id,
        count: 0,
        total: 0,
        rounds: 0,
        ot: 0,
      });
  }
  const activeId =
    view.draft && drafts[view.draft]?.settings?.before === null
      ? view.draft
      : data.sheet?.id;
  const sheet = sheets.find((s) => s.id === activeId) ?? null;
  const d = {
    ...data,
    sheet,
    sheets,
    entries: sheet && sheet.id !== data.sheet?.id ? [] : data.entries,
  };
  const current = (sheet && drafts[sheet.id]) || blank;
  const active = { ...current, books: current.byDate[current.date] ?? {} };
  function chooseDate(date: string, planDate?: string) {
    if (date === active.date && !planDate) return;
    const occupied = (books: Record<number, BookDraft> = {}) =>
      Object.values(books).some(
        (b) => Object.keys(b.counts).length || b.reflection.trim(),
      );
    const move = !planDate && occupied(active.books);
    if (move && occupied(active.byDate[date])) {
      notify(
        "이미 선택한 장이 있는 날짜입니다. 변경 목록에서 해당 날짜를 열어 주세요.",
      );
      return;
    }
    update(sheet!.id, (p) => {
      const byDate = { ...p.byDate };
      if (move) {
        byDate[date] = byDate[p.date];
        delete byDate[p.date];
      }
      return { ...p, byDate, date, planDate: planDate ?? p.planDate };
    });
  }

  function openSheet(
    id: string,
    book?: number,
    chapter?: number,
    date?: string,
  ) {
    if (date)
      update(id, (p) => ({
        ...p,
        date,
        planDate: data.plan?.days[date] ? date : p.planDate,
      }));
    setReview(false);
    const isNew = drafts[id]?.settings?.before === null;
    if (book && !chapter) setJump({ sheet: id, book });
    if (sheet?.id === id && !view.chapter && !chapter) {
      if (!book) window.scrollTo(0, 0);
      return;
    }
    go("/reading", {
      member: owner.id,
      month: view.month,
      day: view.day,
      ...(isNew ? { draft: id } : { sheet: id }),
      book,
      chapter,
    });
  }
  function create(name: string) {
    const id = crypto.randomUUID();
    update(id, (prev) => ({
      ...prev,
      settings: { name, archived: false, before: null },
    }));
    go("/reading", { member: owner.id, draft: id });
  }
  function configure(sheet: Sheet, name: string, archived: boolean) {
    const original = data.sheets.find((s) => s.id === sheet.id);
    update(sheet.id, (prev) => {
      const before =
        prev.settings?.before ??
        (original
          ? { name: original.name, archived: original.archived }
          : null);
      const unchanged = before?.name === name && before.archived === archived;
      return {
        ...prev,
        settings: unchanged ? undefined : { name, archived, before },
      };
    });
  }
  function editBook(book: number, edit: (prev: BookDraft) => BookDraft) {
    update(sheet!.id, (prev) => {
      const books = prev.byDate[prev.date] ?? {};
      return {
        ...prev,
        byDate: {
          ...prev.byDate,
          [prev.date]: { ...books, [book]: edit(books[book] ?? emptyBook) },
        },
      };
    });
  }
  // The displayed balance includes all unsaved dates in this sheet.
  const pendingReads: Record<string, number> = {};
  for (const books of Object.values(current.byDate))
    for (const [book, draft] of Object.entries(books))
      for (const [chapter, n] of Object.entries(draft.counts)) {
        const key = book + "-" + chapter;
        pendingReads[key] = (pendingReads[key] ?? 0) + n;
      }
  // Undo an opposing draft first. Never write to an existing history row.
  function adjust(book: number, chapter: number, direction: 1 | -1) {
    const key = book + "-" + chapter;
    update(sheet!.id, (prev) => {
      let date = prev.date;
      if (direction === -1 && !prev.byDate[date]?.[book]?.counts[chapter]) {
        date =
          Object.keys(prev.byDate)
            .filter((d) => prev.byDate[d][book]?.counts[chapter])
            .sort()
            .at(-1) ?? date;
      }
      const books = prev.byDate[date] ?? {};
      const current = books[book] ?? emptyBook;
      const n = current.counts[chapter] ?? 0;
      const pending = prev.decrements[key];
      if (!n && (direction === -1 || pending)) {
        const expected =
          pending?.expected ??
          (data.sheet?.id === sheet!.id ? (data.counts[key] ?? 0) : 0);
        const count = (pending?.count ?? 0) - direction;
        if (count < 0 || count > expected) return prev;
        const decrements = { ...prev.decrements };
        if (!count) delete decrements[key];
        else decrements[key] = { book, chapter, expected, count };
        return { ...prev, decrements };
      }
      const counts = { ...current.counts };
      if (n + direction === 0) delete counts[chapter];
      else counts[chapter] = n + direction;
      return {
        ...prev,
        byDate: {
          ...prev.byDate,
          [date]: { ...books, [book]: { ...current, counts } },
        },
      };
    });
  }

  const command: ReadingBatch = {
    type: "readingBatch",
    member: owner.id,
    year,
    sheets: [],
  };
  let count = 0,
    other = 0,
    removed = 0,
    orphan = 0;
  for (const [id, part] of Object.entries(drafts)) {
    const { settings } = part;
    const additions: Part["additions"] = [];
    for (const [date, books] of Object.entries(part.byDate))
      for (const [book, { counts, reflection }] of Object.entries(books)) {
        const chapters = Object.keys(counts).map(Number);
        if (!chapters.length) {
          if (reflection.trim()) orphan++;
          continue;
        }
        count += Object.values(counts).reduce((total, n) => total + n, 0);
        additions.push({
          book: Number(book),
          date,
          chapters: Object.values(counts).some((n) => n > 1)
            ? counts
            : chapters,
          reflection:
            me.id === owner.id ? reflection.trim() || undefined : undefined,
        });
      }
    const decrements = Object.values(part.decrements);
    removed += decrements.reduce((n, d) => n + d.count, 0);
    other += Number(!!settings);
    if (settings || additions.length || decrements.length)
      command.sheets.push({ id, settings, additions, decrements });
  }
  const dirty = !!(count || removed || other || orphan);
  useEffect(() => {
    if (!dirty) return;
    hasDraft.current = { owner: owner.id, year, me: me.id };
    notify("");
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      hasDraft.current = null;
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty, hasDraft, owner.id, year, me.id, notify]);

  function discard() {
    if (
      (other ||
        removed ||
        orphan ||
        Object.values(drafts).some((p) =>
          Object.values(p.byDate).some((books) =>
            Object.values(books).some((b) => b.reflection.trim()),
          ),
        )) &&
      !window.confirm(
        "아직 저장하지 않은 모든 읽기표 변경 사항과 묵상을 지울까요?",
      )
    )
      return;
    setDrafts({});
    setReview(false);
    retry.current = null;
    if (view.draft) go("/reading", { member: owner.id });
  }
  async function commit(reason?: string) {
    if (!command.sheets.length) return;
    const payload = JSON.stringify({ command, reason });
    if (retry.current?.payload !== payload)
      retry.current = { payload, id: crypto.randomUUID() };
    await save(
      command,
      reason,
      retry.current.id,
      view.draft && sheet
        ? { path: "/reading", member: owner.id, year, sheet: sheet.id }
        : undefined,
    );
    retry.current = null;
    // A book without a selected chapter still owns its note after the other changes commit.
    const remaining: Drafts = {};
    for (const [id, part] of Object.entries(drafts)) {
      const byDate: SheetDraft["byDate"] = {};
      for (const [date, books] of Object.entries(part.byDate)) {
        const kept = Object.entries(books).filter(
          ([, b]) => !Object.keys(b.counts).length && b.reflection.trim(),
        );
        if (kept.length) byDate[date] = Object.fromEntries(kept);
      }
      remaining[id] = {
        date: part.date,
        planDate: part.planDate,
        byDate,
        decrements: {},
      };
    }
    setDrafts(remaining);
    setReview(!!orphan);
    notify(
      orphan
        ? "선택한 변경 사항을 저장했습니다. 남은 묵상은 장을 선택해 주세요."
        : "읽기표 변경 사항을 저장했습니다.",
    );
  }
  return {
    d,
    drafts,
    active,
    review,
    setReview,
    openSheet,
    jump,
    setJump,
    create,
    configure,
    editBook,
    chooseDate,
    adjust,
    pendingReads,
    removed,
    update,
    dirty,
    count,
    other,
    orphan,
    discard,
    commit,
    command,
  };
}
export type ReadingEditor = ReturnType<typeof useReadingDraft>;
