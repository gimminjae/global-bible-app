import { z } from "zod";
import {
  balance,
  RANDOM_COST,
  netPoints,
  type Look,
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

const choice = (options: readonly unknown[]) =>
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

export const randomAvatar = z
  .object({
    type: z.literal("randomAvatar"),
    version: saveAvatar.shape.version,
    expectedCost: z.literal(RANDOM_COST),
  })
  .strict();

// Only the actor's wallet includes fees. Use the original price of each roll
// from the append-only, target-indexed log, even if pricing changes later.
export const walletSql = (actor: "c.actor" | "$1::uuid") => `(
  select json_build_object(
    'chapters',coalesce((select sum(total) from member_reading_totals where member_id=${actor}),0),
    'comments',(select count(*) from mission_comments where author_id=${actor}),
    'spent',coalesce(sum(p.cost),0),
    'randomSpent',(select coalesce(sum((detail->>'randomCost')::int),0) from audit_logs where target=${actor} and action='아바타 랜덤'),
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

async function currentWallet(
  db: Db,
  actor: string,
  version: Wallet["version"],
) {
  await lockWallet(db, actor);
  const { wallet } = await db.one<{ wallet: Wallet }>(
    `select ${walletSql("$1::uuid")} as wallet`,
    [actor],
  );
  check(
    wallet.version === version,
    "다른 곳에서 아바타가 변경됐습니다. 새로고침 후 다시 확인해 주세요.",
    409,
  );
  return wallet;
}

function randomLook(owned: string[]): Look {
  const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];
  const index = (list: string[]) => Math.floor(Math.random() * list.length);
  const unlocked = (id: string, price: number) => !price || owned.includes(id);
  const costumes = Object.keys(outfits) as Outfit[];
  const accessories = Object.keys(props) as Prop[];
  return {
    hair: pick(
      hairs.flatMap((item, i) => (unlocked(item.id, item.price) ? [i] : [])),
    ),
    expression: pick(
      expressions.flatMap((item, i) =>
        unlocked(item.id, item.price) ? [i] : [],
      ),
    ),
    skin: index(skinTones),
    glasses: Math.random() < 0.4,
    hairColor: index(hairColors),
    background: pick([
      ...backgrounds.map((_, i) => i),
      ...scenes.filter((s) => unlocked(s.id, s.price)).map((s) => s.index),
    ]),
    outfit: pick(costumes.filter((id) => unlocked(id, outfits[id].price))),
    prop: pick(accessories.filter((id) => unlocked(id, props[id].price))),
  };
}

export async function rollAvatar(
  db: Db,
  actor: string,
  c: z.infer<typeof randomAvatar>,
) {
  const wallet = await currentWallet(db, actor, c.version);
  const available = balance(wallet);
  check(
    available >= RANDOM_COST,
    "랜덤 꾸미기에 필요한 포인트가 부족합니다.",
    409,
  );
  const preview = randomLook(wallet.owned);
  // Keep the preview in the idempotent mutation response, never in the public profile.
  await db.all(
    `insert into audit_logs(actor,target,action,detail) values($1,$1,'아바타 랜덤',$2)`,
    [actor, { randomCost: RANDOM_COST, balance: available - RANDOM_COST }],
  );
  return { preview, spent: RANDOM_COST };
}

export async function updateAvatar(
  db: Db,
  actor: string,
  c: z.infer<typeof saveAvatar>,
) {
  const wallet = await currentWallet(db, actor, c.version);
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
  ...[...scenes, ...hairs, ...expressions].map(
    (item) => [item.id, item.name] as const,
  ),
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
  let short = -netPoints(wallet);
  if (short <= 0 || wallet.spent === 0) return {};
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
    recovered.length > 0 && wallet.look,
    "포인트 정산에 실패했습니다. 다시 시도해 주세요.",
    409,
  );
  const ids = recovered.map((item) => item.id);
  const look = { ...wallet.look };
  if (ids.includes(look.outfit)) look.outfit = initialLook.outfit;
  if (ids.includes(look.prop)) look.prop = initialLook.prop;
  if (ids.includes(hairs[look.hair].id)) look.hair = initialLook.hair;
  if (ids.includes(expressions[look.expression].id))
    look.expression = initialLook.expression;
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
        balance: Math.max(0, -short),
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
