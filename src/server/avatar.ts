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
        background: choice(backgrounds),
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
    left join avatar_purchases p on p.member_id=v.viewer
    group by a.member_id
)`;

export async function updateAvatar(
  db: Db,
  actor: string,
  c: z.infer<typeof saveAvatar>,
) {
  // Serialize different requests from the same member, including their first purchase.
  await db.all(
    "select pg_advisory_xact_lock(hashtextextended($1::text,734211))",
    [actor],
  );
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
  ) insert into member_avatars(member_id,look,visible) values ($1,$3,$4)
  on conflict(member_id) do update set look=excluded.look,visible=excluded.visible,
    updated_at=now(),version=gen_random_uuid()`,
    [actor, JSON.stringify(fresh), c.look, c.visible],
  );
  return { spent: cost };
}
