ALTER TABLE articles ADD COLUMN fetched_at timestamptz NOT NULL DEFAULT now();
