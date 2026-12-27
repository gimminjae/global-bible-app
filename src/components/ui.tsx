import type { Look, RecoveredItem } from "@/domain/avatar";
import { AvatarArt } from "./avatar-art";
import {
  type ReactNode,
  createContext,
  memo,
  useContext,
  useRef,
  useEffect,
  useState,
} from "react";
import {
  ChevronDown,
  ChevronRight,
  X,
  Camera,
  Eye,
  EyeOff,
  Check,
  PenLine,
  LoaderCircle,
} from "lucide-react";
import type { Dashboard } from "@/domain/common";
export type View = {
  path: string;
  year?: number;
  month?: number;
  day?: string;
  member?: string;
  sheet?: string;
  draft?: string;
  list?: boolean;
  department?: string;
  page?: number;
  chapter?: number;
  book?: number;
  all?: string;
  logPage?: number;
};
export type Fields = Record<string, string>;
export type ModalData = {
  title: string;
  content: ReactNode;
  label?: string;
  danger?: boolean;
  onSubmit?: (fields: Fields) => Promise<unknown>;
  reason?: boolean;
};
export type ChangeResult = {
  id?: string;
  recovered?: RecoveredItem[];
  preview?: Look;
};
export type AppContext = {
  data: Dashboard;
  view: View;
  hasDraft: React.RefObject<{
    owner: string;
    year: number;
    me: string;
    path: string;
  } | null>;
  go: (path: string, opts?: Partial<View>) => void;
  reload: () => Promise<void>;
  open: (v: ModalData | null) => void;
  busy: boolean;
  notify: (msg: string) => void;
  save: (
    command: object,
    reason?: string,
    requestId?: string,
    afterSave?: View,
  ) => Promise<ChangeResult>;
  run: (f: () => Promise<unknown>) => Promise<void>;
  logout: () => Promise<void>;
};
export const Context = createContext<AppContext | null>(null);
export const useApp = () => useContext(Context)!;
export class Problem extends Error {
  constructor(
    public status: number,
    msg: string,
  ) {
    super(msg);
  }
}
export async function api<T = Record<string, never>>(
  action: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch("/api/" + action, {
    signal,
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const payload = await res
    .json()
    .catch(() => ({ error: "서버 응답을 확인할 수 없습니다." }));
  if (!res.ok)
    throw new Problem(
      res.status,
      payload.error || "요청을 처리하지 못했습니다.",
    );
  return payload;
}
export const message = (e: unknown) =>
  e instanceof Problem ? e.message : "연결에 실패했습니다. 다시 시도해 주세요.";
export function Brand() {
  return (
    <div className="brand">
      <img src="/icon.svg" alt="" width={38} height={38} />
      <span>
        구리청년 <strong>성경읽기</strong>
      </span>
    </div>
  );
}
export function Select({
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="select">
      <select {...props}>{children}</select>
      <ChevronDown size={16} />
    </span>
  );
}
export function Password({
  label = "비밀번호",
  name = "password",
  current = false,
}: {
  label?: string;
  name?: string;
  current?: boolean;
}) {
  const [show, set] = useState(false);
  return (
    <label>
      {label}
      <span className="pw">
        <input
          required
          name={name}
          type={show ? "text" : "password"}
          placeholder={
            current ? "비밀번호를 입력하세요" : "8자 이상 입력하세요"
          }
          minLength={current ? 1 : 8}
          maxLength={128}
          autoComplete={current ? "current-password" : "new-password"}
        />
        <button
          type="button"
          className="icon"
          aria-label={show ? "비밀번호 숨기기" : "비밀번호 보기"}
          onClick={() => set(!show)}
        >
          {show ? <EyeOff /> : <Eye />}
        </button>
      </span>
    </label>
  );
}
export function Reflection({ text }: { text: string | null }) {
  return text ? (
    <div className="reflection">
      <b>
        <PenLine size={15} />
        비공개 묵상
      </b>
      <span>{text}</span>
    </div>
  ) : null;
}
export function Dialog({ config }: { config: ModalData }) {
  const { open, busy } = useApp();
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState(""),
    [sending, setSending] = useState(false);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy && !sending) open(null);
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy && !sending) open(null);
      }}
    >
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (sending || busy) return;
          const fields = Object.fromEntries(
            new FormData(e.currentTarget),
          ) as Fields;
          setError("");
          setSending(true);
          try {
            await config.onSubmit?.(fields);
            open(null);
          } catch (err) {
            setError(message(err));
          } finally {
            setSending(false);
          }
        }}
      >
        <div className="between">
          <h2 id="modal-title">{config.title}</h2>
          <button
            className="icon"
            type="button"
            disabled={busy || sending}
            aria-label="닫기"
            onClick={() => open(null)}
          >
            <X />
          </button>
        </div>
        {config.content}
        {config.reason && (
          <label>
            수정 사유
            <input
              name="reason"
              required
              maxLength={300}
              placeholder="변경하는 이유를 남겨 주세요"
            />
          </label>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button
          className={config.danger ? "btn danger" : "btn"}
          disabled={busy || sending}
        >
          {sending ? (
            <LoaderCircle className="animate-spin" />
          ) : (
            config.label || "저장"
          )}
        </button>
      </form>
    </dialog>
  );
}
// Keep long member lists and comment threads stable while typing or filtering.
const ProfileArt = memo(AvatarArt);
export function Avatar({
  who,
  size = 40,
}: {
  who: {
    name: string;
    photo?: string | null;
    preferPhoto?: boolean;
    color?: string;
    avatar?: Look | null;
  };
  size?: number;
}) {
  const color =
    who.color ||
    ["#357c70", "#966541", "#4c6bac", "#976387"][who.name.charCodeAt(0) % 4];
  return (
    <span
      aria-hidden="true"
      className="avatar"
      style={{
        width: size,
        height: size,
        color,
        background: color + "16",
        fontSize: size * 0.38,
      }}
    >
      {who.avatar && !who.preferPhoto ? (
        <ProfileArt look={who.avatar} compact={size <= 52} />
      ) : who.photo ? (
        <img alt="" src={"/api/photo?id=" + who.photo} />
      ) : (
        who.name[0]
      )}
    </span>
  );
}
export function Photo({
  who,
  dept = null,
}: {
  who: {
    name: string;
    photo: string | null;
    avatar?: Look | null;
    preferPhoto?: boolean;
  };
  dept?: string | null;
}) {
  const { reload, run, busy, notify } = useApp();
  return (
    <label className={dept ? "photo" : "photo listrow profileUpload"}>
      {dept ? (
        <>
          <Avatar who={who} size={76} />
          <span className="photoBadge">
            <Camera size={16} />
          </span>
        </>
      ) : (
        <>
          <Camera size={18} />
          <span className="grow">
            <b>프로필 사진 {who.photo ? "변경" : "등록"}</b>
            {who.photo && !who.preferPhoto && who.avatar && (
              <small>
                사진을 표시하려면 아바타 꾸미기에서 ‘프로필에 사용’을 꺼 주세요.
              </small>
            )}
          </span>
          {who.photo && (
            <Avatar who={{ name: who.name, photo: who.photo }} size={36} />
          )}
          <ChevronRight size={18} />
        </>
      )}
      <input
        className="sr-only"
        disabled={busy}
        aria-label="사진 변경"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          void run(async () => {
            const p = await api<{ id: string; url: string }>("presign", {
              department: dept,
              size: file.size,
              mime: file.type,
            });
            const r = await fetch(p.url, {
              method: "PUT",
              headers: { "Content-Type": file.type },
              body: file,
            });
            if (!r.ok)
              throw new Problem(r.status, "사진 업로드에 실패했습니다.");
            await api("complete", { id: p.id });
            await reload();
            notify("사진이 변경되었습니다.");
          });
        }}
      />
    </label>
  );
}
export function Bar({ value, color }: { value: number; color?: string }) {
  return (
    <div
      className="bar"
      role="progressbar"
      aria-label="진행률"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div style={{ width: value + "%", background: color }} />
    </div>
  );
}
export function Title({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="between heading">
      <h1>{title}</h1>
      {children}
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function Toggle({
  name,
  checked,
  children,
}: {
  name: string;
  checked?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="toggle">
      <input type="checkbox" name={name} defaultChecked={checked} />
      <span>
        <Check size={16} />
      </span>
      {children}
    </label>
  );
}
