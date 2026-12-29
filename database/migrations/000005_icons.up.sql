ALTER TABLE sites
    ADD COLUMN icon bytea,
    ADD COLUMN icon_type text NOT NULL DEFAULT '',
    ADD COLUMN icon_checked_at timestamptz;
