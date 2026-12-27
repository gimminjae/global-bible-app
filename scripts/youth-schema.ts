import { readFileSync } from "node:fs";
import schedule from "../src/domain/2027.json";

// Source: 2027 청년회 성경읽기표.xlsx / 읽기표. Never overwrite an edited plan on setup.
export const youthSchema = readFileSync(
  "supabase/migrations/20261224080000_youth_program.sql",
  "utf8",
);
export const youthSeed = `
insert into youth.reading_years(year) values(2027) on conflict do nothing;
insert into youth.reading_plans(year,title,days) values
 (2027,'2027 청년회 성경 1독','${JSON.stringify(schedule).replaceAll('],"2027', '],\n"2027')}'::jsonb)
on conflict do nothing;`;

export const readingRanges = readFileSync(
  "supabase/migrations/20261226043242_reading_ranges.sql",
  "utf8",
);

export const readingRepeats = readFileSync(
  "supabase/migrations/20261226052204_reading_repeats.sql",
  "utf8",
);

export const missionComments = readFileSync(
  "supabase/migrations/20261227072924_mission_comments.sql",
  "utf8",
);

export const avatarWardrobe = readFileSync(
  "supabase/migrations/20261227081055_avatar_wardrobe.sql",
  "utf8",
);

export const planSuperAdmins = readFileSync(
  "supabase/migrations/20261227204325_plan_super_admins.sql",
  "utf8",
);

export const avatarRecovery = readFileSync(
  "supabase/migrations/20261227215507_avatar_recovery.sql",
  "utf8",
);
