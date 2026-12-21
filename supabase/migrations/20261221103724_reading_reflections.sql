-- A reread can have its own reflection, even on the same day and sheet.
alter table youth.reading_events
  add column if not exists reflection text
  check (char_length(reflection) between 1 and 2000);
