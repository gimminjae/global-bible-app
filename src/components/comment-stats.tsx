import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  MessageSquareText,
  RefreshCw,
  Search,
  Users,
  UserRoundCheck,
  UserRoundMinus,
} from "lucide-react";
import type { CommentStatsRow, Department } from "@/domain/common";
import { Avatar, Empty, Select, useApp } from "./ui";

export function CommentStatsLink({
  month,
  department,
}: {
  month: number;
  department?: string;
}) {
  const { go } = useApp();
  return (
    <button
      className="soft"
      onClick={() => go("/comment-stats", { month, department })}
    >
      <MessageSquareText />
      묵상 댓글 집계
      <ChevronRight />
    </button>
  );
}

const format = (value: number) => value.toLocaleString("ko-KR");
const unassigned = "unassigned";
function summarize(
  rows: CommentStatsRow[],
  departments: Department[],
  period: string,
) {
  const members = rows
    .map((m) => ({
      ...m,
      count:
        period === "all"
          ? m.total
          : period === "year"
            ? Object.values(m.months).reduce((sum, n) => sum + n, 0)
            : (m.months[period] ?? 0),
    }))
    .filter((m) => m.active || m.count > 0)
    .sort(
      (a, b) =>
        b.count - a.count ||
        a.name.localeCompare(b.name, "ko") ||
        a.id.localeCompare(b.id),
    );
  function group(
    id: string,
    name: string,
    color: string,
    people: typeof members,
  ) {
    return {
      id,
      name,
      color,
      people,
      total: people.reduce((sum, m) => sum + m.count, 0),
      writers: people.filter((m) => m.count > 0).length,
    };
  }
  const groups = [group("all", "전체 인원", "var(--green)", members)];
  for (const d of departments) {
    const people = members.filter((m) => m.department_id === d.id);
    if (d.active || people.length)
      groups.push(group(d.id, d.name, d.color, people));
  }
  const others = members.filter((m) => !m.department_id);
  if (others.length)
    groups.push(group(unassigned, "미소속", "#768781", others));
  return groups;
}

export function CommentStats() {
  const { data: d, view, go, busy, run, reload } = useApp();
  const [period, setPeriod] = useState(String(d.month));
  const [department, setDepartment] = useState(view.department ?? "all");
  const [search, setSearch] = useState("");
  const groups = useMemo(
    () => summarize(d.commentStats, d.departments, period),
    [d.commentStats, d.departments, period],
  );
  const current = groups.find((g) => g.id === department) ?? groups[0];
  const people = current.people.filter((m) => m.name.includes(search.trim()));
  const byId = new Map(groups.map((group) => [group.id, group]));
  const month = Number(period) || d.month;
  const periodName =
    period === "all"
      ? "전체 기간"
      : d.year + "년 " + (period === "year" ? "전체" : period + "월");
  return (
    <>
      <button className="link" onClick={() => go("/departments", { month })}>
        <ChevronLeft />
        부서 현황
      </button>
      <div className="between heading flex-wrap">
        <h1>묵상 댓글 집계</h1>
        <div className="flex gap-2 items-center">
          <Select
            aria-label="집계 기간"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          >
            <option value="all">전체 기간</option>
            <option value="year">{d.year}년 전체</option>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={i + 1}>
                {d.year}년 {i + 1}월
              </option>
            ))}
          </Select>
          <button
            className="icon"
            aria-label="집계 새로고침"
            disabled={busy}
            onClick={() => void run(reload)}
          >
            <RefreshCw size={17} />
          </button>
        </div>
      </div>
      <section className="card pad commentSummary" aria-live="polite">
        <h2>
          {current.name} · {periodName}
        </h2>
        <small>
          미션 날짜와 현재 소속 기준입니다. 삭제된 댓글은 제외합니다.
        </small>
        <dl>
          <div>
            <dt>
              <MessageCircle />
              댓글 수
            </dt>
            <dd>
              {format(current.total)}
              <span>개</span>
            </dd>
          </div>
          <div>
            <dt>
              <UserRoundCheck />
              작성 인원
            </dt>
            <dd>
              {format(current.writers)}
              <span>명</span>
            </dd>
          </div>
          <div>
            <dt>
              <UserRoundMinus />
              미작성 인원
            </dt>
            <dd>
              {format(current.people.length - current.writers)}
              <span>명</span>
            </dd>
          </div>
        </dl>
      </section>
      <div className="commentColumns">
        <section className="card pad">
          <h2>
            <Users size={20} />
            부서별 집계
          </h2>
          <div className="commentGroups" role="group" aria-label="집계 대상">
            {groups.map((group) => (
              <button
                key={group.id}
                aria-pressed={current.id === group.id}
                onClick={() => {
                  setDepartment(group.id);
                  setSearch("");
                }}
              >
                <span
                  className="groupMarker"
                  style={{ backgroundColor: group.color }}
                />
                <span className="grow min-w-0">
                  <b>{group.name}</b>
                  <small>
                    {group.people.length}명 중 {group.writers}명 작성
                  </small>
                </span>
                <b>{format(group.total)}개</b>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
        </section>
        <section className="card pad">
          <div className="between flex-wrap">
            <h2>회원별 댓글 수</h2>
            <small>
              {current.name} · {current.people.length}명
            </small>
          </div>
          <label className="search my-4">
            <Search size={17} />
            <input
              type="search"
              aria-label="회원 이름 검색"
              placeholder="회원 이름 검색"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <ul className="commentPeople">
            {people.map((m) => {
              const team = byId.get(m.department_id ?? unassigned);
              return (
                <li key={m.id}>
                  <Avatar
                    who={{
                      name: m.name,
                      photo: null,
                      color: team?.color,
                      avatar: m.avatar,
                    }}
                    size={36}
                  />
                  <div className="grow min-w-0">
                    <b>{m.name}</b>
                    {!m.active && " (비활성)"}
                    <small>{team?.name}</small>
                  </div>
                  <strong className={m.count ? "" : "muted"}>
                    {format(m.count)}개
                  </strong>
                </li>
              );
            })}
          </ul>
          {!people.length && (
            <Empty>
              {current.people.length
                ? "검색 결과가 없습니다."
                : "소속 회원이 없습니다."}
            </Empty>
          )}
        </section>
      </div>
    </>
  );
}
