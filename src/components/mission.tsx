import { balance, recoveryNotice, deductionWarning } from "@/domain/avatar";
import { useRef, useState, useEffect } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Minus,
  RefreshCw,
  Send,
  Users,
} from "lucide-react";
import {
  books,
  COMMENT_PAGE_SIZE,
  REFLECTION_LIMIT,
  today,
} from "@/domain/common";
import { chaptersOf, monthOf, passageText, shortDate } from "@/domain/plan";
import { Avatar, Empty, Select, useApp } from "./ui";
import { useReadingDraft, type ReadingEditor } from "./reading-draft";
import { ReadingBar } from "./reading";

function CheckReading({
  editor,
  date,
  closed,
}: {
  editor: ReadingEditor;
  date: string;
  closed: boolean;
}) {
  const { busy } = useApp();
  const { d, active, editBook, chooseDate } = editor;
  const now = today();
  const chapters = chaptersOf(d.plan!.days[date]);
  const completed = new Set(d.completed);
  const missing = chapters.filter((c) => !completed.has(c.key));
  const picked = ({ book, chapter }: { book: number; chapter: number }) =>
    !!active.books[book]?.counts[chapter];
  const all = missing.every(picked);
  const writable =
    !!d.sheet &&
    (d.me.admin || !closed) &&
    !d.sheet.archived &&
    active.date.startsWith(d.year + "-");
  function toggle(items: typeof chapters) {
    const remove = items.every(picked);
    for (const book of new Set(items.map((c) => c.book))) {
      const numbers = items
        .filter((c) => c.book === book)
        .map((c) => c.chapter);
      editBook(book, (b) => {
        const counts = { ...b.counts };
        for (const n of numbers) {
          if (!remove) counts[n] ??= 1;
          else if (counts[n] > 1) counts[n]--;
          else delete counts[n];
        }
        return { ...b, counts };
      });
    }
  }

  return (
    <details className="daily missionCheck">
      <summary className="between gap-2">
        <b>{writable ? "읽기표에 기록" : "읽기 현황"}</b>
        <small>
          {chapters.length - missing.length}장 완료 · {missing.length}장 남음
        </small>
        <ChevronDown size={18} />
      </summary>
      <div className="missionControls">
        <div className="between flex-wrap gap-3 mt-4">
          <div>
            <b>{d.sheet?.name ?? "내 읽기표"}</b>
            <small>완료 여부는 내 모든 읽기표를 합산합니다.</small>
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
          {chapters.map((c) => {
            const added = active.books[c.book]?.counts[c.chapter] ?? 0;
            const name = books[c.book - 1].name + " " + c.chapter + "장";
            return (
              <div className="flex items-center gap-1" key={c.key}>
                <button
                  className="chip"
                  disabled={!writable || busy}
                  data-pending={!!added}
                  onClick={() => editor.adjust(c.book, c.chapter, 1)}
                >
                  {(completed.has(c.key) || added > 0) && <Check size={15} />}
                  {name}
                  {added > 0
                    ? " +" + added + "회"
                    : completed.has(c.key)
                      ? " 완료"
                      : ""}
                </button>
                {writable && added > 0 && (
                  <button
                    className="icon"
                    aria-label={name + " 계획에서 1회 차감"}
                    disabled={busy}
                    onClick={() => editor.adjust(c.book, c.chapter, -1)}
                  >
                    <Minus size={16} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {writable ? (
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
            <small>읽은 장을 누른 뒤 ‘한 번에 저장’을 눌러 주세요.</small>
          </div>
        ) : (
          <small className="mt-3">
            해당 연도에 기록할 수 있는 읽기표가 없습니다.
          </small>
        )}
      </div>
    </details>
  );
}

// Base the countdown on the server timestamp rather than the phone's time zone.
function useMissionDay(updated: string) {
  const [day, setDay] = useState(() => today(new Date(updated)));
  useEffect(() => {
    const offset = Date.parse(updated) - Date.now();
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      const now = Date.now() + offset;
      const current = today(new Date(now));
      setDay(current);
      const midnight = Date.parse(current + "T00:00:00+09:00") + 86400000;
      clearTimeout(timer);
      timer = setTimeout(update, midnight - now + 1);
    }
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [updated]);
  return day;
}

type Draft = { body: string; version: string; requestId: string };
export function Mission() {
  const { data: d, view, go, run, save, notify, busy, open, reload } = useApp();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const editor = useReadingDraft(
    Object.values(drafts).some((v) => v.body.trim()),
  );
  const date = view.day!;
  const now = useMissionDay(d.updated);
  const expired = date < now;
  const days = d.plan?.days ?? {};
  const dates = Array.from(
    new Set([...Object.keys(days), ...Object.keys(d.commentCounts), date]),
  ).sort();
  const index = dates.indexOf(date);
  const visit = (day: string, page = 0) =>
    go("/mission", { day, page, month: monthOf(day) });
  const closed = !!d.years.find((y) => y.year === d.year)?.closed;
  const passage = days[date] ? passageText(days[date]) : null;
  const count = d.commentCounts[date] ?? 0;
  const draft = drafts[date];
  const body = draft?.body ?? "";
  const page = view.page ?? 0;
  const top = useRef<HTMLElement>(null);
  const firstPage = { ...view, page: 0 };
  const changed = !!draft?.body.trim() && draft.version !== d.plan?.version;
  function write(body: string) {
    const item = {
      body,
      version: d.plan!.version,
      requestId: crypto.randomUUID(),
    };
    setDrafts((prev) => ({ ...prev, [date]: item }));
  }
  async function post() {
    if (!draft || !body.trim() || changed || closed || expired) return;
    await save(
      {
        type: "addComment",
        day: date,
        version: draft.version,
        body: body.trim(),
      },
      undefined,
      draft.requestId,
      firstPage,
    );
    setDrafts((prev) => {
      const copy = { ...prev };
      delete copy[date];
      return copy;
    });
    notify("묵상 댓글을 등록했습니다. +1P");
    top.current?.scrollIntoView({ block: "start" });
  }
  function remove(id: string) {
    const requestId = crypto.randomUUID();
    open({
      title: "댓글 삭제",
      label: "삭제",
      danger: true,
      content: (
        <>
          <p>내가 작성한 묵상 댓글을 삭제할까요? 적립된 1P도 차감됩니다.</p>
          {balance(d.wallet) < 1 && (
            <p className="error">{deductionWarning(d.wallet, 1)}</p>
          )}
        </>
      ),
      onSubmit: async () => {
        const result = await save(
          { type: "removeComment", id },
          undefined,
          requestId,
          page > 0 && d.comments.length === 1
            ? { ...view, page: page - 1 }
            : view,
        );
        notify(recoveryNotice(result.recovered) || "댓글을 삭제했습니다. -1P");
      },
    });
  }
  return (
    <div className="missionFeed">
      <div className="between mb-4 flex-wrap gap-3">
        <button
          className="link"
          onClick={() =>
            go("/plans", {
              month: monthOf(date),
              department: d.me.admin
                ? (d.me.department_id ?? undefined)
                : undefined,
            })
          }
        >
          <ChevronLeft size={17} />
          읽기 계획
        </button>
        <div className="flex items-center gap-1">
          <button
            className="icon"
            aria-label="이전 미션"
            disabled={busy || index === 0}
            onClick={() => visit(dates[index - 1])}
          >
            <ChevronLeft />
          </button>
          <Select
            aria-label="미션 날짜"
            value={date}
            disabled={busy}
            onChange={(e) => visit(e.target.value)}
          >
            {dates.map((t) => (
              <option value={t} key={t}>
                {shortDate(t)} ({"일월화수목금토"[new Date(t).getUTCDay()]})
                {now === t ? " · 오늘" : ""}
              </option>
            ))}
          </Select>
          <button
            className="icon"
            aria-label="다음 미션"
            disabled={busy || index === dates.length - 1}
            onClick={() => visit(dates[index + 1])}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      <article className="card missionPost">
        <div className="missionCover">
          <div className="flex gap-3 items-center">
            <span className="missionBook">
              <BookOpen size={21} />
            </span>
            <div>
              <b>{date === now ? "오늘의 말씀 미션" : "말씀 미션"}</b>
              <small>
                {d.year}년 {shortDate(date)} · {d.plan?.title ?? "청년회"}
              </small>
            </div>
          </div>
          <h1>
            {passage
              ? passage.split(", ").map((part, i, all) => (
                  <span key={i}>
                    {part}
                    {i < all.length - 1 ? ", " : ""}
                  </span>
                ))
              : "이전 미션의 묵상"}
          </h1>
          <p>
            {!passage
              ? "현재 계획에 본문이 없는 날입니다. 남겨 둔 댓글은 계속 볼 수 있어요."
              : expired || closed
                ? "이날의 말씀과 함께 나눈 묵상을 다시 살펴보세요."
                : "말씀을 읽고 마음에 남은 구절이나 생각을 댓글로 나눠 보세요."}
          </p>
        </div>
        {passage && (
          <CheckReading date={date} editor={editor} closed={closed} />
        )}
      </article>
      <section className="card pad mt-4 missionThread" ref={top}>
        <div className="between">
          <h2>
            <MessageCircle size={20} />
            묵상 댓글 <span>{count}</span>
          </h2>
          <button
            className="icon"
            aria-label="댓글 새로고침"
            disabled={busy}
            onClick={() => void run(reload)}
          >
            <RefreshCw size={16} />
          </button>
        </div>
        <small className="shareHint">
          <Users size={15} />
          청년회 회원 모두에게 이름과 댓글이 공개됩니다.
        </small>
        {passage && !closed && !expired ? (
          <form
            className="commentForm"
            onSubmit={(e) => {
              e.preventDefault();
              void run(post);
            }}
          >
            <div className="flex items-center gap-2.5 mb-3">
              <Avatar
                who={{ name: d.me.name, avatar: d.me.avatar }}
                size={38}
              />
              <div className="min-w-0">
                <b>{d.me.name}</b>
                <small>
                  {shortDate(date)} 밤 12시 마감 (한국 시간) · 댓글당 1P
                </small>
              </div>
            </div>
            <textarea
              aria-label="묵상 댓글"
              placeholder="오늘 말씀을 읽고 느낀 점을 남겨 주세요."
              rows={3}
              required
              maxLength={REFLECTION_LIMIT}
              value={body}
              disabled={busy}
              onChange={(e) => write(e.target.value)}
            />
            {changed && (
              <p className="muted">
                계획이 바뀌었습니다. 새 본문을 확인한 뒤 댓글을 다시 작성해
                주세요.
              </p>
            )}
            <div className="between">
              <small>{body.length.toLocaleString("ko-KR")} / 2,000</small>
              <button
                className="btn"
                type="submit"
                disabled={busy || !body.trim() || changed}
              >
                <Send size={16} />
                댓글 등록
              </button>
            </div>
          </form>
        ) : (
          (closed || expired) && (
            <div className="mt-4">
              <p className="muted">
                {expired
                  ? "미션 날짜가 지나 댓글 등록이 마감되었습니다. (한국 시간 기준)"
                  : "마감된 연도에는 댓글을 등록할 수 없습니다."}
              </p>
              {body.trim() && (
                <label className="mt-3">
                  작성 중이던 내용은 복사할 수 있어요.
                  <textarea readOnly rows={3} value={body} />
                  <button
                    type="button"
                    className="link"
                    onClick={() => write("")}
                  >
                    임시 글 지우기
                  </button>
                </label>
              )}
            </div>
          )
        )}
        {!count && <Empty>아직 묵상 댓글이 없습니다.</Empty>}
        {d.comments.map((c) => (
          <article className="missionComment" key={c.id}>
            <Avatar who={c} size={48} />
            <div className="grow min-w-0">
              <div className="between">
                <div className="flex flex-wrap gap-x-2 items-baseline">
                  <b>{c.name}</b>
                  <small>{c.time}</small>
                </div>
                {c.mine && (
                  <button
                    className="link shrink-0"
                    disabled={busy}
                    onClick={() => remove(c.id)}
                  >
                    삭제
                  </button>
                )}
              </div>
              {c.passage !== passage && <small>{c.passage}</small>}
              <p>{c.body}</p>
            </div>
          </article>
        ))}
        {(page > 0 || count > COMMENT_PAGE_SIZE) && (
          <div className="between mt-4">
            <button
              className="soft"
              disabled={!page || busy}
              onClick={() => visit(date, page - 1)}
            >
              이전 댓글
            </button>
            <small>
              {page + 1} / {Math.max(1, Math.ceil(count / COMMENT_PAGE_SIZE))}
            </small>
            <button
              className="soft"
              disabled={busy || (page + 1) * COMMENT_PAGE_SIZE >= count}
              onClick={() => visit(date, page + 1)}
            >
              다음 댓글
            </button>
          </div>
        )}
      </section>
      {editor.dirty && <ReadingBar editor={editor} />}
    </div>
  );
}
