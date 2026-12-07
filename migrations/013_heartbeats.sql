-- Running cycles and tasks refresh a heartbeat every minute. Recovery treats work as abandoned only when its
-- heartbeat is old (and it is not running in this process), so slow work is never failed and dead work is never left "working".
ALTER TABLE cycles ADD COLUMN heartbeat_at TEXT;
ALTER TABLE tasks ADD COLUMN heartbeat_at TEXT;
