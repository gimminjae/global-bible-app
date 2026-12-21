import { useState } from "react";
import {
  BookOpen,
  BookMarked,
  ChevronRight,
  ChartNoAxesColumn,
  Users,
  Trophy,
  PenLine,
  Plus,
  ChevronLeft,
  Search,
  Medal,
} from "lucide-react";
import {
  books,
  percent,
  type Department,
  type Standing,
  type Stats,
  type Team,
  today,
} from "@/domain/common";
import { useApp, Title, Bar, Empty, Avatar, Select, Photo, Toggle } from "./ui";
import { useNewSheet } from "./reading";
const score = (t: Team) => percent(t.count, t.size * 1189);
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
export function Home() {
  const { data: d, go } = useApp();
  const newSheet = useNewSheet();
  const mine = d.standings.find((m) => m.id === d.me.id);
  const team = d.teams.find((t) => t.id === mine?.group_id);
  const first = d.sheets.find((s) => !s.archived);
  const date = new Date(today() + "T12:00:00+09:00").toLocaleDateString(
    "ko-KR",
    { month: "long", day: "numeric", weekday: "long", timeZone: "Asia/Seoul" },
  );
  const blocked = d.years.find((y) => y.year === d.year)?.closed && !d.me.admin;
  return (
    <>
      <div className="between heading">
        <div>
          <p className="eyebrow">{date}</p>
          <h1>{d.me.name}님, 반가워요!</h1>
        </div>
        {mine?.group_id && (
          <button
            className="chip"
            onClick={() => go("/departments", { department: mine.group_id! })}
          >
            <Users size={17} />
            {team?.name} <ChevronRight size={15} />
          </button>
        )}
      </div>
      <section className="hero">
        <div className="hero-inner">
          <h2>
            <BookOpen size={21} />
            {d.year}년 성경읽기
          </h2>
          <Progress row={d.ownerStats} />
          {!mine && <p className="muted mt-2">순위 집계 제외</p>}
          <button
            className="btn"
            onClick={() =>
              first
                ? go("/reading", { sheet: first.id })
                : blocked
                  ? go("/reading")
                  : newSheet()
            }
          >
            <PenLine size={18} />
            {blocked ? "기록 보기" : first ? "읽기 기록하기" : "읽기표 만들기"}
          </button>
        </div>
      </section>
      <div className="stats card">
        {(
          [
            [
              BookMarked,
              "총 읽기량",
              readable(d.ownerStats.total) + "장",
              "/reading",
            ],
            [Medal, "통독 횟수", d.ownerStats.rounds + "독", "/reading"],
            [Trophy, "전체 순위", mine ? mine.rank + "위" : "–", "/rankings"],
            [
              ChartNoAxesColumn,
              "부서 내 순위",
              mine?.within ? mine.within + "위" : "–",
              "/departments",
            ],
          ] as const
        ).map(([Icon, title, value, p]) => (
          <button
            key={title}
            onClick={() =>
              go(p, p === "/departments" && team ? { department: team.id } : {})
            }
          >
            <span className="square">
              <Icon />
            </span>
            <span>
              {title}
              <strong>{value}</strong>
            </span>
          </button>
        ))}
      </div>
      <div className="cols">
        <section className="card pad">
          <div className="between">
            <h2>최근 읽은 말씀</h2>
            <button className="link" onClick={() => go("/reading")}>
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
                <b>
                  {books[e.book_id - 1].name} {e.chapter}장
                </b>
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
        <section className="card pad">
          <div className="between">
            <h2>부서별 진행률</h2>
            <button
              className="link"
              onClick={() => go("/rankings", { all: "teams" })}
            >
              순위 보기 <ChevronRight />
            </button>
          </div>
          {d.teams.slice(0, 4).map((t) => (
            <TeamRow key={t.id} t={t} />
          ))}
          {!d.teams.length && <Empty>집계할 부서가 없습니다.</Empty>}
        </section>
      </div>
    </>
  );
}
function TeamRow({ t, full = false }: { t: Team; full?: boolean }) {
  const { go } = useApp();
  return (
    <button
      className="listrow team"
      onClick={() => go("/departments", { department: t.id })}
    >
      <b className="place">{t.rank}</b>
      <Avatar who={t} size={36} />
      <div className="grow">
        <div className="between">
          <b>{t.name}</b>
          <strong style={{ color: "var(--green)" }}>{score(t)}%</strong>
        </div>
        <Bar value={score(t)} color={t.color} />
        {full && (
          <small>
            {t.size}명 · 참여율 {percent(t.participants, t.size)}% · 총{" "}
            {readable(t.total)}장
          </small>
        )}
      </div>
    </button>
  );
}
function People({ group }: { group: string }) {
  const { data: d, go } = useApp();
  const [term, search] = useState(""),
    [sort, order] = useState("progress");
  const rows = d.standings.filter(
    (p) =>
      (!group || p.group_id === group) &&
      p.name.includes(term.trim()) &&
      (sort !== "empty" || !p.count),
  );
  if (sort === "name") rows.sort((a, b) => a.name.localeCompare(b.name, "ko"));
  if (sort === "asc") rows.sort((a, b) => a.count - b.count);
  const me = d.standings.find(
    (p) => p.id === d.me.id && (!group || p.group_id === group),
  );
  const can = (p: Standing) =>
    p.id === d.me.id ||
    d.me.admin ||
    (d.me.editor && p.department_id === d.me.department_id);
  return (
    <>
      {me && (
        <div className="highlight between">
          <b>내 순위　{group ? me.within : me.rank}위</b>
          <span>
            {me.count}장 · {percent(me.count)}%
          </span>
        </div>
      )}
      <div className="filters">
        <label className="search">
          <Search size={18} />
          <input
            type="search"
            placeholder="이름 검색"
            aria-label="이름 검색"
            value={term}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <Select
          value={sort}
          aria-label="정렬 및 필터"
          onChange={(e) => order(e.target.value)}
        >
          <option value="progress">진행률 높은 순</option>
          <option value="asc">진행률 낮은 순</option>
          <option value="name">이름순</option>
          <option value="empty">미기록 회원</option>
        </Select>
      </div>
      {rows.map((p) => (
        <button
          className="listrow person"
          key={p.id}
          disabled={!can(p)}
          onClick={() => go("/reading", { member: p.id })}
        >
          <b className="place">{group ? p.within : p.rank}</b>
          <Avatar who={p} />
          <div className="grow">
            <b>{p.name}</b>
            <small>
              {d.departments.find((t) => t.id === p.group_id)?.name || "미배정"}{" "}
              · {p.rounds}독
            </small>
          </div>
          <span className="personBar">
            <Bar value={percent(p.count)} />
          </span>
          <div className="text-right">
            <strong>{percent(p.count)}%</strong>
            <small>{p.count}장</small>
          </div>
          {can(p) ? <ChevronRight size={16} /> : <span className="w-4" />}
        </button>
      ))}
      {!rows.length && <Empty>해당하는 회원이 없습니다.</Empty>}
    </>
  );
}
export function Ranking() {
  const { data: d, view } = useApp();
  const [teams, set] = useState(view.all === "teams"),
    [group, filter] = useState("");
  return (
    <>
      <Title title="읽기 순위" />
      <section className="card pad">
        <div className="tabs">
          <button aria-pressed={!teams} onClick={() => set(false)}>
            개인 순위
          </button>
          <button aria-pressed={teams} onClick={() => set(true)}>
            부서 순위
          </button>
        </div>
        <div className="between my-5 flex-wrap">
          <p className="muted">
            {teams
              ? "미기록 회원을 포함한 부서 평균 진행률"
              : "선택 연도에 한 번 이상 읽은 장 기준"}{" "}
            ·{" "}
            {teams
              ? d.teams.length + "개 부서"
              : d.standings.filter((m) => !group || m.group_id === group)
                  .length + "명"}
          </p>
          {!teams && (
            <Select
              aria-label="부서 선택"
              value={group}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">청년회 전체</option>
              {d.departments.map((t) => (
                <option value={t.id} key={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
        </div>
        {teams ? (
          d.teams.length ? (
            d.teams.map((t) => <TeamRow t={t} key={t.id} full />)
          ) : (
            <Empty>집계할 부서가 없습니다.</Empty>
          )
        ) : (
          <People group={group} />
        )}
      </section>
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
  if (dep) {
    const manage = d.me.admin || (d.me.editor && dep.id === d.me.department_id);
    return (
      <>
        <button className="link" onClick={() => go("/departments")}>
          <ChevronLeft />
          부서 목록
        </button>
        <Title title={dep.name}>
          {manage && (
            <button className="soft" onClick={() => edit(dep)}>
              부서 수정
            </button>
          )}
        </Title>
        <section className="card pad">
          <div className="flex gap-5 items-center">
            {manage ? (
              <Photo who={dep} dept={dep.id} />
            ) : (
              <Avatar who={dep} size={72} />
            )}
            <div className="grow">
              <h2>
                {team
                  ? "부서 " + team.rank + "위 · " + score(team) + "%"
                  : "집계 대상 없음"}
              </h2>
              <div className="my-3">
                <Bar value={team ? score(team) : 0} color={dep.color} />
              </div>
              {team && (
                <p className="muted">
                  참여 {team.participants}/{team.size}명 · 총{" "}
                  {readable(team.total)}장 · 1인 평균{" "}
                  {Math.round(team.total / team.size)}장 · 완독 {team.finished}
                  명
                </p>
              )}
            </div>
          </div>
        </section>
        {manage && (
          <section className="card pad mt-5">
            <h2>현재 소속 회원</h2>
            <div className="flex flex-wrap gap-2 mt-4">
              {d.roster
                .filter((m) => m.department_id === dep.id)
                .map((m) => (
                  <button
                    className="chip"
                    key={m.id}
                    onClick={() => go("/reading", { member: m.id })}
                  >
                    {m.name}
                    {m.editor ? " · 임원" : ""}
                    <ChevronRight size={15} />
                  </button>
                ))}
            </div>
          </section>
        )}
        <section className="card pad mt-5">
          <h2>{d.year}년 부서 내 순위</h2>
          <People group={dep.id} />
        </section>
      </>
    );
  }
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
      <div className="cols">
        {d.departments
          .filter(
            (t) => t.active || d.me.admin || d.teams.some((g) => g.id === t.id),
          )
          .map((t) => {
            const row = d.teams.find((g) => g.id === t.id);
            return (
              <button
                className="card pad text-left interactive"
                key={t.id}
                onClick={() => go("/departments", { department: t.id })}
              >
                <div className="between">
                  <h2>
                    <Avatar who={t} />
                    <span>{t.name}</span>
                    {!t.active ? " (보관)" : ""}
                  </h2>
                  <ChevronRight />
                </div>
                <div className="between my-4">
                  <strong className="text-2xl">
                    {row ? score(row) + "%" : "집계 대상 없음"}
                  </strong>
                  {row && (
                    <small>
                      {row.rank}위 · {row.size}명
                    </small>
                  )}
                </div>
                <Bar value={row ? score(row) : 0} color={t.color} />
              </button>
            );
          })}
      </div>
      {!d.departments.length && <Empty>등록된 부서가 없습니다.</Empty>}
    </>
  );
}
