-- Imported feeds arrive read: their backlog was not read here, so it stays out of the stats.
ALTER TABLE sites ADD COLUMN read_on_first_fetch boolean NOT NULL DEFAULT false;
ALTER TABLE articles ADD COLUMN auto_read boolean NOT NULL DEFAULT false;
