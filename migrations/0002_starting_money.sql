-- Who last set the starting money, and at which revision. 0 means nobody has since the record began.
-- Amounts and the month stay in start_month and start_balance, as they were.
ALTER TABLE meta ADD COLUMN start_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE meta ADD COLUMN start_set INTEGER NOT NULL DEFAULT 0;
ALTER TABLE meta ADD COLUMN start_by TEXT;
ALTER TABLE meta ADD COLUMN start_at TEXT;
