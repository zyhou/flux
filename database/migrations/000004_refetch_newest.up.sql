-- Until now only the first 100 entries of a feed were kept, the oldest ones for feeds listed oldest
-- first. What the next fetch adds is backlog, not news: it arrives read.
UPDATE sites SET read_on_first_fetch = true;
