import { WardrobeLink } from "./wardrobe";
import { CommentStatsLink } from "./comment-stats";
import {
  BookOpen,
  CalendarDays,
  MessageCircle,
  ChevronRight,
  Users,
  PenLine,
  Plus,
  ChevronLeft,
  ChartNoAxesColumn,
} from "lucide-react";
import {
  entryLabel,
  percent,
  type Department,
  type Stats,
  type Team,
  today,
} from "@/domain/common";
import { nearestDay, chaptersOf, shortDate, passageText } from "@/domain/plan";
import { useApp, Title, Bar, Empty, Avatar, Select, Photo, Toggle } from "./ui";
const readable = (n: number) => n.toLocaleString("ko-KR");
export function Progress({ row }: { row?: Stats }) {
  const n = row?.count ?? 0;
  return (
    <div className="progress">
      <div className="baseline">
        <strong>
          {percent(n)}
          <small>%</small>
        </strong>
        <span>
          {readable(n)} <em>/ 1,189장</em>
        </span>
      </div>
      <Bar value={percent(n)} />
      <div className="substats">
        <span>
          구약 <b>{row?.ot ?? 0}</b> / 929
        </span>
        <span>
          신약 <b>{n - (row?.ot ?? 0)}</b> / 260
        </span>
      </div>
    </div>
  );
}

export function MonthSelect() {
  const { go, data: d, view } = useApp();
  return (
    <Select
      aria-label="조회 월"
      value={d.month}
      onChange={(e) =>
        go(view.path, { ...view, month: Number(e.target.value) })
      }
    >
      {Array.from({ length: 12 }, (_, i) => (
        <option key={i} value={i + 1}>
          {i + 1}월
        </option>
      ))}
    </Select>
  );
}
function TeamRow({ t }: { t: Team }) {
  const { go, data: d } = useApp();
  const can = d.me.admin || (d.me.editor && t.id === d.me.department_id);
  return (
    <button
      className="listrow team"
      disabled={!can}
      onClick={() => go("/departments", { department: t.id, month: d.month })}
    >
      <b className="place">{t.rank}</b>
      <Avatar who={t} size={36} />
      <div className="grow">
        <div className="between">
          <b>{t.name}</b>
          <strong style={{ color: "var(--green)" }}>
            {readable(t.total)}장
          </strong>
        </div>
        <Bar value={percent(t.total, d.teams[0]?.total)} color={t.color} />
      </div>
      {can && <ChevronRight size={16} />}
    </button>
  );
}
function Monthly() {
  const { data: d } = useApp();
  return (
    <section className="card pad">
      <div className="between">
        <h2>
          <ChartNoAxesColumn size={19} />
          부서별 읽기량
        </h2>
        <MonthSelect />
      </div>
      {d.teams.map((t) => (
        <TeamRow key={t.id} t={t} />
      ))}
      {!d.teams.length && <Empty>등록된 부서가 없습니다.</Empty>}
      <small className="mt-4">
        {d.year}년 {d.month}월에 읽은 장수를 합산합니다. 다시 읽은 장도
        포함됩니다.
      </small>
    </section>
  );
}
export function Home() {
  const { data: d, go } = useApp();
  const first = d.firstSheetId,
    now = today();
  const days = d.plan?.days ?? {},
    date = nearestDay(days, now),
    readings = date ? days[date] : [];
  const chapters = chaptersOf(readings),
    complete = chapters.filter((c) => d.completed.includes(c.key)).length;
  const blocked = d.years.find((y) => y.year === d.year)?.closed && !d.me.admin;
  const team = d.teams.find((t) => t.id === d.me.department_id);
  return (
    <>
      <div className="between heading">
        <div>
          <p className="eyebrow">
            {new Date(now + "T12:00:00+09:00").toLocaleDateString("ko-KR", {
              month: "long",
              day: "numeric",
              weekday: "long",
              timeZone: "Asia/Seoul",
            })}
          </p>
          <h1>{d.me.name}님, 반가워요!</h1>
        </div>
        {team && (
          <button
            className="chip"
            onClick={() =>
              d.me.admin || d.me.editor
                ? go("/departments", { department: team.id })
                : go("/rankings")
            }
          >
            <Users size={16} />
            {team.name}
            <ChevronRight size={15} />
          </button>
        )}
      </div>
      <section className="hero">
        <div className="hero-inner">
          {date ? (
            <>
              <h2>
                <CalendarDays size={19} />
                {date === now
                  ? "오늘 읽을 말씀"
                  : date > now
                    ? shortDate(date) + " 읽기 계획"
                    : "마지막 계획 · " + shortDate(date)}
              </h2>
              <strong className="dailyTitle">{passageText(readings)}</strong>
              <p className="muted">
                {complete}장 완료 · {chapters.length - complete}장 남음
              </p>
            </>
          ) : (
            <h2>
              <BookOpen size={21} />
              {d.year}년 성경읽기
            </h2>
          )}
          <Progress row={d.ownerStats} />
          <div className="missionActions">
            <button
              className="btn"
              onClick={() =>
                first
                  ? go("/reading", { sheet: first })
                  : blocked
                    ? go("/reading")
                    : go("/reading", { draft: "new" })
              }
            >
              <PenLine size={18} />
              {blocked
                ? "기록 보기"
                : first && d.year > Number(now.slice(0, 4))
                  ? "읽기표 미리보기"
                  : first
                    ? "읽기 기록하기"
                    : "읽기표 만들기"}
            </button>
            {date && (
              <button
                className="soft"
                onClick={() => go("/mission", { day: date })}
              >
                <MessageCircle size={17} />
                묵상 댓글 {d.commentCounts[date] ?? 0}
              </button>
            )}
          </div>
        </div>
      </section>
      <WardrobeLink />
      {d.year < 2027 && d.years.some((y) => y.year === 2027) && (
        <button
          className="card pad interactive mt-4 w-full between text-left gap-3"
          onClick={() =>
            go("/plans", {
              year: 2027,
              department: d.me.admin
                ? (d.me.department_id ?? undefined)
                : undefined,
            })
          }
        >
          <h2>
            <CalendarDays size={19} />
            2027년 읽기 계획 미리보기
          </h2>
          <ChevronRight size={18} />
        </button>
      )}
      <div className="cols">
        <Monthly />
        <section className="card pad">
          <div className="between">
            <h2>내 읽기 현황</h2>
            <button
              className="link"
              onClick={() =>
                go("/plans", {
                  department: d.me.admin
                    ? (d.me.department_id ?? undefined)
                    : undefined,
                })
              }
            >
              계획 보기 <ChevronRight />
            </button>
          </div>
          {[
            [d.month + "월 읽기량", readable(d.monthly) + "장"],
            ["연간 읽기량", readable(d.ownerStats.total) + "장"],
            ["통독 횟수", d.ownerStats.rounds + "독"],
          ].map(([key, val]) => (
            <div className="listrow" key={key}>
              <b className="grow">{key}</b>
              <strong>{val}</strong>
            </div>
          ))}
          <small>통독 진도는 여러 표에서 읽은 같은 장을 한 번만 셉니다.</small>
        </section>
      </div>
      <div className="mt-5">
        <section className="card pad">
          <div className="between">
            <h2>최근 읽기 기록</h2>
            <button
              className="link"
              onClick={() => go("/reading", { list: true })}
            >
              전체 보기 <ChevronRight />
            </button>
          </div>
          {d.entries.slice(0, 4).map((e) => (
            <button
              className="listrow"
              key={e.id}
              onClick={() =>
                go("/reading", {
                  sheet: e.sheet_id,
                  book: e.book_id,
                  chapter: e.reflection ? e.chapter : undefined,
                })
              }
            >
              <span className="square">
                <BookOpen />
              </span>
              <span className="grow">
                <b>{entryLabel(e)}</b>
                <small>
                  {e.sheet_name}
                  {e.reflection && " · 묵상 기록"}
                </small>
              </span>
              <small>
                {e.date === today()
                  ? "오늘"
                  : e.date.slice(5).replace("-", ".")}
              </small>
              <ChevronRight size={16} />
            </button>
          ))}
          {!d.entries.length && <Empty>올해의 첫 읽기를 기록해 보세요.</Empty>}
        </section>
      </div>
    </>
  );
}
export function Ranking() {
  const { data: d } = useApp();
  return (
    <>
      <Title title="월별 부서 순위" />
      <Monthly />
      {(d.me.admin || d.me.editor) && (
        <p className="muted mt-4">
          담당 부서를 선택하면 부서원의 읽기표를 볼 수 있습니다.
        </p>
      )}
    </>
  );
}
export function Departments() {
  const { data: d, view, open, save, go } = useApp();
  const dep = d.departments.find((t) => t.id === view.department);
  const team = d.teams.find((t) => t.id === view.department);
  const edit = (t?: Department) =>
    open({
      title: t ? "부서 수정" : "부서 추가",
      content: (
        <>
          <label>
            부서 이름
            <input required name="name" maxLength={60} defaultValue={t?.name} />
          </label>
          <label>
            대표 색상
            <input
              type="color"
              name="color"
              defaultValue={t?.color || "#0f766e"}
            />
          </label>
          {d.me.admin && t && (
            <Toggle name="active" checked={t.active}>
              활동 부서
            </Toggle>
          )}
        </>
      ),
      onSubmit: (f) =>
        save({
          type: "department",
          id: t?.id,
          name: f.name,
          color: f.color,
          active: !d.me.admin || !t || !!f.active,
        }),
    });

  if (!d.me.admin && !d.me.editor) return <Ranking />;
  if (dep && (d.me.admin || d.me.department_id === dep.id))
    return (
      <>
        <button
          className="link"
          onClick={() => go("/departments", { month: d.month })}
        >
          <ChevronLeft />
          부서 목록
        </button>
        <Title title={dep.name}>
          <MonthSelect />
        </Title>
        <section className="card pad">
          <div className="flex gap-4 flex-wrap items-center">
            {d.me.admin ? (
              <Photo who={dep} dept={dep.id} />
            ) : (
              <Avatar who={dep} size={52} />
            )}
            <div className="grow">
              <h2>
                {d.month}월 · {readable(team?.total ?? 0)}장
              </h2>
              <small>
                {team ? team.rank + "위" : "집계 제외"} · {d.year}년
              </small>
            </div>
            <button
              className="soft"
              onClick={() => go("/plans", { department: dep.id })}
            >
              계획 관리
            </button>
            <CommentStatsLink department={dep.id} month={d.month} />
            {d.me.admin && (
              <button className="link" onClick={() => edit(dep)}>
                부서 수정
              </button>
            )}
          </div>
        </section>
        <section className="card pad mt-5">
          <h2>현재 소속 회원</h2>
          <small>
            {d.month}월 읽기량과 연간 1독 진도입니다. 소속이 바뀌면 다음 달부터
            새 부서에 합산합니다.
          </small>
          {d.roster.map((m) => (
            <button
              aria-label={m.name}
              className="listrow"
              key={m.id}
              onClick={() => go("/reading", { member: m.id, month: d.month })}
            >
              <Avatar who={m} />
              <div className="grow">
                <b>{m.name}</b>
                {m.editor ? " · 임원" : ""}
                <small>
                  연간 {percent(m.count)}%
                  {!m.included
                    ? " · 합산 제외"
                    : m.group_id !== dep.id
                      ? " · 이전 소속 기준"
                      : ""}
                </small>
              </div>
              <b>{readable(m.monthly)}장</b>
              <ChevronRight size={16} />
            </button>
          ))}
          {!d.roster.length && <Empty>현재 소속 회원이 없습니다.</Empty>}
        </section>
      </>
    );
  return (
    <>
      <Title title="부서 현황">
        {d.me.admin && (
          <button className="btn" onClick={() => edit()}>
            <Plus />
            부서 추가
          </button>
        )}
      </Title>
      <div className="mb-5">
        <CommentStatsLink month={d.month} />
      </div>
      <div className="between mb-4">
        <h2>부서원 읽기표</h2>
        <MonthSelect />
      </div>
      <div className="cols">
        {d.departments
          .filter((t) => d.me.admin || t.id === d.me.department_id)
          .map((t) => (
            <button
              className="card pad text-left interactive"
              key={t.id}
              onClick={() =>
                go("/departments", { department: t.id, month: d.month })
              }
            >
              <div className="between">
                <h2>
                  <Avatar who={t} />
                  <span>{t.name}</span>
                  {!t.active ? " (보관)" : ""}
                </h2>
                <ChevronRight />
              </div>
              <p className="mt-4">
                {d.month}월 ·{" "}
                {readable(d.teams.find((g) => g.id === t.id)?.total ?? 0)}장
              </p>
            </button>
          ))}
      </div>
    </>
  );
}
