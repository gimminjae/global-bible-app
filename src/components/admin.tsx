import { Credit } from "./wardrobe";
import { balance } from "@/domain/avatar";
import { useState } from "react";
import {
  KeyRound,
  Sparkles,
  LogOut,
  Plus,
  CalendarDays,
  Users,
  History,
  PenLine,
  BookOpen,
  Search,
  ChevronRight,
} from "lucide-react";
import {
  chapterRuns,
  rangeLabel,
  currentYear,
  type Dashboard,
  type Audit,
} from "@/domain/common";
import {
  api,
  useApp,
  Title,
  Photo,
  Avatar,
  Select,
  Password,
  Toggle,
  Empty,
  Reflection,
} from "./ui";
export function Logs() {
  const { data: d, go, view } = useApp();
  const [query, set] = useState("");
  const page = view.logPage || 0;
  const labels: Record<string, string> = {
    year: "연도",
    sheet: "읽기표",
    book: "성경",
    chapters: "장",
    times: "차감 횟수",
    reads: "읽은 횟수",
    chapter: "장",
    date: "날짜",
    before: "변경 전",
    after: "변경 후",
    name: "이름",
    archived: "보관",
    closed: "마감",
    active: "활성",
    admin: "관리자",
    editor: "임원",
    revokedItems: "회수한 아이템",
    randomCost: "랜덤 사용 포인트",
    restoredPoints: "복원 포인트",
    balance: "잔액",
    deletedDates: "삭제한 날짜",
    department: "부서",
    group_id: "집계 부서",
    department_id: "소속",
    ranking_department_id: "집계 부서",
    included: "집계 포함",
    color: "색상",
    login_name: "로그인 이름",
    login: "로그인 이름",
  };
  function describe(row: Audit["detail"]): string {
    return Object.entries(row)
      .filter(([k]) => labels[k])
      .map(([k, v]) => {
        const desc =
          typeof v === "boolean"
            ? v
              ? "예"
              : "아니요"
            : Array.isArray(v)
              ? k === "chapters" && v.every(Number.isInteger)
                ? chapterRuns(v)
                    .map((r) => rangeLabel(r.start, r.end))
                    .join(", ")
                : v.join(", ")
              : v && typeof v === "object"
                ? describe(v as Audit["detail"])
                : (d.departments.find((t) => t.id === v)?.name ?? v ?? "없음");
        return labels[k] + " " + desc;
      })
      .join(" · ");
  }
  return (
    <section className="card pad mt-5">
      <h2>
        <History size={19} />
        변경 이력
      </h2>
      <label className="search my-4">
        <Search size={18} />
        <input
          type="search"
          aria-label="변경 이력 검색"
          placeholder={
            view.path === "/me"
              ? "이 페이지에서 날짜, 작업, 묵상 검색"
              : "이 페이지에서 이름, 날짜, 작업 검색"
          }
          value={query}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {d.logs
        .filter((l) =>
          [l.actor, l.target, l.action, l.time, l.reason, l.reflection]
            .join(" ")
            .includes(query),
        )
        .map((l) => (
          <div key={l.id} className="log">
            <div className="flex items-center gap-2.5">
              <Avatar who={{ name: l.actor, avatar: l.avatar }} size={36} />
              <div className="min-w-0">
                <b>
                  {l.action} · {l.target}
                </b>
                <small>
                  {l.time} · {l.actor}
                </small>
              </div>
            </div>
            <p>{describe(l.detail)}</p>
            {l.reason && <p>사유　{l.reason}</p>}
            {l.reflection && (
              <div className="mt-3">
                <Reflection text={l.reflection} />
              </div>
            )}
          </div>
        ))}
      {!d.logs.length && <Empty>변경 이력이 없습니다.</Empty>}
      {(page > 0 || d.logs.length === 100) && (
        <div className="between">
          <button
            className="soft"
            disabled={!page}
            onClick={() => go(view.path, { ...view, logPage: page - 1 })}
          >
            이전
          </button>
          {page + 1}
          <button
            className="soft"
            disabled={d.logs.length < 100}
            onClick={() => go(view.path, { ...view, logPage: page + 1 })}
          >
            다음
          </button>
        </div>
      )}
    </section>
  );
}
export function Profile() {
  const { data: d, open, logout, run, go } = useApp();
  const me = d.me;
  return (
    <>
      <Title title="내 정보" />
      <div className="card pad profileCard">
        <div className="profileIdentity">
          <button
            type="button"
            className="profilePortrait"
            aria-label="내 아바타 편집"
            onClick={() => go("/avatar")}
          >
            <Avatar who={me} size={112} />
            <span>
              <Sparkles size={17} />
            </span>
          </button>
          <div className="min-w-0">
            <h2>{me.name}</h2>
            <p className="muted mt-1">
              {d.departments.find((t) => t.id === me.department_id)?.name ||
                "미배정"}{" "}
              ·{" "}
              {me.super_admin
                ? "슈퍼 관리자"
                : me.admin
                  ? "관리자"
                  : me.editor
                    ? "임원"
                    : "회원"}
            </p>
            <small>로그인 이름　{me.login_name}</small>
          </div>
        </div>
        <button
          className="listrow profileWardrobe"
          aria-label="아바타 꾸미기"
          onClick={() => go("/avatar")}
        >
          <Sparkles size={18} />
          <b className="grow">아바타 꾸미기</b>
          {d.wallet && <Credit n={balance(d.wallet)} />}
          <ChevronRight />
        </button>
        <Photo who={me} />
        <button
          className="listrow"
          onClick={() =>
            open({
              title: "비밀번호 변경",
              content: (
                <>
                  <Password name="old" current label="현재 비밀번호" />
                  <Password name="next" label="새 비밀번호" />
                  <p className="muted">
                    변경 후 모든 기기에서 다시 로그인해야 합니다.
                  </p>
                </>
              ),
              onSubmit: async (f) => {
                await api("password", f);
                await logout();
              },
            })
          }
        >
          <KeyRound size={18} />
          <b className="grow">비밀번호 변경</b>
          <ChevronRight />
        </button>
        {me.admin && (
          <button className="listrow" onClick={() => go("/admin")}>
            <Users size={18} />
            <b className="grow">청년회 관리</b>
            <ChevronRight />
          </button>
        )}
        <button className="listrow red" onClick={() => void run(logout)}>
          <LogOut size={18} />
          로그아웃
        </button>
      </div>
      <Logs />
    </>
  );
}
type Managed = Dashboard["members"][number];
function DepartmentSelect({
  selected,
  all = false,
}: {
  selected?: string | null;
  all?: boolean;
}) {
  const { data: d } = useApp();
  return (
    <Select name="department" defaultValue={selected || ""}>
      <option value="">미배정</option>
      {d.departments
        .filter((t) => all || t.active || t.id === selected)
        .map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
    </Select>
  );
}
export function Admin() {
  const { data: d, save, open, go, view } = useApp();
  const [search, set] = useState("");
  const tab = view.all || "members";
  function member(m?: Managed) {
    open({
      title: m ? "회원 정보 수정" : "회원 등록",
      content: (
        <>
          <label>
            이름
            <input name="name" required maxLength={60} defaultValue={m?.name} />
          </label>
          <label>
            로그인 이름
            <input
              name="login"
              maxLength={60}
              defaultValue={m?.login_name}
              placeholder="비워 두면 이름을 사용합니다"
            />
          </label>
          <label>
            현재 소속
            <DepartmentSelect selected={m?.department_id} />
          </label>
          {m ? (
            <>
              {m.super_admin ? (
                <input type="hidden" name="active" value="on" />
              ) : (
                <Toggle name="active" checked={m.active}>
                  활동 회원
                </Toggle>
              )}
              <Toggle name="editor" checked={m.editor}>
                소속 부서 임원
              </Toggle>
              {m.super_admin ? (
                <>
                  <input type="hidden" name="admin" value="on" />
                  <small>슈퍼 관리자 계정</small>
                </>
              ) : (
                <Toggle name="admin" checked={m.admin}>
                  전체 관리자
                </Toggle>
              )}
              <p className="muted">
                소속 변경 시 임원 권한은 해제됩니다. 새 부서의 임원 지정은 소속
                변경 후 가능합니다. 월별 집계 부서는 다음 달부터 바뀝니다.
              </p>
            </>
          ) : (
            <Password label="임시 비밀번호" />
          )}
        </>
      ),
      onSubmit: (f) =>
        save({
          type: m ? "editMember" : "createMember",
          id: m?.id,
          name: f.name,
          login: f.login.trim() || f.name,
          department: f.department || null,
          password: f.password,
          admin: !!f.admin,
          active: !!f.active,
          editor: !!f.editor,
        }),
    });
  }
  function participation(m: Managed) {
    open({
      title: d.year + "년 집계 · " + m.name,
      reason: true,
      content: (
        <>
          <label>
            다음 달부터 적용할 집계 부서
            <DepartmentSelect all selected={m.group_id} />
          </label>
          <Toggle name="included" checked={!!m.included}>
            올해의 부서별 월간 합계에 포함
          </Toggle>
        </>
      ),
      onSubmit: (f) =>
        save(
          {
            type: "participation",
            year: d.year,
            id: m.id,
            department: f.department || null,
            included: !!f.included,
          },
          f.reason,
        ),
    });
  }
  return (
    <>
      <Title title="청년회 관리">
        {tab === "members" && (
          <button className="btn" onClick={() => member()}>
            <Plus />
            회원 등록
          </button>
        )}
      </Title>
      <div className="tabs">
        {[
          ["members", "회원"],
          ["years", "연도"],
          ["1", "변경 이력"],
        ].map(([key, label]) => (
          <button
            key={key}
            aria-pressed={tab === key}
            onClick={() => go("/admin", { all: key })}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "1" ? (
        <Logs />
      ) : tab === "years" ? (
        <section className="card pad mt-5">
          <div className="between">
            <h2>
              <CalendarDays />
              연도 관리
            </h2>
            <button
              className="soft"
              onClick={() =>
                open({
                  title: "연도 개설",
                  content: (
                    <>
                      <label>
                        연도
                        <input
                          type="number"
                          required
                          name="year"
                          min="2000"
                          max="2100"
                          defaultValue={Math.max(
                            currentYear(),
                            d.years[0].year + 1,
                          )}
                        />
                      </label>
                      <p className="muted">
                        활동 회원마다 기본 읽기표가 만들어집니다.
                      </p>
                    </>
                  ),
                  onSubmit: async (f) => {
                    await save({ type: "year", year: +f.year, closed: false });
                    go("/admin", { all: "years", year: +f.year });
                  },
                })
              }
            >
              연도 개설
            </button>
          </div>
          {d.years.map((y) => (
            <div className="listrow" key={y.year}>
              <b className="grow">
                {y.year}년 · {y.closed ? "마감" : "진행 중"}
              </b>
              <button
                className="soft"
                onClick={() =>
                  open({
                    title: y.closed ? "연도 다시 열기" : "연도 마감",
                    content: (
                      <p>
                        {y.year}년 기록을{" "}
                        {y.closed
                          ? "다시 수정할 수 있도록 허용합니다."
                          : "마감하면 전체 관리자만 정정할 수 있습니다."}
                      </p>
                    ),
                    reason: true,
                    onSubmit: (f) =>
                      save(
                        { type: "year", year: y.year, closed: !y.closed },
                        f.reason,
                      ),
                  })
                }
              >
                {y.closed ? "다시 열기" : "마감"}
              </button>
            </div>
          ))}
        </section>
      ) : (
        <section className="card pad mt-5">
          <div className="between flex-wrap gap-3">
            <h2>
              <Users size={19} />
              회원 {d.members.length}명
            </h2>
            <label className="search">
              <Search size={18} />
              <input
                type="search"
                aria-label="회원 검색"
                placeholder="회원 이름 검색"
                value={search}
                onChange={(e) => set(e.target.value)}
              />
            </label>
          </div>
          {d.members
            .filter((m) =>
              (m.name + " " + m.login_name).includes(search.trim()),
            )
            .map((m) => (
              <div className="listrow managed" key={m.id}>
                <Avatar who={m} />
                <div className="grow">
                  <b>{m.name}</b>
                  <small>
                    {m.login_name} ·{" "}
                    {d.departments.find((t) => t.id === m.department_id)
                      ?.name || "미배정"}
                    {m.super_admin
                      ? " · 슈퍼 관리자"
                      : m.admin
                        ? " · 관리자"
                        : ""}
                    {m.editor ? " · 임원" : ""}
                    {m.active ? "" : " · 비활성"}
                  </small>
                </div>
                <div className="flex gap-2 flex-wrap">
                  {m.included !== null && (
                    <>
                      <button
                        className="soft"
                        onClick={() => go("/reading", { member: m.id })}
                      >
                        <BookOpen />
                        읽기표
                      </button>
                      <button className="soft" onClick={() => participation(m)}>
                        연간 집계
                      </button>
                    </>
                  )}
                  {(!m.super_admin || d.me.super_admin) && (
                    <button className="soft" onClick={() => member(m)}>
                      <PenLine />
                      수정
                    </button>
                  )}
                  {m.id !== d.me.id && (!m.super_admin || d.me.super_admin) && (
                    <button
                      className="soft"
                      onClick={() =>
                        open({
                          title: m.name + " 비밀번호 초기화",
                          content: <Password label="새 임시 비밀번호" />,
                          onSubmit: (f) =>
                            save({
                              type: "reset",
                              id: m.id,
                              password: f.password,
                            }),
                        })
                      }
                    >
                      비밀번호 초기화
                    </button>
                  )}
                </div>
              </div>
            ))}
        </section>
      )}
    </>
  );
}
