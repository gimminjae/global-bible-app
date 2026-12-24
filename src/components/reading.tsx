import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  useReadingDraft,
  emptyBook,
  type ReadingEditor,
} from "./reading-draft";
import { Logs } from "./admin";
import {
  BookOpen,
  Plus,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  CalendarDays,
  PenLine,
  LockKeyhole,
  History,
  Archive,
  Minus,
  Settings2,
  ListChecks,
  Check,
  ChevronUp,
} from "lucide-react";
import {
  books,
  percent,
  today,
  REFLECTION_LIMIT,
  type Entry,
  type Sheet,
  type Dashboard,
} from "@/domain/common";
import {
  Problem,
  useApp,
  Title,
  Bar,
  Empty,
  Select,
  Toggle,
  Reflection,
} from "./ui";
import { chaptersOf, nearestDay, passageText, shortDate } from "@/domain/plan";
import { Progress } from "./overview";
const closed = (d: Dashboard) =>
  !!d.years.find((y) => y.year === d.year)?.closed;
const canWrite = (d: Dashboard) =>
  d.me.admin || (d.me.id === d.owner.id && !closed(d));
const needReason = (d: Dashboard) => closed(d) || d.me.id !== d.owner.id;
function useNewSheet(editor: ReadingEditor) {
  const { data: d, open } = useApp();
  return () =>
    open({
      title: "읽기표 추가",
      content: (
        <>
          <p className="muted">
            {d.owner.name} · {d.year}년
          </p>
          <p className="muted">
            새 읽기표에 장과 묵상을 추가한 뒤 하단의 한 번에 저장을 눌러 주세요.
          </p>
          <label>
            읽기표 이름
            <input
              name="name"
              placeholder="예) 아침 묵상"
              required
              maxLength={60}
            />
          </label>
        </>
      ),
      label: "읽기표 추가하기",
      onSubmit: async (f) => {
        if (!f.name.trim())
          throw new Problem(400, "읽기표 이름을 입력해 주세요.");
        editor.create(f.name.trim());
      },
    });
}
function DateField({ year, initial }: { year: number; initial?: string }) {
  const limit = [today(), year + "-12-31"].sort()[0];
  return (
    <label>
      읽은 날짜
      <input
        required
        name="date"
        type="date"
        defaultValue={initial || limit}
        min={year + "-01-01"}
        max={limit}
      />
    </label>
  );
}
function ReflectionField({
  initial = "",
  action,
  onDraft,
}: {
  initial?: string;
  action?: ReactNode;
  onDraft?: (value: string) => void;
}) {
  const id = useId();
  const [text, setText] = useState(initial);
  const { busy } = useApp();
  const value = onDraft ? initial : text;
  return (
    <div className="min-w-0">
      <div className="between flex-wrap mb-2">
        <label htmlFor={id}>묵상 내용 (선택)</label>
        {action}
      </div>
      <textarea
        id={id}
        name="reflection"
        aria-describedby={id + "-hint"}
        placeholder={
          onDraft
            ? "이 책에서 선택한 장에 남길 묵상을 적어 주세요."
            : "읽으며 마음에 남은 말씀이나 생각을 적어 보세요."
        }
        maxLength={REFLECTION_LIMIT}
        rows={onDraft ? 2 : 4}
        disabled={busy}
        value={value}
        onChange={(e) => (onDraft ?? setText)(e.target.value)}
      />
      <small id={id + "-hint"} className="between">
        <span className="flex items-center gap-1">
          <LockKeyhole size={13} />
          나만 볼 수 있어요
        </span>
        <span>
          {value.length.toLocaleString("ko-KR")} /{" "}
          {REFLECTION_LIMIT.toLocaleString("ko-KR")}
        </span>
      </small>
    </div>
  );
}
function Entries({ editor }: { editor: ReadingEditor }) {
  const { view, open, go, busy } = useApp();
  const { d, drafts, editEntry } = editor;
  const own = d.owner.id === d.me.id;
  const edit = (entry: Entry, cancel = false) => {
    const pending = drafts[entry.sheet_id]?.entries[entry.id];
    const current = pending ?? entry;
    open({
      title: cancel
        ? "읽기 기록 취소"
        : own
          ? "읽기 기록 수정"
          : "읽은 날짜 수정",
      danger: cancel,
      label: cancel ? "취소 목록에 추가" : "변경 목록에 추가",
      content: (
        <>
          <div className="highlight">
            <b>
              {books[entry.book_id - 1].name} {entry.chapter}장
            </b>{" "}
            · {current.date}
            <small>
              {d.sheets.find((s) => s.id === entry.sheet_id)?.name} · {entry.by}{" "}
              기록
            </small>
          </div>
          {cancel ? (
            <p>
              한 번에 저장하면 이 기록이 취소됩니다.{" "}
              {(!own || current.reflection) &&
                "이 기록에 남긴 묵상이 있다면 함께 삭제됩니다."}
            </p>
          ) : (
            <>
              <DateField year={d.year} initial={current.date} />
              {own && <ReflectionField initial={current.reflection ?? ""} />}
              <p className="muted">
                변경 목록을 확인한 뒤 한 번에 저장해 주세요.
              </p>
            </>
          )}
        </>
      ),
      onSubmit: async (f) =>
        editEntry(entry, {
          voided: cancel,
          date: cancel ? current.date : f.date,
          reflection: cancel
            ? current.reflection
            : own
              ? f.reflection.trim() || null
              : null,
        }),
    });
  };
  const page = view.page || 0;
  const target = (n: number) => go("/reading", { ...view, page: n });
  return (
    <section className="card pad mt-5">
      <div className="between">
        <h2>
          <History size={20} />
          {view.chapter && view.book
            ? books[view.book - 1].name + " " + view.chapter + "장 기록"
            : "읽기 기록"}
        </h2>
        {!!view.chapter && (
          <button
            className="link"
            onClick={() =>
              go("/reading", { ...view, chapter: undefined, page: 0 })
            }
          >
            전체 기록
          </button>
        )}
      </div>
      {d.entries.slice(0, 50).map((entry) => {
        const sheet = d.sheets.find((s) => s.id === entry.sheet_id);
        const pending = drafts[entry.sheet_id]?.entries[entry.id];
        const can = canWrite(d) && sheet && !sheet.archived;
        const current = pending ?? entry;
        return (
          <article key={entry.id} className="listrow flex-wrap">
            <div className="grow">
              <b className={pending?.voided ? "line-through" : ""}>
                {books[entry.book_id - 1].name} {entry.chapter}장
              </b>
              {pending && (
                <span className="pendingCount ml-2">
                  {pending.voided ? "취소 예정" : "수정 예정"}
                </span>
              )}
              <small>
                {current.date} · {sheet?.name ?? entry.sheet_name} · {entry.by}
              </small>
            </div>
            {can && !pending?.voided && (
              <>
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => edit(entry)}
                >
                  {own ? "기록 수정" : "날짜 수정"}
                </button>
                <button
                  className="link red"
                  disabled={busy}
                  onClick={() => edit(entry, true)}
                >
                  취소
                </button>
              </>
            )}
            {pending && (
              <button
                className="link"
                disabled={busy}
                onClick={() =>
                  editEntry(
                    entry,
                    pending.voided ? { ...pending, voided: false } : undefined,
                  )
                }
              >
                되돌리기
              </button>
            )}
            {!pending?.voided && <Reflection text={current.reflection} />}
          </article>
        );
      })}
      {!d.entries.length && <Empty>표시할 기록이 없습니다.</Empty>}
      {(page > 0 || d.entries.length > 50) && (
        <div className="between mt-3">
          <button
            className="soft"
            disabled={!page}
            onClick={() => target(page - 1)}
          >
            이전
          </button>
          {page + 1}
          <button
            className="soft"
            disabled={d.entries.length <= 50}
            onClick={() => target(page + 1)}
          >
            다음
          </button>
        </div>
      )}
    </section>
  );
}
function chapterRanges(chapters: number[]) {
  const ranges: string[] = [];
  for (let i = 0; i < chapters.length; i++) {
    const start = chapters[i];
    while (chapters[i + 1] === chapters[i] + 1) i++;
    ranges.push(
      start === chapters[i] ? String(start) : start + "–" + chapters[i],
    );
  }
  return ranges.join(", ") + "장";
}
function DailyPlan({ editor }: { editor: ReadingEditor }) {
  const { busy, view } = useApp();
  const { d, active, editBook, chooseDate } = editor;
  const days = d.plan?.days ?? {};
  const dates = Object.keys(days).sort();
  const now = today();
  const date =
    active.planDate ??
    (view.day && days[view.day] ? view.day : nearestDay(days, now));
  if (!date || !days[date]) return null;
  const index = dates.indexOf(date);
  const chapters = chaptersOf(days[date]);
  const completed = new Set(d.completed);
  const missing = chapters.filter((c) => !completed.has(c.key));
  const picked = ({ book, chapter }: { book: number; chapter: number }) =>
    !!active.books[book]?.chapters.includes(chapter);
  const all = missing.every(picked);
  const writable =
    canWrite(d) && !d.sheet?.archived && active.date.startsWith(d.year + "-");
  function toggle(items: typeof chapters) {
    const remove = items.every(picked);
    for (const book of new Set(items.map((c) => c.book))) {
      const numbers = items
        .filter((c) => c.book === book)
        .map((c) => c.chapter);
      editBook(book, (b) => ({
        ...b,
        chapters: remove
          ? b.chapters.filter((ch) => !numbers.includes(ch))
          : [...new Set([...b.chapters, ...numbers])].sort((a, b) => a - b),
      }));
    }
  }
  const select = (day: string) => chooseDate(day > now ? now : day, day);
  return (
    <section className="card pad mt-5 daily">
      <div className="between gap-3 flex-wrap">
        <h2>
          <CalendarDays size={19} />
          날짜별 계획
        </h2>
        <div className="flex gap-1 items-center">
          <button
            className="icon"
            aria-label="이전 계획"
            disabled={!index || busy}
            onClick={() => select(dates[index - 1])}
          >
            <ChevronLeft />
          </button>
          <Select
            aria-label="계획일"
            disabled={busy}
            value={date}
            onChange={(e) => select(e.target.value)}
          >
            {dates.map((t) => (
              <option key={t} value={t}>
                {shortDate(t)}
                {t === now ? " · 오늘" : ""}
              </option>
            ))}
          </Select>
          <button
            className="icon"
            aria-label="다음 계획"
            disabled={index === dates.length - 1 || busy}
            onClick={() => select(dates[index + 1])}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="between flex-wrap gap-3 mt-4">
        <div>
          <b>{passageText(days[date])}</b>
          <small>
            {chapters.length - missing.length}장 완료 · {missing.length}장 남음
            · 전체 읽기표 기준
          </small>
        </div>
        {writable && missing.length > 0 && (
          <button
            className="soft"
            disabled={busy}
            onClick={() => toggle(missing)}
          >
            {all
              ? "분량 선택 해제"
              : date === now
                ? "오늘 분량 선택"
                : "이날 분량 선택"}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2 mt-4">
        {chapters.map((c) => (
          <button
            key={c.key}
            className="chip"
            disabled={!writable || busy || completed.has(c.key)}
            aria-pressed={picked(c)}
            onClick={() => toggle([c])}
          >
            {(completed.has(c.key) || picked(c)) && <Check size={15} />}
            {books[c.book - 1].name} {c.chapter}장
            {completed.has(c.key) ? " 완료" : ""}
          </button>
        ))}
      </div>
      {writable ? (
        <>
          <div className="between gap-2 flex-wrap mt-4">
            <label className="inlineDate dailyDate">
              실제 읽은 날짜
              <input
                type="date"
                disabled={busy}
                value={active.date}
                min={d.year + "-01-01"}
                max={[now, d.year + "-12-31"].sort()[0]}
                onChange={(e) => {
                  if (e.target.value && e.target.validity.valid)
                    chooseDate(e.target.value);
                }}
              />
            </label>
            <small>다른 계획일을 열어 여러 날짜를 함께 저장할 수 있어요.</small>
          </div>
          {d.owner.id === d.me.id &&
            Array.from(new Set(chapters.filter(picked).map((c) => c.book))).map(
              (book) => (
                <div key={book} className="mt-4">
                  <small className="mb-2">
                    {shortDate(active.date)} · {books[book - 1].name}
                  </small>
                  <ReflectionField
                    initial={active.books[book].reflection}
                    onDraft={(reflection) =>
                      editBook(book, (prev) => ({ ...prev, reflection }))
                    }
                  />
                </div>
              ),
            )}
        </>
      ) : (
        <small className="mt-4">
          {d.year > Number(now.slice(0, 4))
            ? "다음 연도 계획은 미리 볼 수 있습니다. 기록은 해당 연도부터 가능합니다."
            : "읽기 전용입니다."}
        </small>
      )}
    </section>
  );
}
function ChapterGrid({
  sheet,
  editor,
}: {
  sheet: Sheet;
  editor: ReadingEditor;
}) {
  const { open, view, go, busy } = useApp();
  const {
    d,
    active: { books: drafts, date },
    editBook: update,
    jump,
    setJump,
  } = editor;
  const initial =
    books.find((b) => b.id === view.book)?.id || d.entries[0]?.book_id || 1;
  const [expanded, set] = useState(initial),
    [nt, testament] = useState(initial > 39);
  const own = d.me.id === d.owner.id;
  function day(value: string) {
    editor.chooseDate(value);
  }
  useEffect(() => {
    if (jump?.sheet !== sheet.id) return;
    setJump(null);
    jumpTo(jump.book);
  }, [jump, sheet.id, setJump]);
  function toggle(book: number, n: number) {
    update(book, (b) => ({
      ...b,
      chapters: b.chapters.includes(n)
        ? b.chapters.filter((c) => c !== n)
        : [...b.chapters, n].sort((a, b) => a - b),
    }));
  }
  function jumpTo(book: number) {
    testament(book > 39);
    set(book);
    editor.setReview(false);
    requestAnimationFrame(() =>
      document
        .getElementById("book-" + book)
        ?.scrollIntoView({ block: "start" }),
    );
  }
  const locked =
    sheet.archived || !canWrite(d) || date.slice(0, 4) !== String(d.year);
  const times = (id: number, n: number) => d.counts[id + "-" + n] ?? 0;
  function range(book: number) {
    const b = books[book - 1];
    open({
      title: b.name + " 범위 선택",
      label: "선택에 추가",
      content: (
        <>
          <div className="grid grid-cols-2 gap-3">
            {["시작 장", "마지막 장"].map((s, i) => (
              <label key={s}>
                {s}
                <input
                  type="number"
                  name={i ? "to" : "from"}
                  min={1}
                  max={b.size}
                  required
                  defaultValue={1}
                />
              </label>
            ))}
          </div>
          <p className="muted">
            이미 선택한 장은 중복되지 않아요.{" "}
            {own && "묵상은 이 책에서 선택한 모든 장에 적용됩니다."}
          </p>
          {own && <ReflectionField initial={drafts[book]?.reflection} />}
        </>
      ),
      onSubmit: async (f) => {
        const from = Math.min(+f.from, +f.to),
          to = Math.max(+f.from, +f.to);
        const range = Array.from({ length: to - from + 1 }, (_, i) => i + from);
        update(book, (b) => ({
          chapters: [...new Set([...b.chapters, ...range])].sort(
            (a, b) => a - b,
          ),
          reflection: own ? f.reflection : "",
        }));
      },
    });
  }
  const history = (book: number, n: number) => {
    go("/reading", { sheet: sheet.id, member: d.owner.id, book, chapter: n });
  };
  return (
    <section className="card pad mt-5">
      <div className="between flex-wrap gap-3">
        <h2>
          <BookOpen size={20} />
          장별 읽기표
        </h2>
        {!locked && (
          <label className="inlineDate">
            <CalendarDays size={17} />
            읽은 날짜
            <input
              type="date"
              value={date}
              disabled={busy}
              min={d.year + "-01-01"}
              max={[today(), d.year + "-12-31"].sort()[0]}
              onChange={(e) => {
                if (e.target.value && e.target.validity.valid)
                  day(e.target.value);
              }}
            />
          </label>
        )}
      </div>
      <div className="tabs my-5">
        {["구약", "신약"].map((s, i) => (
          <button
            key={s}
            aria-pressed={!!i === nt}
            onClick={() => {
              testament(!!i);
              set(i ? 40 : 1);
            }}
          >
            {s} · {i ? sheet.count - sheet.ot : sheet.ot} / {i ? 260 : 929}장
          </button>
        ))}
      </div>
      <div className="between flex-wrap mb-4">
        <Select
          aria-label="성경 바로 선택"
          value={expanded || ""}
          onChange={(e) => jumpTo(Number(e.target.value))}
        >
          <option disabled value="">
            책 선택
          </option>
          {books.map((b) => (
            <option value={b.id} key={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
        <button
          className="soft"
          disabled={!expanded}
          onClick={() =>
            document
              .getElementById("book-" + expanded)
              ?.scrollIntoView({ block: "start" })
          }
        >
          선택한 책 보기
        </button>
      </div>
      <p className="muted mb-4">
        {locked ? (
          "읽기 전용입니다."
        ) : (
          <>
            장 번호를 선택한 뒤 <b>한 번에 저장</b>을 눌러 주세요.{" "}
            {own && "묵상은 같은 책에서 선택한 장에 함께 저장됩니다. "}−
            버튼으로 이전 기록을 확인할 수 있어요.
          </>
        )}
      </p>
      {books
        .filter((b) => b.id > 39 === nt)
        .map((b) => {
          const chapters = Array.from({ length: b.size }, (_, i) => i + 1);
          const saved = chapters.filter((n) => times(b.id, n)).length;
          const draft = drafts[b.id] ?? emptyBook;
          const rangeButton = (
            <button
              className="link"
              disabled={busy}
              onClick={() => range(b.id)}
            >
              <ListChecks />
              범위 선택
            </button>
          );
          return (
            <div className="book" id={"book-" + b.id} key={b.id}>
              <button
                className="between w-full"
                aria-expanded={b.id === expanded}
                onClick={() => set(expanded === b.id ? 0 : b.id)}
              >
                <b className="grow text-left">{b.name}</b>
                {draft.chapters.length > 0 && (
                  <span className="pendingCount">
                    {draft.chapters.length}장 선택
                  </span>
                )}
                <small>
                  {saved} / {b.size}장
                </small>
                <Bar value={percent(saved, b.size)} />
                <ChevronDown size={18} />
              </button>
              {expanded === b.id && (
                <div className="chapterPanel">
                  {!locked && (
                    <div className="mb-4">
                      {own ? (
                        <ReflectionField
                          initial={draft.reflection}
                          onDraft={(reflection) =>
                            update(b.id, (prev) => ({ ...prev, reflection }))
                          }
                          action={rangeButton}
                        />
                      ) : (
                        <div className="flex justify-end">{rangeButton}</div>
                      )}
                    </div>
                  )}
                  <div className="chapters">
                    {chapters.map((n) => {
                      const t = times(b.id, n);
                      const selected = draft.chapters.includes(n);
                      return (
                        <div className="chapter" key={n}>
                          <button
                            disabled={busy || locked}
                            className={t ? "read" : ""}
                            aria-pressed={selected}
                            aria-label={b.name + " " + n + "장 " + t + "회"}
                            onClick={() => toggle(b.id, n)}
                          >
                            {n}
                            {selected && (
                              <Check
                                className="chapterCheck"
                                size={16}
                                aria-hidden
                              />
                            )}
                            {t > 0 && <sup>{t > 99 ? "99+" : t}</sup>}
                          </button>
                          {t > 0 && (
                            <button
                              onClick={() => history(b.id, n)}
                              aria-label={
                                b.name +
                                " " +
                                n +
                                (locked
                                  ? "장 기록 확인"
                                  : "장 기록 확인 및 취소")
                              }
                            >
                              {locked ? (
                                <History size={15} />
                              ) : (
                                <Minus size={16} />
                              )}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
    </section>
  );
}
export function Reading() {
  const { go, open, view, busy } = useApp();
  const editor = useReadingDraft();
  const { d, drafts } = editor;
  const add = useNewSheet(editor);
  const prompted = useRef(false);
  useEffect(() => {
    if (canWrite(d) && view.draft === "new" && !prompted.current) {
      prompted.current = true;
      add();
    }
  }, [view.draft, add]);
  const can = canWrite(d);
  const edit = (s: Sheet) =>
    open({
      title: "읽기표 설정",
      content: (
        <>
          <label>
            읽기표 이름
            <input required maxLength={60} name="name" defaultValue={s.name} />
          </label>
          <Toggle name="archived" checked={s.archived}>
            보관하기
          </Toggle>
          <p className="muted">
            보관한 읽기표는 연간 집계에 포함되며 복원할 때까지 읽기 전용입니다.
          </p>
        </>
      ),
      label: "변경 목록에 추가",
      onSubmit: async (f) => {
        if (!f.name.trim())
          throw new Problem(400, "읽기표 이름을 입력해 주세요.");
        editor.configure(s, f.name.trim(), !!f.archived);
      },
    });
  const showList = () =>
    go("/reading", { member: d.owner.id, month: view.month });
  const sheet = d.sheet;
  return (
    <>
      {sheet && (
        <button className="link" onClick={showList}>
          <ChevronLeft />
          읽기표 목록
        </button>
      )}
      <Title
        title={
          sheet?.name ||
          (d.owner.id === d.me.id ? "내 읽기표" : d.owner.name + "님의 읽기표")
        }
      >
        {can &&
          (sheet ? (
            <button
              className="soft"
              disabled={busy}
              onClick={() => edit(sheet)}
            >
              <Settings2 />
              설정
            </button>
          ) : (
            <button className="btn" disabled={busy} onClick={add}>
              <Plus />
              읽기표 추가
            </button>
          ))}
      </Title>
      {sheet && drafts[sheet.id]?.settings && (
        <p className="highlight mb-4">
          {drafts[sheet.id].settings?.before === null
            ? "새 읽기표"
            : "설정 변경 예정"}{" "}
          · 한 번에 저장할 때 반영됩니다.
        </p>
      )}
      {d.owner.id !== d.me.id && (
        <p className="highlight mb-4">
          {d.owner.name}님의 읽기표 · {d.month}월 {d.monthly}장 ·{" "}
          {d.me.admin ? "변경 사유가 함께 기록됩니다." : "읽기 전용입니다."}
        </p>
      )}
      {d.owner.id !== d.me.id && d.me.admin && !sheet && (
        <details className="mb-5">
          <summary className="link">{d.owner.name}님의 변경 이력 보기</summary>
          <Logs />
        </details>
      )}
      {sheet && view.chapter ? (
        <>
          <button
            className="soft"
            onClick={() =>
              go("/reading", { ...view, chapter: undefined, page: 0 })
            }
          >
            장별 읽기표 보기
          </button>
          <Entries editor={editor} />
        </>
      ) : (
        <>
          <section className="card pad summary">
            <div>
              <h2>
                {sheet
                  ? d.year +
                    "년 · " +
                    (sheet.archived ? "보관됨" : "선택한 읽기표")
                  : "연간 통합 진행률"}
              </h2>
              <p className="muted mt-2">
                총 {(sheet || d.ownerStats).total}장 ·{" "}
                {(sheet || d.ownerStats).rounds}독
                {!d.ownerIncluded ? " · 순위 집계 제외" : ""}
              </p>
            </div>
            <Progress row={sheet || d.ownerStats} />
          </section>
          {sheet ? (
            <>
              <DailyPlan editor={editor} />
              <ChapterGrid key={sheet.id} sheet={sheet} editor={editor} />
            </>
          ) : (
            <div className="cols">
              {d.sheets.map((s) => (
                <article className="card pad" key={s.id}>
                  <div className="between">
                    <h2>
                      {s.archived ? (
                        <Archive size={19} />
                      ) : (
                        <BookOpen size={19} />
                      )}
                      {s.name}
                      {drafts[s.id]?.settings && (
                        <span className="pendingCount">
                          {drafts[s.id].settings?.before === null
                            ? "새 읽기표"
                            : "설정 변경"}
                        </span>
                      )}
                    </h2>
                    {can && (
                      <button
                        className="icon"
                        aria-label={s.name + " 설정"}
                        disabled={busy}
                        onClick={() => edit(s)}
                      >
                        <Settings2 />
                      </button>
                    )}
                  </div>
                  <button
                    className="w-full text-left"
                    onClick={() => editor.openSheet(s.id)}
                  >
                    <div className="between my-4">
                      <span>
                        {s.archived ? "보관 · " : ""}
                        {s.count} / 1,189장
                      </span>
                      <b>{percent(s.count)}%</b>
                    </div>
                    <Bar value={percent(s.count)} />
                    <div className="link mt-5">
                      <PenLine />
                      읽기표 열기
                      <ChevronRight />
                    </div>
                  </button>
                </article>
              ))}
              {!d.sheets.length && <Empty>이 연도에 읽기표가 없습니다.</Empty>}
            </div>
          )}
          <Entries editor={editor} />
        </>
      )}
      {editor.dirty && <ReadingBar editor={editor} />}
    </>
  );
}
function ReadingBar({ editor }: { editor: ReadingEditor }) {
  const { busy, run, open } = useApp();
  const {
    d,
    drafts,
    review,
    setReview,
    count,
    other,
    orphan,
    command,
    commit,
    discard,
    openSheet,
  } = editor;
  const disabled = busy || !command.sheets.length || (closed(d) && !d.me.admin);
  const details = Object.entries(drafts).flatMap(([id, part]) => {
    const name = d.sheets.find((s) => s.id === id)?.name;
    const items: {
      title: string;
      label: string;
      book?: number;
      chapter?: number;
      note?: boolean;
      date?: string;
    }[] = [];
    for (const [date, booksOnDate] of Object.entries(part.byDate))
      for (const [key, b] of Object.entries(booksOnDate)) {
        if (!b.chapters.length && !b.reflection.trim()) continue;
        const book = Number(key);
        items.push({
          title: date.slice(5).replace("-", ".") + " " + books[book - 1].name,
          date,
          label: b.chapters.length
            ? chapterRanges(b.chapters)
            : "장을 선택하면 묵상이 저장됩니다",
          book,
          note: !!b.reflection.trim(),
        });
      }
    for (const e of Object.values(part.entries)) {
      const { book_id: book, chapter } = e.original;
      items.push({
        title: e.voided ? "취소" : "수정",
        label: books[book - 1].name + " " + chapter + "장 · " + e.date,
        book,
        chapter,
        note: !e.voided && !!e.reflection,
      });
    }
    if (part.settings) {
      const s = part.settings;
      const action =
        s.before === null
          ? "생성"
          : s.archived !== s.before.archived
            ? s.archived
              ? "보관"
              : "복원"
            : "이름 변경";
      items.push({ title: action, label: s.name });
    }
    if (!items.length) return [];
    return (
      <div key={id}>
        <small>{name}</small>
        {items.map((i, n) => (
          <button
            key={n}
            onClick={() => openSheet(id, i.book, i.chapter, i.date)}
          >
            <b>{i.title}</b>
            <span>{i.label}</span>
            {i.note && <PenLine size={15} aria-label="묵상 작성함" />}
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
    );
  });
  const primary = count
    ? count + "장 선택"
    : other
      ? other + "건 변경"
      : "장 선택 필요";
  const dates = new Set(
    command.sheets.flatMap((s) => s.additions.map((a) => a.date)),
  );
  const secondary =
    count && other
      ? "외 " + other + "건 변경"
      : orphan
        ? "묵상 " + orphan + "건 대기"
        : command.sheets.length > 1
          ? "읽기표 " + command.sheets.length + "개"
          : dates.size > 1
            ? dates.size + "일 분량"
            : count
              ? command.sheets[0].additions[0].date.slice(5).replace("-", ".")
              : "변경 목록";
  function submit() {
    if (disabled) return;
    if (needReason(d))
      open({
        title: "읽기표 일괄 저장",
        reason: true,
        content: (
          <>
            <p>
              {d.owner.name} · {d.year}년 · 읽기표 {command.sheets.length}개
            </p>
            <p className="muted">
              읽기 추가 {count}장 · 기록 및 설정 변경 {other}건
            </p>
            <p className="muted">
              이번에 저장하는 모든 변경에 같은 사유가 기록됩니다.
            </p>
          </>
        ),
        label: "저장",
        onSubmit: async (f) => commit(f.reason),
      });
    else void run(() => commit());
  }
  return (
    <div className="selectionBar">
      {review && (
        <div className="selectionList" role="group" aria-label="저장 전 확인">
          {details}
        </div>
      )}
      <div className="selectionActions">
        <button
          className="reviewSelection"
          title="저장 전 변경 목록 확인"
          aria-expanded={review}
          onClick={() => setReview(!review)}
        >
          <span aria-live="polite">
            <b>{primary}</b>
            <small>{secondary}</small>
          </span>
          <ChevronUp size={17} />
        </button>
        <button className="link" disabled={busy} onClick={discard}>
          초기화
        </button>
        <button className="btn" disabled={disabled} onClick={submit}>
          <Check aria-hidden /> 한 번에 저장
        </button>
      </div>
    </div>
  );
}
