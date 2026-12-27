import { z } from "zod";
import {
  balance,
  purchases,
  outfits,
  props,
  hairs,
  expressions,
  skinTones,
  hairColors,
  backgrounds,
  scenes,
  sceneFor,
  initialLook,
  type RecoveredItem,
  type Wallet,
  type Outfit,
  type Prop,
} from "../domain/avatar";
import { check, type Db } from "./db";

const choice = (options: string[]) =>
  z
    .int()
    .min(0)
    .max(options.length - 1);
export const saveAvatar = z
  .object({
    type: z.literal("saveAvatar"),
    version: z.uuid().nullable(),
    expectedCost: z.int().nonnegative(),
    visible: z.boolean(),
    look: z
      .object({
        outfit: z.enum(Object.keys(outfits) as Outfit[]),
        prop: z.enum(Object.keys(props) as Prop[]),
        hair: choice(hairs),
        skin: choice(skinTones),
        hairColor: choice(hairColors),
        expression: choice(expressions),
        background: z
          .int()
          .nonnegative()
          .refine((n) => n < backgrounds.length || !!sceneFor(n)),
        glasses: z.boolean(),
      })
      .strict(),
  })
  .strict();

// Only the authenticated member's dashboard receives a wallet. Lifetime net
// totals include repeat readings and exclude deleted comments without a second ledger.
export const walletSql = (actor: "c.actor" | "$1::uuid") => `(
  select json_build_object(
    'chapters',coalesce((select sum(total) from member_reading_totals where member_id=${actor}),0),
    'comments',(select count(*) from mission_comments where author_id=${actor}),
    'spent',coalesce(sum(p.cost),0),
    'owned',coalesce(json_agg(p.item_id order by p.item_id) filter(where p.item_id is not null),'[]'::json),
    'look',a.look,'visible',coalesce(a.visible,true),'version',a.version
  ) from (select ${actor} as viewer) v
    left join member_avatars a on a.member_id=v.viewer
    left join avatar_purchases p on p.member_id=v.viewer and p.revoked_at is null
    group by a.member_id
)`;

// Both purchases and negative adjustments lock the same wallet before reading
// its balance. Use a separate statement for the fresh READ COMMITTED snapshot.
async function lockWallet(db: Db, member: string) {
  await db.all(
    "select pg_advisory_xact_lock(hashtextextended($1::uuid::text,734211))",
    [member],
  );
}

export async function updateAvatar(
  db: Db,
  actor: string,
  c: z.infer<typeof saveAvatar>,
) {
  await lockWallet(db, actor);
  const { wallet } = await db.one<{ wallet: Wallet }>(
    `select ${walletSql("$1::uuid")} as wallet`,
    [actor],
  );
  check(
    wallet.version === c.version,
    "다른 곳에서 아바타가 변경됐습니다. 새로고침 후 다시 확인해 주세요.",
    409,
  );
  const fresh = purchases(c.look, wallet.owned);
  const cost = fresh.reduce((sum, item) => sum + item.price, 0);
  check(
    cost === c.expectedCost,
    "구매 금액이 변경됐습니다. 새로고침 후 다시 확인해 주세요.",
    409,
  );
  check(!cost || balance(wallet) >= cost, "보유 포인트가 부족합니다.", 409);
  await db.all(
    `with bought as (
    insert into avatar_purchases(member_id,item_id,cost)
    select $1::uuid,id,price from jsonb_to_recordset($2::jsonb) i(id text, price int)
    on conflict(member_id,item_id) do update set cost=excluded.cost,purchased_at=now(),revoked_at=null
    where avatar_purchases.revoked_at is not null
  ) insert into member_avatars(member_id,look,visible) values ($1,$3,$4)
  on conflict(member_id) do update set look=excluded.look,visible=excluded.visible,
    updated_at=now(),version=gen_random_uuid()`,
    [actor, JSON.stringify(fresh), c.look, c.visible],
  );
  return { spent: cost };
}

const names = new Map<string, string>([
  ...Object.entries(outfits).map(([id, item]) => [id, item.name] as const),
  ...Object.entries(props).map(([id, item]) => [id, item.name] as const),
  ...scenes.map((item) => [item.id, item.name] as const),
]);

// Called after the whole reading batch or comment deletion, inside its transaction.
// The random order and the original prices both come from active purchases.
export async function reconcileWallet(
  db: Db,
  member: string,
  actor: string,
  mutationId: string,
) {
  await lockWallet(db, member);
  const { wallet } = await db.one<{ wallet: Wallet }>(
    `select ${walletSql("$1::uuid")} as wallet`,
    [member],
  );
  let short = -balance(wallet);
  if (short <= 0) return {};
  const candidates = await db.all<{ item_id: string; cost: number }>(
    "select item_id,cost from avatar_purchases where member_id=$1 and revoked_at is null and cost>0 order by random()",
    [member],
  );
  const recovered: RecoveredItem[] = [];
  for (const { item_id, cost } of candidates) {
    recovered.push({ id: item_id, cost, name: names.get(item_id) ?? item_id });
    short -= cost;
    if (short <= 0) break;
  }
  check(
    short <= 0 && wallet.look,
    "포인트 정산에 실패했습니다. 다시 시도해 주세요.",
    409,
  );
  const ids = recovered.map((item) => item.id);
  const look = { ...wallet.look };
  if (ids.includes(look.outfit)) look.outfit = initialLook.outfit;
  if (ids.includes(look.prop)) look.prop = initialLook.prop;
  const scene = sceneFor(look.background);
  if (scene && ids.includes(scene.id)) look.background = initialLook.background;
  const rows = await db.all(
    `with revoked as (
      update avatar_purchases set revoked_at=now() where member_id=$1 and item_id=any($2::text[]) and revoked_at is null returning item_id
    ), changed as (
      update member_avatars set look=$3,version=gen_random_uuid(),updated_at=now() where member_id=$1 returning member_id
    ), logged as (
      insert into audit_logs(actor,target,action,detail) select $4,member_id,'아바타 회수',$5::jsonb from changed
    ) select item_id from revoked`,
    [
      member,
      ids,
      look,
      actor,
      {
        mutationId,
        revokedItems: recovered.map((item) => item.name),
        restoredPoints: recovered.reduce((sum, item) => sum + item.cost, 0),
        balance: -short,
      },
    ],
  );
  check(
    rows.length === ids.length,
    "보유 목록이 변경되었습니다. 다시 시도해 주세요.",
    409,
  );
  return { recovered };
}
