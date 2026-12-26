import EmbeddedPostgres from "embedded-postgres";
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { provision } from "./provision";
import { transaction } from "../src/server/db";
import { dashboard } from "../src/server/dashboard";
import { login, authenticate, changePassword } from "../src/server/auth";
import assert from "node:assert/strict";
const year = 2025;
const secret = randomBytes(24).toString("hex");
const pg = new EmbeddedPostgres({
  databaseDir: join(mkdtempSync(join(tmpdir(), "guri-perf-")), "data"),
  user: "postgres",
  password: secret,
  authMethod: "scram-sha-256",
  port: 54383,
  persistent: false,
  postgresFlags: ["-h", "127.0.0.1"],
  autoRehydrateSymlinks: true,
  onLog: () => {},
});
const url = (role: string) =>
  "postgresql://" + role + ":" + secret + "@127.0.0.1:54383/postgres";
await pg.initialise();
await pg.start();
try {
  await provision(url("postgres"), "성능시험", secret, undefined, secret);
  process.env.NEXT_PUBLIC_DATABASE_URL = url("youth_app");
  await transaction(async (db) => {
    await db.all(
      "insert into reading_years(year) values($1) on conflict do nothing",
      [year],
    );
    await db.all(
      `insert into members(name,login_name,password_hash) select '회원'||n,'회원'||n,'unused' from generate_series(1,299)n`,
    );
    await db.all(`with d as (select id,row_number() over(order by name) n from departments),m as (select id,row_number() over(order by name) n from members)
 update members set department_id=d.id from d,m where members.id=m.id and (m.n-1)%3+1=d.n`);
    await db.all(
      `insert into member_reading_years(member_id,year,ranking_department_id) select id,$1,department_id from members on conflict(member_id,year) do update set ranking_department_id=excluded.ranking_department_id`,
      [year],
    );
    await db.all(
      `insert into reading_sheets(member_id,year,name) select id,$1,'기본' from members where not exists(select from reading_sheets where year=$1 and member_id=members.id)`,
      [year],
    );
    await db.all(
      `insert into reading_events(sheet_id,year,book_id,chapter,end_chapter,read_date,recorded_by) select s.id,s.year,c.id,1,c.size,$1,s.member_id from reading_sheets s cross join bible_books c cross join generate_series(1,3) where s.year=$2`,
      [year + "-01-01", year],
    );
  });
  const initial = await transaction((db) =>
    login(db, "성능시험", secret, null),
  );
  const pw = randomBytes(32).toString("hex");
  await transaction(async (db) =>
    changePassword(
      db,
      await authenticate(db, initial.token!, true),
      secret,
      pw,
    ),
  );
  const { token } = await transaction((db) => login(db, "성능시험", pw, null));
  const start = performance.now();
  const d = await transaction(
    async (db) =>
      dashboard(
        db,
        await authenticate(db, token!),
        new URLSearchParams("year=" + year + "&month=1"),
      ),
    true,
  );
  const ms = Math.round(performance.now() - start);
  assert.equal(d.teams.length, 3);
  assert.equal(d.members.length, 300);
  assert.equal(d.ownerStats.rounds, 3);
  assert.equal(
    d.teams.reduce((n, t) => n + t.total, 0),
    1070100,
  );
  assert.ok(d.teams.every((t) => t.rank === 1 && t.total === 356700));
  console.log({
    chapters: 1070100,
    ranges: 300 * 66 * 3,
    ms,
    members: d.members.length,
    teams: d.teams.length,
  });
} finally {
  await (
    globalThis as typeof globalThis & {
      youthPool?: { end: () => Promise<void> };
    }
  ).youthPool?.end();
  await pg.stop();
}
