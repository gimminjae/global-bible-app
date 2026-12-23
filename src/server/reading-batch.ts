import { books, type Member } from "../domain/common";
import { allowOwner } from "./auth";
import type { ReadingBatch } from "./commands";
import { check, type Db } from "./db";

type StoredSheet = { id: string; name: string; archived: boolean };
type StoredEntry = {
  id: string;
  sheet_id: string;
  book_id: number;
  chapter: number;
  date: string;
  reflection: string | null;
};
type Group = {
  sheet: string;
  book: number;
  chapters: number[];
  date: string;
  reflection: string | null;
  offset_index: number;
};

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
  const changed = sheets.flatMap((s) => s.changes.map((e) => e.entry));
  check(
    new Set(ids).size === ids.length &&
      new Set(changed).size === changed.length,
    "같은 읽기표나 기록을 중복으로 수정할 수 없습니다.",
    400,
  );
  const stale =
    "다른 곳에서 변경된 읽기표나 기록이 있습니다. 변경 내용을 확인해 주세요.";
  // Lock existing events before their sheets, as older clients do. Only the
  // owner or their editor may lock rows, even on a rejected request.
  const owner = await db.one<{
    id: string;
    department_id: string | null;
    closed: boolean;
    events: StoredEntry[];
    sheets: StoredSheet[];
  }>(
    `with target as materialized (
       select m.id,m.department_id,r.closed,
         (m.id=$5 or $6::boolean or ($7::boolean and m.department_id=$8)) allowed
       from members m join member_reading_years p on p.member_id=m.id
       join reading_years r on r.year=p.year where m.id=$1 and p.year=$2
     ), entries as materialized (
       select e.id,e.sheet_id,e.book_id,e.chapter,to_char(e.read_date,'YYYY-MM-DD') date,e.reflection
       from reading_events e join reading_sheets s on s.id=e.sheet_id
       where e.id=any($3::uuid[]) and s.member_id=$1 and s.year=$2 and e.voided_at is null
         and (select allowed from target)
       order by e.id for update of e
     ), originals as (
       select id,name,archived from reading_sheets
       where id=any($4::uuid[]) and member_id=$1 and year=$2
         and (select allowed from target) and (select count(*) from entries)=cardinality($3::uuid[])
       order by id for update
     )
     select t.id,t.department_id,t.closed,
       coalesce((select json_agg(e) from entries e),'[]') events,
       coalesce((select json_agg(s) from originals s),'[]') sheets
     from target t`,
    [member, year, changed, ids, me.id, me.admin, me.editor, me.department_id],
  );
  allowOwner(me, owner);
  check(!owner.closed || me.admin, "마감된 연도입니다.");
  if (owner.closed || member !== me.id)
    check(reason, "변경 사유를 입력해 주세요.", 400);
  const entries = new Map(owner.events.map((e) => [e.id, e]));
  check(entries.size === changed.length, stale, 409);
  const originals = new Map(owner.sheets.map((s) => [s.id, s]));
  const creates: StoredSheet[] = [],
    edits: StoredSheet[] = [];
  const groups: Group[] = [];
  const logs: { action: string; detail: object }[] = [];
  let added = 0,
    corrected = 0,
    voided = 0,
    index = 0;

  for (const { id, settings, additions, changes } of sheets) {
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
    if (!additions.length && !changes.length) continue;
    // Edits made before archiving and edits after restoring are saved together.
    check(
      !original?.archived || !sheet.archived,
      "보관한 읽기표를 먼저 복원하세요.",
      409,
    );
    check(
      new Set(additions.map((b) => b.book)).size === additions.length,
      "같은 책은 한 번만 선택해 주세요.",
      400,
    );
    function insert(
      book: number,
      chapters: number[],
      date: string,
      reflection: string | null,
    ) {
      check(
        date.startsWith(year + "-"),
        "읽기표와 같은 연도의 날짜를 선택하세요.",
        400,
      );
      const firstItem = index + 1;
      groups.push({
        sheet: id,
        book,
        chapters,
        date,
        reflection,
        offset_index: index,
      });
      index += chapters.length;
      return { mutationId, firstItem, lastItem: index };
    }
    for (const b of additions) {
      check(
        member === me.id || b.reflection === undefined,
        "묵상은 본인만 작성할 수 있습니다.",
      );
      const chapters = [...new Set(b.chapters)];
      const book = books[b.book - 1];
      check(
        chapters.every((n) => n <= book.size),
        "장 범위를 확인해 주세요.",
        400,
      );
      const range = insert(b.book, chapters, b.date, b.reflection || null);
      added += chapters.length;
      log("읽기 추가", {
        ...range,
        book: book.name,
        bookId: b.book,
        chapters,
        date: b.date,
      });
    }
    for (const change of changes) {
      const e = entries.get(change.entry);
      check(e && e.sheet_id === id, stale, 409);
      const detail = {
        entry: e.id,
        book: books[e.book_id - 1].name,
        chapter: e.chapter,
        before: e.date,
      };
      if (change.type === "void") {
        voided++;
        log("읽기 취소", { ...detail, after: null });
      } else {
        check(
          member === me.id || change.reflection === undefined,
          "묵상은 본인만 작성할 수 있습니다.",
        );
        const note =
          change.reflection === undefined
            ? e.reflection
            : change.reflection || null;
        const range = insert(e.book_id, [e.chapter], change.date, note);
        corrected++;
        log("읽기 기록 수정", { ...detail, ...range, after: change.date });
      }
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
     ), removed as (
       update reading_events set voided_at=now(),voided_by=$5,reflection=null where id=any($6::uuid[])
     ), added as (
       insert into reading_events(sheet_id,year,book_id,chapter,read_date,recorded_by,mutation_id,item_index,reflection)
       select b.sheet,$2,b.book,n.chapter,b.date,$5,$7,b.offset_index+n.ord,b.reflection
       from jsonb_to_recordset($8::jsonb) as b(sheet uuid,book int,chapters int[],date date,reflection text,offset_index int)
       cross join lateral unnest(b.chapters) with ordinality n(chapter,ord)
     )
     insert into audit_logs(actor,target,department_id,action,reason,detail)
     select $5,$1,$9,action,$10,detail from jsonb_to_recordset($11::jsonb) as l(action text,detail jsonb)`,
    [
      member,
      year,
      JSON.stringify(creates),
      JSON.stringify(edits),
      me.id,
      changed,
      mutationId,
      JSON.stringify(groups),
      owner.department_id,
      reason,
      JSON.stringify(logs),
    ],
  );
  return {
    added,
    corrected,
    voided,
    created: creates.length,
    edited: edits.length,
  };
}
