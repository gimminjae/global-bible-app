"use client";
import { useEffect, useState, useRef, useCallback } from "react";
import {
  BookOpen,
  House,
  ChartNoAxesColumn,
  Users,
  UserRound,
  Settings2,
  CalendarDays,
  LoaderCircle,
  CheckCircle2,
  RotateCw,
} from "lucide-react";
import { currentYear, today, type Dashboard } from "@/domain/common";
import { entryView, followsCalendar } from "./reading-year";
import {
  api,
  Brand,
  Select,
  Password,
  Context,
  Dialog,
  Avatar,
  message,
  Problem,
  type View,
  type ModalData,
  type ChangeResult,
} from "./ui";
import { ScreenCache, screenRequest } from "./screen-cache";
import { Home, Ranking, Departments } from "./overview";
import { CommentStats } from "./comment-stats";
import { Mission } from "./mission";
import { Wardrobe } from "./wardrobe";
import { Plans } from "./plans";
import { Reading } from "./reading";
import { Admin, Profile } from "./admin";
const routes = [
  ["/", "홈", House],
  ["/reading", "내 읽기표", BookOpen],
  ["/plans", "계획", CalendarDays],
  ["/rankings", "순위", ChartNoAxesColumn],
  ["/departments", "부서", Users],
  ["/me", "내 정보", UserRound],
  ["/admin", "관리", Settings2],
] as const;
function readView(): View {
  const q = new URLSearchParams(location.search);
  return {
    path:
      location.pathname === "/mission" && !q.get("day")
        ? "/plans"
        : location.pathname,
    year: Number(q.get("year")) || undefined,
    month: Number(q.get("month")) || undefined,
    day: q.get("day") || undefined,
    member: q.get("member") || undefined,
    sheet: q.get("sheet") || undefined,
    draft: q.get("draft") || undefined,
    list: q.get("list") === "true",
    department: q.get("department") || undefined,
    book: Number(q.get("book")) || undefined,
    chapter: Number(q.get("chapter")) || undefined,
    page: Number(q.get("page")) || 0,
    all: q.get("all") || undefined,
    logPage: Number(q.get("logPage")) || 0,
  };
}
function url(v: View) {
  const q = new URLSearchParams();
  for (const [k, val] of Object.entries(v)) {
    if (k === "year" && followsCalendar(v) && val === currentYear()) continue;
    if (k !== "path" && val) q.set(k, String(val));
  }
  return v.path + (q.size ? "?" + q.toString() : "");
}
export default function App({
  signedIn,
  demo,
}: {
  signedIn: boolean;
  demo: boolean;
}) {
  const [data, set] = useState<Dashboard | null>(null),
    [view, setView] = useState<View>({ path: "/" });
  const [busy, setBusy] = useState(false),
    [mode, setMode] = useState(signedIn ? "loading" : "login"),
    [error, fail] = useState(""),
    [modal, open] = useState<ModalData | null>(null),
    [toast, notify] = useState("");
  const [cache] = useState(() => new ScreenCache());
  const [pending, setPending] = useState<View | null>(null);
  const controller = useRef<AbortController | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const sequence = useRef(0),
    lock = useRef(false);
  const hasDraft = useRef<{
    owner: string;
    year: number;
    me: string;
    path: string;
  } | null>(null);
  const activeUrl = useRef("");
  const lastRollover = useRef(0);
  const canLeave = useCallback((v: View) => {
    const draft = hasDraft.current;
    if (lock.current && draft) return false;
    if (!draft) return true;
    if (
      (v.path === "/reading" || v.path === "/mission") &&
      v.path === draft.path &&
      (v.member || draft.me) === draft.owner &&
      v.year === draft.year
    )
      return true;
    return window.confirm(
      draft.path === "/avatar"
        ? "저장하지 않은 아바타 변경 사항을 버리고 이동할까요?"
        : draft.path === "/mission"
          ? "작성 중인 댓글이나 저장하지 않은 읽기 기록을 버리고 이동할까요?"
          : "저장하지 않은 읽기표 변경 사항이 있습니다. 모두 버리고 이동할까요?",
    );
  }, []);
  const reset = useCallback(
    (m = "login") => {
      sequence.current++;
      controller.current?.abort();
      setPending(null);
      cache.clear();
      set(null);
      open(null);
      setMode(m);
      fail("");
      notify("");
      window.history.replaceState(null, "", "/login");
    },
    [cache],
  );
  const display = useCallback(
    (v: View, d: Dashboard, remember = true) => {
      if (remember) cache.remember(v, d);
      else cache.current = d;
      activeUrl.current = location.href;
      set(d);
      setView(v);
      setPending(null);
      setMode("app");
      fail("");
    },
    [cache],
  );
  const refresh = useCallback(
    async (
      v: View,
      mode: "navigate" | "reload" | "background" = "navigate",
    ) => {
      const n = ++sequence.current;
      controller.current?.abort();
      const hit = mode === "reload" ? undefined : cache.get(v);
      if (hit) {
        if (mode === "navigate") display(v, hit, false);
        return;
      }
      const request = new AbortController();
      controller.current = request;
      if (mode === "navigate") setPending(v);
      try {
        const d = await api<Dashboard>(
          screenRequest(v, cache.current),
          undefined,
          request.signal,
        );
        if (n !== sequence.current) return;
        display(v, d);
      } catch (e) {
        if (n !== sequence.current) return;
        setPending(null);
        if (e instanceof Problem && [401, 428].includes(e.status)) {
          reset(e.status === 401 ? "login" : "password");
          return;
        }
        if (
          e instanceof Problem &&
          e.status === 403 &&
          cache.current &&
          (cache.current.owner.id !== cache.current.me.id ||
            cache.current.roster.length ||
            cache.current.me.editor ||
            cache.current.me.admin)
        ) {
          cache.clear();
          set(null);
          setMode("error");
        } else if (cache.current)
          history.replaceState(null, "", activeUrl.current);
        else setMode("error");
        fail(message(e));
        open(null);
      } finally {
        if (controller.current === request) controller.current = null;
      }
    },
    [cache, display, reset],
  );
  const go = (path: string, opts: Partial<View> = {}) => {
    const v = { year: data?.year, ...opts, path };
    if (!canLeave(v)) return;
    window.history.pushState(null, "", url(v));
    open(null);
    window.scrollTo(0, 0);
    // A draft sheet has no server row. Opening one from its list needs no fetch.
    if (
      v.draft &&
      path === "/reading" &&
      view.path === path &&
      !view.sheet &&
      data &&
      v.year === data.year &&
      (v.member || data.me.id) === data.owner.id
    ) {
      sequence.current++;
      controller.current?.abort();
      setPending(null);
      activeUrl.current = location.href;
      setView(v);
      return;
    }
    void refresh(v);
  };
  const reload = () => {
    cache.invalidate();
    return refresh(readView(), "reload");
  };
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const bus = new BroadcastChannel("guri-youth-session");
    channel.current = bus;
    bus.onmessage = (event) => {
      cache.invalidate();
      if (event.data === "session" && cache.current) reset();
    };
    return () => {
      channel.current = null;
      bus.close();
    };
  }, [cache, reset]);
  useEffect(() => {
    function pop() {
      const v = readView();
      // Back to a yearless URL must not inherit the year of the page we left.
      if (!v.year && cache.current && followsCalendar(v)) {
        const year = currentYear();
        if (cache.current.years.some((y) => y.year === year)) v.year = year;
      }
      if (!canLeave(v)) {
        history.pushState(null, "", activeUrl.current);
        return;
      }
      open(null);
      if (v.path === "/login") {
        v.path = "/";
        history.replaceState(null, "", "/");
      }
      void refresh(v);
    }
    if (signedIn) {
      const restored = readView();
      const initial = entryView(restored);
      if (initial !== restored) history.replaceState(null, "", url(initial));
      pop();
    }
    window.addEventListener("popstate", pop);
    return () => {
      sequence.current++;
      controller.current?.abort();
      window.removeEventListener("popstate", pop);
    };
  }, [signedIn, refresh, canLeave, cache]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(
      () => notify(""),
      toast.includes("회수") ? 5500 : 2800,
    );
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    if (mode !== "app" || !data) return;
    const loadedYear = Number(today(new Date(data.updated)).slice(0, 4));
    const update = (calendarOnly = false) => {
      if (
        document.hidden ||
        lock.current ||
        hasDraft.current ||
        pending ||
        modal
      )
        return;
      const v = readView();
      const year = currentYear();
      if (
        data.year === loadedYear &&
        loadedYear < year &&
        lastRollover.current !== year &&
        followsCalendar(v)
      ) {
        // Avoid repeated reloads if the device clock is ahead of the server.
        lastRollover.current = year;
        // The new year might not have been opened when this page was loaded.
        // Re-query without a year or the previous December's month filter.
        const next = { path: v.path };
        history.replaceState(null, "", url(next));
        cache.clear();
        void refresh(next, "reload");
      } else if (!calendarOnly) {
        void refresh(v, "background");
      }
    };
    const resume = () => update();
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) resume();
    };
    // Check at the Seoul year boundary without polling the API. Schedule long
    // waits in chunks below the browser's signed 32-bit timeout limit.
    let timer: ReturnType<typeof setTimeout>;
    function watchYear() {
      const delay =
        Date.parse(loadedYear + 1 + "-01-01T00:00:00+09:00") - Date.now();
      if (delay > 0)
        timer = setTimeout(watchYear, Math.min(delay, 2_000_000_000));
      else update(true);
    }
    watchYear();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", restore);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("pageshow", restore);
    };
  }, [mode, data, refresh, pending, modal, cache]);
  async function run(f: () => Promise<unknown>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    fail("");
    try {
      await f();
    } catch (e) {
      if (e instanceof Problem && e.status === 401 && mode === "app") reset();
      fail(message(e));
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  async function save(
    command: object,
    reason?: string,
    requestId: string = crypto.randomUUID(),
    afterSave?: View,
  ) {
    const payload = { command, reason, requestId };
    const dest = afterSave ?? view;
    const endpoint = screenRequest(dest, data, true);
    const submit = () =>
      api<{
        result?: ChangeResult;
        state?: Dashboard;
        home?: boolean;
        signedOut?: boolean;
      }>(endpoint, payload);
    controller.current?.abort();
    const generation = ++sequence.current;
    let result;
    try {
      result = await submit();
    } catch (e) {
      if (e instanceof TypeError) result = await submit();
      else throw e;
    }
    channel.current?.postMessage("changed");
    if (generation !== sequence.current) return result.result ?? {};
    cache.invalidate();
    if (result.signedOut) {
      channel.current?.postMessage("session");
      reset();
      return {};
    }
    const next = result.home ? { path: "/" } : dest;
    if (afterSave || result.home) history.replaceState(null, "", url(next));
    if (result.state) display(next, result.state);
    else await reload(); // Compatibility with the previous function during rollback.
    notify("저장했습니다.");
    return result.result ?? {};
  }
  async function logout() {
    await api("logout", {});
    channel.current?.postMessage("session");
    reset();
  }
  async function login(name: string, password: string) {
    const res = await api<{ mustChange: boolean; state?: Dashboard }>(
      "login?screen=home",
      { name, password },
    );
    cache.clear();
    channel.current?.postMessage("session");
    if (res.mustChange) {
      reset("password");
      return;
    }
    history.replaceState(null, "", "/");
    if (res.state) display({ path: "/" }, res.state);
    else await refresh({ path: "/" });
  }
  if (mode === "loading")
    return (
      <div className="loading">
        <LoaderCircle className="animate-spin" />
        읽기표를 불러오고 있어요.
      </div>
    );
  if (mode === "error")
    return (
      <div className="loading">
        <p>{error}</p>
        <button className="btn" onClick={() => go("/")}>
          홈으로
        </button>
        <button className="link" onClick={() => void run(logout)}>
          로그아웃
        </button>
      </div>
    );
  if (!data)
    return (
      <main className="welcome">
        <div className="scenery">
          <Brand />
          <div className="verse">
            <h1>
              주의 말씀은 내 발에 등이요
              <br />내 길에 빛이니이다
            </h1>
            <p>시편 119편 105절</p>
          </div>
        </div>
        <div className="access">
          <div className="access-inner">
            <div className="bookmark">
              <BookOpen size={32} strokeWidth={1.7} />
            </div>
            <h2>
              {mode === "password" ? "새 비밀번호 설정" : "성경읽기 로그인"}
            </h2>
            <p>
              {mode === "password"
                ? "첫 로그인입니다. 사용할 비밀번호를 정해 주세요."
                : "구리교회 청년회에 등록된 이름으로 로그인하세요."}
            </p>
            <form
              key={mode}
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const v = Object.fromEntries(
                  new FormData(e.currentTarget),
                ) as Record<string, string>;
                void run(async () => {
                  if (mode === "password") {
                    await api("password", { old: v.password, next: v.next });
                    reset();
                    notify("비밀번호를 변경했습니다. 다시 로그인하세요.");
                  } else await login(v.name, v.password);
                });
              }}
            >
              {mode === "login" && (
                <label>
                  이름
                  <input
                    name="name"
                    required
                    autoComplete="username"
                    placeholder="이름을 입력하세요"
                    maxLength={60}
                  />
                </label>
              )}
              <Password
                current
                label={mode === "password" ? "임시 비밀번호" : "비밀번호"}
              />
              {mode === "password" && (
                <Password name="next" label="새 비밀번호" />
              )}
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
              {toast && <p role="status">{toast}</p>}
              <button className="btn tall" disabled={busy}>
                {busy ? (
                  <LoaderCircle className="animate-spin" />
                ) : mode === "password" ? (
                  "변경하기"
                ) : (
                  "로그인"
                )}
              </button>
            </form>
            {mode === "password" ? (
              <button className="link" onClick={() => void run(logout)}>
                로그아웃
              </button>
            ) : (
              <>
                <details>
                  <summary>비밀번호를 잊으셨나요?</summary>
                  <p>청년회 관리자에게 임시 비밀번호 발급을 요청해 주세요.</p>
                </details>
                {demo && (
                  <button
                    className="demo"
                    disabled={busy}
                    onClick={() =>
                      void run(() => login("김민재", "reading1234"))
                    }
                  >
                    예시 데이터로 둘러보기
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </main>
    );
  const me = data.me;
  const nav = routes.filter(
    ([p]) =>
      (p !== "/admin" || me.admin) &&
      (p !== "/departments" || me.admin || me.editor),
  );
  return (
    <Context.Provider
      value={{
        data,
        view,
        hasDraft,
        go,
        reload,
        open,
        busy,
        notify,
        save,
        run,
        logout,
      }}
    >
      <header>
        <div className="wrap top">
          <button onClick={() => go("/")}>
            <Brand />
          </button>
          <nav>
            {nav.map(([path, label, Icon]) => (
              <button
                key={path}
                onClick={() => go(path)}
                aria-current={
                  path === (pending ?? view).path ||
                  (path === "/me" && (pending ?? view).path === "/avatar") ||
                  (path === "/plans" &&
                    (pending ?? view).path === "/mission") ||
                  (path === "/departments" &&
                    (pending ?? view).path === "/comment-stats")
                    ? "page"
                    : undefined
                }
              >
                <Icon size={19} />
                {label}
              </button>
            ))}
          </nav>
          <div className="tools">
            {view.path !== "/avatar" && (
              <div className="year">
                <CalendarDays size={17} />
                <Select
                  aria-label="연도"
                  value={pending?.year ?? data.year}
                  onChange={(e) =>
                    go(view.path === "/mission" ? "/plans" : view.path, {
                      ...(view.path === "/comment-stats" ? view : {}),
                      year: Number(e.target.value),
                    })
                  }
                >
                  {data.years.map((y) => (
                    <option key={y.year} value={y.year}>
                      {y.year}년{y.closed ? " · 마감" : ""}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <button aria-label="내 프로필" onClick={() => go("/me")}>
              <Avatar who={me} size={37} />
            </button>
          </div>
        </div>
      </header>
      {pending && (
        <div className="wrap page pagePending" role="status">
          <div className="between">
            <strong>
              {pending.path === "/avatar"
                ? "아바타 꾸미기"
                : pending.path === "/mission"
                  ? "말씀 미션"
                  : pending.path === "/comment-stats"
                    ? "묵상 댓글 집계"
                    : (routes.find(([path]) => path === pending.path)?.[1] ??
                      "홈")}
            </strong>
            <span className="muted">불러오는 중</span>
          </div>
          <div aria-hidden="true" className="card pad">
            <i />
            <i />
            <i />
          </div>
          <div aria-hidden="true" className="card pad">
            <i />
            <i />
          </div>
        </div>
      )}
      <main
        hidden={!!pending}
        className="wrap page"
        key={
          view.path === "/comment-stats"
            ? [view.path, data.me.id, view.department].join(":")
            : view.path === "/reading" || view.path === "/mission"
              ? [view.path, data.me.id, data.owner.id, data.year].join(":")
              : [
                  view.path,
                  view.sheet,
                  view.department,
                  view.member,
                  view.chapter,
                  data.year,
                ].join(":")
        }
      >
        {error && (
          <div className="alert between" role="alert">
            {error}
            <button onClick={() => fail("")}>닫기</button>
          </div>
        )}
        {view.path === "/avatar" ? (
          <Wardrobe />
        ) : view.path === "/reading" ? (
          <Reading />
        ) : view.path === "/comment-stats" && (me.admin || me.editor) ? (
          <CommentStats />
        ) : view.path === "/mission" ? (
          <Mission />
        ) : view.path === "/plans" ? (
          <Plans />
        ) : view.path === "/rankings" ? (
          <Ranking />
        ) : view.path === "/departments" ? (
          <Departments />
        ) : view.path === "/me" ? (
          <Profile />
        ) : view.path === "/admin" && me.admin ? (
          <Admin />
        ) : (
          <Home />
        )}
        <footer>
          <span>구리교회 청년회</span>
          <button onClick={() => void run(reload)}>
            <RotateCw size={14} />
            {new Date(data.updated).toLocaleTimeString("ko-KR", {
              timeZone: "Asia/Seoul",
              hour: "2-digit",
              minute: "2-digit",
            })}{" "}
            기준
          </button>
        </footer>
      </main>
      {modal && <Dialog config={modal} />}
      {busy && !modal && (
        <div className="saving" role="status">
          <LoaderCircle size={18} className="animate-spin" />
          처리 중
        </div>
      )}
      {toast && (
        <div role="status" className="toast">
          <CheckCircle2 size={19} />
          {toast}
        </div>
      )}
    </Context.Provider>
  );
}
