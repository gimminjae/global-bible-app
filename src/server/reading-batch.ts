import {
  books,
  chapterGroups,
  chapterRuns,
  type Member,
} from "../domain/common";
import { allowOwner } from "./auth";
import type { ReadingBatch } from "./commands";
import { check, type Db } from "./db";

type StoredSheet = { id: string; name: string; archived: boolean };
type Passage = {
  sheet: string;
  book: number;
  first: number;
  last: number;
  date: string;
  reflection: string | null;
  delta: number;
};
const stale =
  "다른 곳에서 읽기표가 변경되었습니다. 새로고침 후 횟수를 확인해 주세요.";

// Sheets are already locked in ID order. This separate statement sees the
// latest committed balances even if we waited for a concurrent save.
async function allocateDecrements(db: Db, sheets: ReadingBatch["sheets"]) {
  const wanted = sheets.flatMap((s) =>
    s.decrements.map((d) => ({ ...d, sheet: s.id })),
  );
  const allocations = new Map<
    string,
    { book: number; date: string; delta: number; chapters: number[] }[]
  >();
  if (!wanted.length) return allocations;
  const key = (d: { sheet: string; book: number; chapter: number }) =>
    [d.sheet, d.book, d.chapter].join(":");
  check(
    new Set(wanted.map(key)).size === wanted.length &&
      wanted.every(
        (d) => d.chapter <= books[d.book - 1].size && d.count <= d.expected,
      ),
    "차감할 장과 횟수를 확인해 주세요.",
    400,
  );
  const rows = await db.all<{
    sheet: string;
    book: number;
    chapter: number;
    date: string;
    balance: number;
  }>(
    `
    select w.sheet,w.book,w.chapter,to_char(e.read_date,'YYYY-MM-DD') as date,sum(e.delta)::int as balance
    from jsonb_to_recordset($1::jsonb) w(sheet uuid,book int,chapter int)
    join reading_events e on e.sheet_id=w.sheet and e.book_id=w.book
      and w.chapter between e.chapter and e.end_chapter and e.voided_at is null
    group by w.sheet,w.book,w.chapter,e.read_date
    having sum(e.delta)>0 order by e.read_date desc`,
    [JSON.stringify(wanted)],
  );
  const byChapter = new Map<string, typeof rows>();
  for (const row of rows) {
    const dates = byChapter.get(key(row)) ?? [];
    dates.push(row);
    byChapter.set(key(row), dates);
  }
  const groups = new Map<
    string,
    { book: number; date: string; delta: number; chapters: number[] }
  >();
  for (const d of wanted) {
    const dates = byChapter.get(key(d)) ?? [];
    check(dates.reduce((n, r) => n + r.balance, 0) === d.expected, stale, 409);
    let left = d.count;
    for (const row of dates) {
      if (!left) break;
      const amount = Math.min(left, row.balance);
      const k = [d.sheet, d.book, row.date, amount].join(":");
      let group = groups.get(k);
      if (!group) {
        group = { book: d.book, date: row.date, delta: -amount, chapters: [] };
        groups.set(k, group);
        const list = allocations.get(d.sheet) ?? [];
        list.push(group);
        allocations.set(d.sheet, list);
      }
      group.chapters.push(d.chapter);
      left -= amount;
    }
  }
  return allocations;
}

// The caller owns a single transaction and has reserved the idempotency key.
// Read, lock and write sets of rows, irrespective of the number of edits.
export async function applyReadingBatch(
  db: Db,
  me: Member,
  batch: ReadingBatch,
  mutationId: string,
  reason?: string,
) {
  const { member, year, sheets } = batch;
  const ids = sheets.map((s) => s.id);
  check(
    new Set(ids).size === ids.length,
    "같은 읽기표를 중복으로 지정할 수 없습니다.",
    400,
  );
  const owner = await db.one<{
    id: string;
    department_id: string | null;
    closed: boolean;
    sheets: StoredSheet[];
  }>(
    `with target as materialized (
       select m.id,m.department_id,r.closed,
         (m.id=$4 or $5::boolean or ($6::boolean and m.department_id=$7)) allowed
       from members m join member_reading_years p on p.member_id=m.id
       join reading_years r on r.year=p.year where m.id=$1 and p.year=$2
     ), originals as (
       select id,name,archived from reading_sheets
       where id=any($3::uuid[]) and member_id=$1 and year=$2
         and (select allowed from target) order by id for update
     )
     select t.id,t.department_id,t.closed,
       coalesce((select json_agg(s) from originals s),'[]') sheets
     from target t`,
    [member, year, ids, me.id, me.admin, me.editor, me.department_id],
  );
  allowOwner(me, owner);
  check(!owner.closed || me.admin, "마감된 연도입니다.");
  if (owner.closed || member !== me.id)
    check(reason, "변경 사유를 입력해 주세요.", 400);
  const originals = new Map(owner.sheets.map((s) => [s.id, s]));
  const creates: StoredSheet[] = [],
    edits: StoredSheet[] = [];
  for (const s of sheets)
    if (s.decrements.length) check(originals.has(s.id), stale, 409);
  const allocations = await allocateDecrements(db, sheets);
  const groups: Passage[] = [];
  const logs: { action: string; detail: object }[] = [];
  let added = 0,
    decremented = 0;
  for (const { id, settings, additions, decrements } of sheets) {
    const original = originals.get(id);
    const creating = settings?.before === null;
    check(creating ? !original : !!original, stale, 409);
    const sheet = settings
      ? { id, name: settings.name, archived: settings.archived }
      : original!;
    const log = (action: string, detail: object) =>
      logs.push({
        action,
        detail: { year, sheet: sheet.name, sheetId: id, ...detail },
      });
    if (settings) {
      if (creating) {
        creates.push(sheet);
        log("읽기표 생성", { id, name: sheet.name, archived: sheet.archived });
      } else {
        check(
          original?.name === settings.before?.name &&
            original?.archived === settings.before?.archived,
          stale,
          409,
        );
        edits.push(sheet);
        log("읽기표 변경", { before: original, after: sheet });
      }
    }
    if (!additions.length && !decrements.length) continue;
    // Edits made before archiving and edits after restoring are saved together.
    check(
      !original?.archived || !sheet.archived,
      "보관한 읽기표를 먼저 복원하세요.",
      409,
    );
    check(
      new Set(additions.map((b) => b.date + ":" + b.book)).size ===
        additions.length,
      "같은 날짜의 같은 책은 한 번에 선택해 주세요.",
      400,
    );
    function insert(
      book: number,
      chapters: number[],
      date: string,
      reflection: string | null,
      delta: number,
    ) {
      check(
        date.startsWith(year + "-"),
        "읽기표와 같은 연도의 날짜를 선택하세요.",
        400,
      );
      const firstItem = groups.length + 1;
      for (const { start, end } of chapterRuns(chapters))
        groups.push({
          sheet: id,
          book,
          first: start,
          last: end,
          date,
          reflection,
          delta,
        });
      log(delta > 0 ? "읽기 추가" : "읽기 차감", {
        mutationId,
        firstItem,
        lastItem: groups.length,
        book: books[book - 1].name,
        bookId: book,
        chapters,
        date,
        ...(delta < 0 ? { times: -delta } : delta > 1 ? { reads: delta } : {}),
      });
    }
    for (const b of additions) {
      check(
        member === me.id || b.reflection === undefined,
        "묵상은 본인만 작성할 수 있습니다.",
      );
      const counts = Array.isArray(b.chapters)
        ? Object.fromEntries(b.chapters.map((chapter) => [chapter, 1]))
        : b.chapters;
      check(
        Object.keys(counts).every((n) => Number(n) <= books[b.book - 1].size),
        "장 범위를 확인해 주세요.",
        400,
      );
      for (const group of chapterGroups(counts)) {
        insert(
          b.book,
          group.chapters,
          b.date,
          b.reflection || null,
          group.times,
        );
        added += group.chapters.length * group.times;
      }
    }
    for (const g of allocations.get(id) ?? []) {
      insert(g.book, g.chapters, g.date, null, g.delta);
      decremented -= g.chapters.length * g.delta;
    }
  }
  // No writes until every target, date, book and editor has been validated.
  await db.all(
    `with created as (
       insert into reading_sheets(id,member_id,year,name,archived)
       select id,$1,$2,name,archived from jsonb_to_recordset($3::jsonb) as s(id uuid,name text,archived boolean)
     ), edited as (
       update reading_sheets s set name=b.name,archived=b.archived
       from jsonb_to_recordset($4::jsonb) as b(id uuid,name text,archived boolean) where s.id=b.id
     ), added as (
       insert into reading_events(sheet_id,year,book_id,chapter,end_chapter,read_date,recorded_by,mutation_id,item_index,reflection,delta)
       select b.sheet,$2,b.book,b.first,b.last,b.date,$5,$6,b.idx,b.reflection,b.delta
       from rows from (jsonb_to_recordset($7::jsonb) as
         (sheet uuid,book int,first int,last int,date date,reflection text,delta int))
       with ordinality b(sheet,book,first,last,date,reflection,delta,idx)
     )
     insert into audit_logs(actor,target,department_id,action,reason,detail)
     select $5,$1,$8,action,$9,detail from jsonb_to_recordset($10::jsonb) as l(action text,detail jsonb)`,
    [
      member,
      year,
      JSON.stringify(creates),
      JSON.stringify(edits),
      me.id,
      mutationId,
      JSON.stringify(groups),
      owner.department_id,
      reason,
      JSON.stringify(logs),
    ],
  );
  return { added, decremented, created: creates.length, edited: edits.length };
}
