import {
  youthSchema,
  youthSeed,
  readingRanges,
  readingRepeats,
  missionComments,
  avatarWardrobe,
  avatarRecovery,
  planSuperAdmins,
} from "./youth-schema";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { passwordHash, normalize, connection } from "../src/server/db";
import { books, currentYear, today } from "../src/domain/common";
export async function provision(
  url: string,
  adminName: string,
  pw: string,
  localPassword?: string,
  runtimePassword?: string,
) {
  const db = new Client(connection(url));
  await db.connect();
  try {
    await db.query("begin");
    const exists = (
      await db.query("select to_regclass('youth.members') as members")
    ).rows[0].members;
    if (!exists)
      await db.query(
        readFileSync(
          "supabase/migrations/20261221094823_youth_reading.sql",
          "utf8",
        ),
      );
    await db.query(
      readFileSync(
        "supabase/migrations/20261221103724_reading_reflections.sql",
        "utf8",
      ),
    );
    await db.query(
      readFileSync(
        "supabase/migrations/20261222131254_edge_runtime_role.sql",
        "utf8",
      ),
    );
    await db.query("set local search_path=youth,pg_catalog");
    if (
      !(
        await db.query(
          "select to_regclass('youth.member_reading_totals') as totals",
        )
      ).rows[0].totals
    )
      await db.query(
        readFileSync(
          "supabase/migrations/20261223015000_reading_totals.sql",
          "utf8",
        ),
      );
    if (
      !(await db.query("select to_regclass('youth.reading_plans') as plans"))
        .rows[0].plans
    )
      await db.query(youthSchema);
    if (
      !(
        await db.query(
          "select to_regclass('youth.reading_chapter_counts') as present",
        )
      ).rows[0].present
    )
      await db.query(readingRanges);
    await db.query(readingRepeats);
    if (
      !(
        await db.query(
          "select to_regclass('youth.mission_comments') as comments",
        )
      ).rows[0].comments
    )
      await db.query(missionComments);
    await db.query(avatarWardrobe);
    await db.query(avatarRecovery);
    await db.query(planSuperAdmins);
    await db.query(youthSeed);
    if (localPassword || runtimePassword) {
      const secret = localPassword ?? runtimePassword;
      const ddl = (
        await db.query(
          "select format('alter role youth_app login password %L', $1::text) as cmd",
          [secret],
        )
      ).rows[0].cmd;
      await db.query(ddl);
    }
    if (!(await db.query("select 1 from bible_books limit 1")).rowCount) {
      for (const b of books)
        await db.query("insert into bible_books values($1,$2,$3,$4)", [
          b.id,
          b.code,
          b.name,
          b.size,
        ]);
      await db.query(
        "insert into bible_chapters select id,generate_series(1,size) from bible_books",
      );
    }
    if (!(await db.query("select 1 from members limit 1")).rowCount) {
      const y = localPassword ? currentYear() : 2027;
      await db.query(
        "insert into reading_years(year) values($1) on conflict do nothing",
        [y],
      );
      const depts = localPassword
        ? (await db.query("select id from departments order by name")).rows.map(
            (d) => d.id as string,
          )
        : [];
      const names = [
        normalize(adminName),
        ...(localPassword
          ? [
              "이은혜",
              "정하늘",
              "박지훈",
              "윤서연",
              "김준호",
              "한지유",
              "최지우",
              "이하은",
              "강도윤",
              "조수민",
              "오민서",
              "김시온",
              "이유진",
              "최현준",
              "박지민",
            ]
          : []),
      ];
      const totals = [
        426, 619, 388, 233, 507, 344, 521, 321, 349, 0, 399, 91, 65, 170, 274,
        0,
      ];
      for (const [i, name] of names.entries()) {
        const dept = depts[i === 9 ? 1 : i % 3] ?? null;
        const id = (
          await db.query(
            "insert into members(name,login_name,password_hash,must_change,admin,department_id) values($1,$1,$2,$3,$4,$5) returning id",
            [name, await passwordHash(pw), !localPassword, i === 0, dept],
          )
        ).rows[0].id;
        if (i === 0)
          await db.query(
            "insert into youth.super_admins(member_id) values($1)",
            [id],
          );
        if (localPassword && i >= 1 && i <= 3)
          await db.query("insert into department_editors values($1,$2,$2)", [
            dept,
            id,
          ]);
        await db.query(
          "insert into member_reading_years(member_id,year,ranking_department_id) values($1,$2,$3)",
          [id, y, dept],
        );
        const sheet = (
          await db.query(
            "insert into reading_sheets(member_id,year,name) values($1,$2,$3) returning id",
            [id, y, "성경 일독"],
          )
        ).rows[0].id;
        if (y !== 2027) {
          await db.query(
            "insert into member_reading_years(member_id,year,ranking_department_id) values($1,2027,$2)",
            [id, dept],
          );
          await db.query(
            "insert into reading_sheets(member_id,year,name) values($1,2027,'성경 일독')",
            [id],
          );
        }
        if (localPassword && totals[i]) {
          await db.query(
            `insert into reading_events(sheet_id,year,book_id,chapter,end_chapter,read_date,recorded_by)
 select $1,$2,book_id,min(chapter),max(chapter),read_day,$5 from (
 select book_id,chapter,greatest(make_date($2,1,1),$3::date-(($4-n)/4)::int) as read_day
 from (select *,row_number() over(order by (book_id between 40 and 43) desc,book_id,chapter) n from bible_chapters) b where n<=$4
 ) q group by read_day,book_id order by read_day,book_id`,
            [sheet, y, today(), totals[i], id],
          );
        }
      }
    }
    await db.query("commit");
  } finally {
    await db.end();
  }
}
