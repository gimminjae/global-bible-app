import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { Client } from "pg";
import { mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import {
  readingRanges,
  readingRepeats,
  avatarRecovery,
  planSuperAdmins,
} from "../scripts/youth-schema";

test("기존 저장 단위와 묵상을 유지하며 연속 구간만 압축한다", async (t) => {
  const password = randomBytes(24).toString("hex");
  const pg = new EmbeddedPostgres({
    databaseDir: join(mkdtempSync(join(tmpdir(), "guri-upgrade-")), "db"),
    user: "postgres",
    password,
    port: 54386,
    persistent: false,
    postgresFlags: ["-h", "127.0.0.1"],
    authMethod: "scram-sha-256",
    onLog: () => {},
    autoRehydrateSymlinks: true,
  });
  await pg.initialise();
  await pg.start();
  const db = new Client({
    host: "127.0.0.1",
    user: "postgres",
    password,
    database: "postgres",
    port: 54386,
  });
  t.after(async () => {
    await db.end();
    await pg.stop();
  });
  await db.connect();
  const file = (name: string) =>
    readFileSync("supabase/sql-editor/" + name + ".sql", "utf8");
  // Reconstruct a pre-upgrade installation with the same books and triggers.
  const setup = file("new-project");
  assert.ok(setup.includes(readingRanges));
  await db.query(
    setup
      .replace(avatarRecovery, "")
      .replace(planSuperAdmins, "")
      .replace(readingRanges, "")
      .replace(readingRepeats, ""),
  );
  await db.query(file("add-reading-totals"));
  await db.query(file("avatar-wardrobe"));
  await db.query(file("avatar-wardrobe"));
  await db.query(`
    set search_path=youth,pg_catalog;
    insert into reading_years(year) values(2025);
    insert into members(name,login_name,password_hash,department_id)
      select '테스트','테스트','unused',id from departments limit 1;
    insert into member_reading_years(member_id,year,ranking_department_id)
      select id,2025,department_id from members;
    insert into reading_sheets(member_id,year,name) select id,2025,'기본' from members;
    insert into mutation_requests(actor,request_id,payload_hash)
      select id,gen_random_uuid(),'first' from members;
    insert into reading_events(sheet_id,year,recorded_by,book_id,chapter,read_date,reflection,mutation_id,item_index)
      select s.id,2025,s.member_id,1,n,'2025-01-03',case when n=6 then '다른 묵상' else '묵상' end,r.id,n
      from reading_sheets s cross join mutation_requests r cross join unnest(array[1,2,3,5,6,7,8]) n;
    insert into reading_events(sheet_id,year,recorded_by,book_id,chapter,read_date,reflection)
      select id,2025,member_id,1,9,'2025-01-03','묵상' from reading_sheets;
    update reading_events set voided_at=now(),voided_by=recorded_by,reflection=null where chapter=7;`);
  await t.test(
    "기존 구매를 유지하고 회수 SQL을 다시 실행해도 유효하다",
    async () => {
      await db.query(
        "insert into avatar_purchases(member_id,item_id,cost) select id,'david',5 from members",
      );
      await db.query(file("avatar-recovery"));
      await db.query(file("avatar-recovery"));
      assert.deepEqual(
        (await db.query("select item_id,cost,revoked_at from avatar_purchases"))
          .rows,
        [{ item_id: "david", cost: 5, revoked_at: null }],
      );
    },
  );
  await t.test(
    "기존 단독 관리자만 최초 지정하고 앱 역할은 슈퍼 권한을 바꿀 수 없다",
    async () => {
      await db.query("update members set admin=true");
      await db.query(file("plan-super-admins"));
      assert.equal(
        (await db.query("select member_id from super_admins")).rowCount,
        1,
      );
      await db.query(
        "insert into members(name,login_name,password_hash,admin) values('관리자2','관리자2','unused',true)",
      );
      await db.query(file("plan-super-admins"));
      await db.query("set role youth_app");
      try {
        assert.deepEqual(
          (
            await db.query(
              "select name from members join super_admins on members.id=member_id",
            )
          ).rows,
          [{ name: "테스트" }],
        );
        await assert.rejects(
          db.query(
            "insert into super_admins select id from members where admin and name='관리자2'",
          ),
          { code: "42501" },
        );
        await assert.rejects(db.query("delete from super_admins"), {
          code: "42501",
        });
      } finally {
        await db.query("reset role");
      }
    },
  );
  const totals = async () =>
    (
      await db.query(`
    select t.count,t.total,d.total as dept,r.total as monthly
    from member_reading_totals t cross join department_reading_totals d cross join monthly_readers r
    where r.period='2025-01-01'`)
    ).rows;
  const before = await totals();
  assert.deepEqual(before, [{ count: 7, total: 7, dept: 7, monthly: 7 }]);
  await db.query(file("reading-ranges"));
  await db.query(file("reading-repeats"));
  await db.query(file("reading-repeats"));
  assert.deepEqual(
    (
      await db.query(
        "select chapter,end_chapter,reflection from reading_events where voided_at is null order by chapter",
      )
    ).rows,
    [
      [1, 3, "묵상"],
      [5, 5, "묵상"],
      [6, 6, "다른 묵상"],
      [8, 8, "묵상"],
      [9, 9, "묵상"],
    ].map(([chapter, end_chapter, reflection]) => ({
      chapter,
      end_chapter,
      reflection,
    })),
  );
  assert.deepEqual(await totals(), before);
  await db.query(file("add-reading-totals"));
  assert.deepEqual(await totals(), before);
  assert.equal(
    (
      await db.query(
        "select count(*)::int as n from reading_events where voided_at is not null",
      )
    ).rows[0].n,
    1,
  );
});
