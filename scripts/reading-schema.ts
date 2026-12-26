import { readFileSync } from "node:fs";

export const readingRanges = readFileSync(
  "supabase/migrations/20261226043242_reading_ranges.sql",
  "utf8",
);

export const readingRepeats = readFileSync(
  "supabase/migrations/20261226052204_reading_repeats.sql",
  "utf8",
);
