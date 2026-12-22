import { useEffect, useId, useRef, useState, type ReactNode } from "react";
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
import { useApp, Title, Bar, Empty, Select, Toggle, Reflection } from "./ui";
import { Progress } from "./overview";
const closed = (d: Dashboard) =>
  !!d.years.find((y) => y.year === d.year)?.closed;
const needReason = (d: Dashboard) => closed(d) || d.me.id !== d.owner.id;
export function useNewSheet() {
  const { data: d, open, save, go } = useApp();
  return () =>
    open({
      title: "읽기표 추가",
      content: (
        <>
          <p className="muted">
            {d.owner.name} · {d.year}년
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
      reason: needReason(d),
      label: "만들기",
      onSubmit: async (f) => {
        const res = await save(
          { type: "sheet", member: d.owner.id, year: d.year, name: f.name },
          f.reason,
        );
        go("/reading", { member: d.owner.id, sheet: res.id });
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
export function Entries() {
  const { data: d, save, view, open, go } = useApp();
  const own = d.owner.id === d.me.id;
  const edit = (entry: Entry, cancel = false) =>
    open({
      title: cancel
        ? "읽기 기록 취소"
        : own
          ? "읽기 기록 수정"
          : "읽은 날짜 수정",
      danger: cancel,
      label: cancel ? "기록 취소" : "수정하기",
      reason: needReason(d),
      content: (
        <>
          <div className="highlight">
            <b>
              {books[entry.book_id - 1].name} {entry.chapter}장
            </b>{" "}
            · {entry.date}
            <small>
              {entry.sheet_name} · {entry.by} 기록
            </small>
          </div>
          {cancel ? (
            <p>
              이 기록 한 건을 취소하시겠어요?{" "}
              {(!own || entry.reflection) &&
                "이 기록에 남긴 묵상이 있다면 함께 삭제됩니다."}
            </p>
          ) : (
            <>
              <DateField year={d.year} initial={entry.date} />
              {own && <ReflectionField initial={entry.reflection ?? ""} />}
            </>
          )}
        </>
      ),
      onSubmit: (f) =>
        save(
          cancel
            ? { type: "void", entry: entry.id }
            : {
                type: "correct",
                entry: entry.id,
                date: f.date,
                reflection: f.reflection,
              },
          f.reason,
        ),
    });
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
        const can =
          (!closed(d) || d.me.admin) &&
          !d.sheets.find((s) => s.id === entry.sheet_id)?.archived;
        return (
          <article key={entry.id} className="listrow flex-wrap">
            <div className="grow">
              <b>
                {books[entry.book_id - 1].name} {entry.chapter}장
              </b>
              <small>
                {entry.date} · {entry.sheet_name} · {entry.by}
              </small>
            </div>
            {can && (
              <>
                <button className="link" onClick={() => edit(entry)}>
                  {own ? "기록 수정" : "날짜 수정"}
                </button>
                <button className="link red" onClick={() => edit(entry, true)}>
                  취소
                </button>
              </>
            )}
            <Reflection text={entry.reflection} />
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
type BookDraft = { chapters: number[]; reflection: string };
const emptyDraft: BookDraft = { chapters: [], reflection: "" };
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
function ChapterGrid({ sheet }: { sheet: Sheet }) {
  const {
    data: d,
    open,
    view,
    save,
    go,
    busy,
    run,
    hasDraft,
    notify,
  } = useApp();
  const initial =
    books.find((b) => b.id === view.book)?.id || d.entries[0]?.book_id || 1;
  const [expanded, set] = useState(initial),
    [nt, testament] = useState(initial > 39);
  const [date, day] = useState([today(), d.year + "-12-31"].sort()[0]);
  const own = d.me.id === d.owner.id;
  const [drafts, setDrafts] = useState<Record<number, BookDraft>>({});
  const [review, setReview] = useState(false);
  const retry = useRef<{ payload: string; id: string } | null>(null);
  const pending = Object.entries(drafts).filter(
    ([, b]) => b.chapters.length || b.reflection.trim(),
  );
  const selections = pending
    .filter(([, b]) => b.chapters.length)
    .map(([id, b]) => ({
      book: Number(id),
      chapters: b.chapters,
      reflection: own ? b.reflection.trim() || undefined : undefined,
    }));
  const count = selections.reduce((sum, b) => sum + b.chapters.length, 0);
  const dirty = pending.length > 0;
  useEffect(() => {
    if (!dirty) return;
    hasDraft.current = true;
    notify("");
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      hasDraft.current = false;
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty, hasDraft, notify]);
  function update(book: number, edit: (b: BookDraft) => BookDraft) {
    setDrafts((prev) => ({ ...prev, [book]: edit(prev[book] ?? emptyDraft) }));
  }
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
    setReview(false);
    requestAnimationFrame(() =>
      document
        .getElementById("book-" + book)
        ?.scrollIntoView({ block: "start" }),
    );
  }
  function discard() {
    if (
      pending.some(([, b]) => b.reflection.trim()) &&
      !window.confirm("선택한 장과 아직 저장하지 않은 묵상을 모두 지울까요?")
    )
      return;
    setDrafts({});
    setReview(false);
    retry.current = null;
  }
  const locked =
    sheet.archived ||
    (closed(d) && !d.me.admin) ||
    date.slice(0, 4) !== String(d.year);
  const times = (id: number, n: number) => d.counts[id + "-" + n] ?? 0;
  async function commit(reason?: string) {
    if (!count || locked) return;
    const command =
      selections.length === 1
        ? { type: "read", sheet: sheet.id, date, ...selections[0] }
        : { type: "readBatch", sheet: sheet.id, date, selections };
    // A lost response may follow a committed transaction. A retry must reuse its ID.
    const payload = JSON.stringify({ command, reason });
    if (retry.current?.payload !== payload)
      retry.current = { payload, id: crypto.randomUUID() };
    await save(command, reason, retry.current.id);
    retry.current = null;
    // Notes without a selected chapter are still drafts.
    setDrafts((prev) =>
      Object.fromEntries(
        Object.entries(prev).filter(([, b]) => !b.chapters.length),
      ),
    );
    const remaining = pending.length > selections.length;
    setReview(remaining);
    notify(
      remaining
        ? count + "장 저장 완료 · 남은 묵상은 장을 선택해 주세요"
        : count + "장을 저장했습니다.",
    );
  }
  const record = () => {
    if (needReason(d))
      open({
        title: "읽기 기록 저장",
        content: (
          <>
            <p>
              {d.owner.name} · {date} · 총 {count}장
            </p>
            <ul className="muted">
              {selections.map((s) => (
                <li key={s.book}>
                  {books[s.book - 1].name} {chapterRanges(s.chapters)}
                </li>
              ))}
            </ul>
          </>
        ),
        reason: true,
        onSubmit: (f) => commit(f.reason),
      });
    else void run(() => commit());
  };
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
            장 번호를 눌러 선택하거나 해제한 뒤 <b>한 번에 저장</b>을 눌러
            주세요. {own && "묵상은 같은 책에서 선택한 장에 함께 저장됩니다. "}−
            버튼으로 이전 기록을 확인할 수 있어요.
          </>
        )}
      </p>
      {books
        .filter((b) => b.id > 39 === nt)
        .map((b) => {
          const chapters = Array.from({ length: b.size }, (_, i) => i + 1);
          const saved = chapters.filter((n) => times(b.id, n)).length;
          const draft = drafts[b.id] ?? emptyDraft;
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
                                b.name + " " + n + "장 기록 확인 및 취소"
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
      {dirty && (
        <div className="selectionBar">
          {review && (
            <div
              className="selectionList"
              role="group"
              aria-label="저장 전 확인"
            >
              {pending.map(([id, b]) => (
                <button key={id} onClick={() => jumpTo(Number(id))}>
                  <b>{books[Number(id) - 1].name}</b>
                  <span>
                    {b.chapters.length
                      ? chapterRanges(b.chapters)
                      : "저장하려면 장을 선택하세요"}
                  </span>
                  {b.reflection.trim() && (
                    <PenLine size={15} aria-label="묵상 작성함" />
                  )}
                  <ChevronRight size={16} />
                </button>
              ))}
            </div>
          )}
          <div className="selectionActions">
            <button
              className="reviewSelection"
              title="선택한 장 확인"
              aria-expanded={review}
              onClick={() => setReview(!review)}
            >
              <span aria-live="polite">
                <b>{count ? count + "장 선택" : "장 선택 필요"}</b>
                <small>
                  {selections.length}권 · {date.slice(5).replace("-", ".")}
                </small>
              </span>
              <ChevronUp size={17} />
            </button>
            <button className="link" disabled={busy} onClick={discard}>
              초기화
            </button>
            <button
              className="btn"
              disabled={busy || locked || !count}
              onClick={record}
            >
              <Check aria-hidden /> 한 번에 저장
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
export function Reading() {
  const { data: d, go, open, save, view } = useApp();
  const row = d.standings.find((m) => m.id === d.owner.id);
  const add = useNewSheet();
  const can = !closed(d) || d.me.admin;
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
      reason: needReason(d),
      onSubmit: (f) =>
        save(
          {
            type: "editSheet",
            sheet: s.id,
            name: f.name,
            archived: !!f.archived,
          },
          f.reason,
        ),
    });
  const showList = () => go("/reading", { member: d.owner.id });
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
            <button className="soft" onClick={() => edit(sheet)}>
              <Settings2 />
              설정
            </button>
          ) : (
            <button className="btn" onClick={add}>
              <Plus />
              읽기표 추가
            </button>
          ))}
      </Title>
      {d.owner.id !== d.me.id && (
        <p className="highlight mb-4">
          {d.owner.name}님의 읽기표입니다. 변경 사유가 함께 기록됩니다.
        </p>
      )}
      {d.owner.id !== d.me.id && !sheet && (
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
          <Entries />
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
                {!row ? " · 순위 집계 제외" : ""}
              </p>
            </div>
            <Progress row={sheet || d.ownerStats} />
          </section>
          {sheet ? (
            <ChapterGrid sheet={sheet} />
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
                    </h2>
                    {can && (
                      <button
                        className="icon"
                        aria-label={s.name + " 설정"}
                        onClick={() => edit(s)}
                      >
                        <Settings2 />
                      </button>
                    )}
                  </div>
                  <button
                    className="w-full text-left"
                    onClick={() =>
                      go("/reading", { member: d.owner.id, sheet: s.id })
                    }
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
          <Entries />
        </>
      )}
    </>
  );
}
