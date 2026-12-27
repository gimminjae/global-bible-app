import { CommentStatsLink } from "./comment-stats";
import { useState } from "react";
import {
  CalendarDays,
  Trash2,
  Square,
  SquareCheck,
  CheckCircle2,
  MessageCircle,
  ChevronRight,
  Pencil,
  Plus,
  X,
} from "lucide-react";
import { books, today } from "@/domain/common";
import {
  chaptersOf,
  monthOf,
  nearestDay,
  passageText,
  shortDate,
  validDay,
  type Passage,
  type PlanDays,
} from "@/domain/plan";
import { useApp, Problem, Title, Empty, Select } from "./ui";

const firstRange = { book: 1, start: 1, end: 1 };
function PlanEditor({ date: initial, scope }: { date: string; scope: string }) {
  const {
    data: { year, plan },
  } = useApp();
  const [days, setDays] = useState<PlanDays>(plan?.days ?? {});
  const [date, setDate] = useState(initial);
  const ranges = days[date] ?? [];
  function update(next: Passage[]) {
    const copy = { ...days };
    if (next.length) copy[date] = next;
    else delete copy[date];
    setDays(copy);
  }
  function edit(i: number, patch: Partial<Passage>) {
    update(ranges.map((r, j) => (i === j ? { ...r, ...patch } : r)));
  }
  const bad = Object.keys(days).find((d) => !validDay(days[d]));
  return (
    <>
      <p className="muted">
        {scope}에 적용합니다. 여러 날짜를 바꾼 뒤 한 번에 저장하세요. 기존 읽기
        기록은 유지됩니다.
      </p>
      <label>
        계획 이름
        <input
          name="title"
          defaultValue={plan?.title ?? year + "년 성경읽기"}
          required
          maxLength={60}
        />
      </label>
      <label>
        계획 날짜
        <input
          type="date"
          value={date}
          required
          min={year + "-01-01"}
          max={year + "-12-31"}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>
      <input type="hidden" name="days" value={JSON.stringify(days)} />
      <div className="grid gap-3 min-w-0">
        {ranges.map((r, i) => (
          <div className="rangeFields" key={i}>
            <div className="between">
              <label className="grow">
                성경 {i + 1}
                <Select
                  value={r.book}
                  onChange={(e) =>
                    edit(i, { book: +e.target.value, start: 1, end: 1 })
                  }
                >
                  {books.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </Select>
              </label>
              <button
                type="button"
                className="icon mt-6"
                aria-label={"범위 " + (i + 1) + " 삭제"}
                disabled={!!plan?.days[date] && ranges.length === 1}
                onClick={() => update(ranges.filter((_, j) => j !== i))}
              >
                <X size={18} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 mt-3">
              {(["start", "end"] as const).map((key) => (
                <label key={key}>
                  {key === "start" ? "시작 장" : "마지막 장"}
                  <input
                    type="number"
                    min={1}
                    max={books[r.book - 1].size}
                    required
                    value={r[key] || ""}
                    onChange={(e) => edit(i, { [key]: Number(e.target.value) })}
                  />
                </label>
              ))}
            </div>
          </div>
        ))}
        {!ranges.length && <small>이 날짜에는 지정한 본문이 없습니다.</small>}
        <button
          type="button"
          className="soft"
          disabled={!date || ranges.length >= 66}
          onClick={() => update([...ranges, firstRange])}
        >
          <Plus size={16} />
          범위 추가
        </button>
        {bad && (
          <p className="error">
            {shortDate(bad)}의 장 범위와 중복을 확인해 주세요.
          </p>
        )}
        <small>
          현재 {Object.keys(days).length}일 · 기존 날짜를 삭제하려면 슈퍼
          관리자가 계획 목록에서 날짜를 선택해야 합니다.
        </small>
      </div>
    </>
  );
}
export function Plans() {
  const { data: d, go, view, open, save, notify, busy } = useApp();
  const { year, plan, me } = d;
  const department = me.admin ? (view.department ?? null) : me.department_id;
  const dept = d.departments.find((t) => t.id === department);
  const can =
    (me.admin || (me.editor && !!dept)) &&
    !d.years.find((y) => y.year === year)?.closed;
  const scope = dept ? dept.name + " 전용 계획" : "청년회 공통 계획";
  const days = plan?.days ?? {};
  const dates = Object.keys(days).sort();
  const now = today();
  const focus = nearestDay(days, now);
  const [month, setMonth] = useState(
    view.month ?? (focus ? monthOf(focus) : d.month),
  );
  const list = dates.filter((t) => monthOf(t) === month);
  const archived = Object.keys(d.commentCounts)
    .filter((t) => monthOf(t) === month && !days[t])
    .sort();
  const complete = new Set(d.completed);
  const total = dates.reduce((n, date) => n + chaptersOf(days[date]).length, 0);
  const base = { department, year, version: plan?.version ?? null };
  const removable =
    can && me.admin && me.super_admin && !!plan && !!dates.length;
  const [selection, setSelection] = useState<{
    version: string;
    dates: string[];
  } | null>(null);
  const selecting = removable && selection?.version === plan?.version;
  const picked = new Set(selecting ? selection?.dates : []);
  const all = list.length > 0 && list.every((date) => picked.has(date));
  function toggle(items: string[], remove: boolean) {
    if (!plan || !removable) return;
    const next = new Set(picked);
    for (const date of items)
      if (remove) next.delete(date);
      else next.add(date);
    setSelection({ version: plan.version, dates: [...next] });
  }
  function confirmDeletion() {
    if (!selecting || !picked.size || !plan) return;
    const chosen = [...picked].sort();
    const requestId = crypto.randomUUID();
    open({
      title: "선택한 날짜를 삭제할까요?",
      danger: true,
      label: chosen.length + "일 삭제 확정",
      content: (
        <>
          <div>
            <b>
              {year}년 · {scope}
            </b>
            <small>
              {dept
                ? plan.department_id
                  ? "이 부서의 일정만 변경됩니다."
                  : "공통 계획을 복사한 뒤 이 부서에서만 선택한 날짜를 뺍니다."
                : "공통 계획을 따르는 모든 부서에 적용됩니다."}
            </small>
          </div>
          <ul className="planDeletePreview">
            {chosen.map((date) => (
              <li key={date}>
                <b>{shortDate(date)}</b>
                <span>{passageText(days[date])}</span>
              </li>
            ))}
          </ul>
          {chosen.length === dates.length && (
            <p className="error">
              모든 날짜를 선택했습니다. 삭제하면 이 계획의 일정이 비게 됩니다.
            </p>
          )}
          <p className="muted">
            선택한 날짜의 계획만 삭제합니다. 읽기 이력, 묵상 댓글과 포인트는
            유지됩니다.
          </p>
        </>
      ),
      onSubmit: async () => {
        await save(
          { type: "deletePlanDays", ...base, dates: chosen },
          undefined,
          requestId,
        );
        setSelection(null);
        notify("선택한 " + chosen.length + "일의 계획을 삭제했습니다.");
      },
    });
  }
  const openEditor = (date: string) =>
    open({
      title: "계획 편집",
      label: "계획 저장",
      content: <PlanEditor date={date} scope={scope} />,
      onSubmit: async (f) => {
        const edited: PlanDays = JSON.parse(f.days);
        if (
          !f.title.trim() ||
          !Object.keys(edited).length ||
          !Object.values(edited).every(validDay)
        )
          throw new Problem(
            400,
            "이름과 하루 이상의 올바른 범위를 입력해 주세요.",
          );
        await save({ type: "plan", ...base, title: f.title, days: edited });
      },
    });
  const initial =
    list.find((t) => t >= now) ??
    list[0] ??
    year + "-" + String(month).padStart(2, "0") + "-01";
  const own = d.ownPlan;
  return (
    <>
      <Title title="읽기 계획">
        {can && !selecting && (
          <button className="btn" onClick={() => openEditor(initial)}>
            <Pencil size={17} />
            계획 편집
          </button>
        )}
      </Title>
      <section className="card pad">
        <div className="between flex-wrap gap-3">
          <div>
            <p className="eyebrow">
              {plan?.department_id ? dept?.name + " 전용" : "청년회 공통"} ·{" "}
              {dates.length}일 · {total.toLocaleString("ko-KR")}장
            </p>
            <h2 className="mt-2">{plan?.title ?? "등록된 계획이 없습니다"}</h2>
          </div>
          {me.admin && (
            <Select
              aria-label="계획 관리 대상"
              value={department ?? ""}
              onChange={(e) =>
                go("/plans", { department: e.target.value || undefined })
              }
            >
              <option value="">청년회 공통</option>
              {d.departments
                .filter((t) => t.active)
                .map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.name}
                  </option>
                ))}
            </Select>
          )}
        </div>
        {can && department && (
          <div className="mt-4">
            <p className="muted">
              {plan?.department_id
                ? "이 부서만 별도의 계획을 사용하고 있습니다."
                : "편집하면 현재 일정을 복사해 이 부서에만 적용합니다."}
            </p>
            {plan?.department_id && me.super_admin && !selecting && (
              <button
                className="link mt-2"
                onClick={() =>
                  open({
                    title: "공통 계획으로 돌아가기",
                    content: (
                      <p>
                        {dept?.name}의 별도 일정을 삭제하고 공통 계획을
                        따릅니다. 읽기 기록은 유지됩니다.
                      </p>
                    ),
                    danger: true,
                    label: "공통 계획 적용",
                    onSubmit: () => save({ type: "inheritPlan", ...base }),
                  })
                }
              >
                공통 계획으로 돌아가기
              </button>
            )}
          </div>
        )}
      </section>
      <section className="card pad mt-5">
        <div className="between mb-3">
          <h2>
            <CalendarDays size={19} />
            {year}년 {month}월
          </h2>
          <Select
            aria-label="계획 월"
            value={month}
            onChange={(e) => setMonth(+e.target.value)}
          >
            {Array.from({ length: 12 }, (_, i) => (
              <option value={i + 1} key={i}>
                {i + 1}월
              </option>
            ))}
          </Select>
        </div>
        {selecting ? (
          <>
            <div className="deletePlanTools">
              <button
                className="link"
                disabled={!list.length || busy}
                onClick={() => toggle(list, all)}
              >
                {all ? <SquareCheck size={19} /> : <Square size={19} />}
                {all ? "이달 선택 해제" : "이달 전체 선택"}
              </button>
              <button
                className="soft"
                onClick={() => setSelection(null)}
                disabled={busy}
              >
                취소
              </button>
              <button
                className="btn danger"
                disabled={busy || !picked.size}
                onClick={confirmDeletion}
              >
                <Trash2 size={16} />
                {picked.size}일 삭제
              </button>
            </div>
            <small className="planSelectionInfo" aria-live="polite">
              {scope} · 총 {picked.size}일 선택
            </small>
            <small>월을 바꿔도 선택한 날짜가 유지됩니다.</small>
          </>
        ) : (
          (me.admin || me.editor) && (
            <div className="mb-3 flex flex-wrap gap-2 items-center justify-between">
              <CommentStatsLink month={month} />
              {removable && (
                <button className="soft red" onClick={() => toggle([], false)}>
                  <Trash2 size={16} />
                  날짜 선택 삭제
                </button>
              )}
            </div>
          )
        )}
        {!selecting && list.length > 0 && (
          <small>
            {list.length}일 ·{" "}
            {list.reduce((n, date) => n + chaptersOf(days[date]).length, 0)}장
            {own ? " · 날짜를 누르면 미션과 묵상 댓글이 열립니다." : ""}
          </small>
        )}
        {list.map((date) => {
          const tasks = chaptersOf(days[date]),
            done = tasks.filter((t) => complete.has(t.key)).length;
          return (
            <div className="listrow" key={date}>
              <button
                className={"planRow grow" + (selecting ? " planChoice" : "")}
                disabled={selecting ? busy : !own}
                aria-pressed={selecting ? picked.has(date) : undefined}
                aria-label={
                  selecting
                    ? shortDate(date) + " 선택 · " + passageText(days[date])
                    : undefined
                }
                onClick={() =>
                  selecting
                    ? toggle([date], picked.has(date))
                    : go("/mission", {
                        day: date,
                        month,
                      })
                }
              >
                <b className={date === now ? "dayIcon currentDay" : "dayIcon"}>
                  {Number(date.slice(-2))}
                  <small>{"일월화수목금토"[new Date(date).getUTCDay()]}</small>
                </b>
                <span className="grow">
                  <b>{passageText(days[date])}</b>
                  <small>
                    {date === now ? "오늘 · " : ""}
                    {own ? done + " / " : ""}
                    {tasks.length}장 · 묵상 댓글 {d.commentCounts[date] ?? 0}
                  </small>
                </span>
                {selecting ? (
                  picked.has(date) ? (
                    <SquareCheck size={23} />
                  ) : (
                    <Square size={23} />
                  )
                ) : (
                  own &&
                  (done === tasks.length ? (
                    <CheckCircle2 size={19} color="var(--green)" />
                  ) : (
                    <ChevronRight size={17} />
                  ))
                )}
              </button>
              {can && !selecting && (
                <button
                  className="icon"
                  aria-label={shortDate(date) + " 편집"}
                  onClick={() => openEditor(date)}
                >
                  <Pencil size={17} />
                </button>
              )}
            </div>
          );
        })}
        {!selecting &&
          archived.map((day) => (
            <button
              className="listrow w-full text-left"
              key={day}
              onClick={() => go("/mission", { day, month })}
            >
              <MessageCircle size={16} />
              {shortDate(day)} 묵상 댓글 {d.commentCounts[day]}
              <ChevronRight size={16} />
            </button>
          ))}
        {!list.length && (selecting || !archived.length) && (
          <Empty>이 달에 지정한 본문이 없습니다.</Empty>
        )}
      </section>
    </>
  );
}
