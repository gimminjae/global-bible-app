import { randomBytes } from "node:crypto";
import { verify } from "@node-rs/argon2";
import { check, Db, digest, normalize, passwordHash } from "./db";
import type { Member, Person } from "../domain/common";
import { starterLook } from "../domain/avatar";

// Only a missing wardrobe row gets a starter. A hidden look stays private.
export const profiles =
  "(members m left join member_avatars av on av.member_id=m.id)";
export const publicAvatar = `case when av.visible then av.look end avatar,
  case when av.member_id is null then hashtext(m.id::text) end avatar_seed`;

// Keep the seed server-side, including on comments where member IDs are private.
export function withAvatar<
  T extends Pick<Person, "avatar"> & { photo?: string | null },
>({ avatar_seed, ...profile }: T & { avatar_seed?: number | null }) {
  if (avatar_seed == null) return profile;
  return {
    ...profile,
    avatar: starterLook(avatar_seed),
    // A pre-existing photo still wins on screens allowed to show it.
    ...(profile.photo ? { preferPhoto: true } : {}),
  };
}
export const personFields = `${publicAvatar},m.id,m.name,m.department_id,m.admin,m.active,
 exists(select 1 from department_editors e where e.member_id=m.id and e.department_id=m.department_id) editor,
 (select id from image_assets i where i.member_id=m.id and status='ready') photo`;
export const memberFields =
  personFields +
  `,m.login_name,m.must_change,
 (m.admin and exists(select 1 from super_admins sa where sa.member_id=m.id)) super_admin`;
export const canEdit = (me: Member, dept: string | null) =>
  me.admin || !!(dept && me.editor && me.department_id === dept);
export function allowOwner(
  me: Member,
  owner: { id: string; department_id: string | null; active: boolean },
) {
  check(
    me.id === owner.id ||
      me.admin ||
      (owner.active && canEdit(me, owner.department_id)),
  );
}
export function allowWrite(me: Member, owner: { id: string }) {
  check(
    me.id === owner.id || me.admin,
    "다른 회원의 읽기표는 열람만 가능합니다.",
  );
}
export async function authenticate(db: Db, token: string, changing = false) {
  const me = await db.first<Member>(
    `select ${memberFields} from ${profiles} join sessions s on s.member_id=m.id where s.token_hash=$1 and expires_at>now() and m.active`,
    [digest(token)],
  );
  check(me, "다시 로그인해 주세요.", 401);
  check(changing || !me.must_change, "먼저 비밀번호를 변경해 주세요.", 428);
  return withAvatar(me);
}
const dummy = passwordHash(randomBytes(24).toString("hex"));
export async function login(
  db: Db,
  name: string,
  password: string,
  ip: string | null,
) {
  const user = normalize(name);
  await db.all(
    "with expired as (delete from sessions where expires_at <= now()) delete from login_attempts where expires_at <= now()",
  );
  const key = digest("user:" + user);
  for (const k of ip ? [key, digest("ip:" + ip)] : [key]) {
    const limit = await db.one<{ attempts: number }>(
      `insert into login_attempts values($1,1,now()+interval '10 minutes') on conflict(key) do update set attempts=login_attempts.attempts+1 returning attempts`,
      [k],
    );
    if (limit.attempts > (k === key ? 10 : 100))
      return { error: "잠시 후 다시 시도해 주세요.", status: 429 } as const;
  }
  const u = await db.first<{
    id: string;
    password_hash: string;
    must_change: boolean;
  }>(
    "select id,password_hash,must_change from members where active and login_name=$1",
    [user],
  );
  if (!(await verify(u?.password_hash ?? (await dummy), password)) || !u)
    return {
      error: "이름 또는 비밀번호를 확인해 주세요.",
      status: 401,
    } as const;
  const token = randomBytes(32).toString("base64url");
  await db.all(
    "with cleared as (delete from login_attempts where key=$3) insert into sessions values($1,$2,now()+interval '7 days')",
    [digest(token), u.id, key],
  );
  return { token, mustChange: u.must_change } as const;
}
export async function changePassword(
  db: Db,
  me: Member,
  old: string,
  next: string,
) {
  const row = await db.one<{ password_hash: string }>(
    "select password_hash from members where id=$1 for update",
    [me.id],
  );
  check(
    await verify(row.password_hash, old),
    "현재 비밀번호를 확인해 주세요.",
    400,
  );
  check(next !== old, "새 비밀번호를 다르게 입력해 주세요.", 400);
  await db.all(
    "update members set password_hash=$1,must_change=false where id=$2",
    [await passwordHash(next), me.id],
  );
  await db.all("delete from sessions where member_id=$1", [me.id]);
}
