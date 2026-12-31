-- One household. Amounts are whole paise. `version` is the household revision at the last change to that row.
CREATE TABLE meta (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL,
  start_month TEXT NOT NULL,
  start_balance TEXT NOT NULL
);

CREATE TABLE expenses (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  amount INTEGER NOT NULL CHECK (typeof(amount) = 'integer' AND amount > 0),
  fund TEXT NOT NULL CHECK (fund IN ('emergency', 'entertainment', 'family', 'other')),
  note TEXT NOT NULL,
  paid_by TEXT NOT NULL CHECK (paid_by IN ('jinesh', 'keerthi')),
  date TEXT NOT NULL,
  version INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  changed_by TEXT NOT NULL,
  changed_at TEXT NOT NULL
);

CREATE TABLE moves (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  amount INTEGER NOT NULL CHECK (typeof(amount) = 'integer' AND amount > 0),
  from_fund TEXT NOT NULL,
  to_fund TEXT NOT NULL CHECK (to_fund <> from_fund),
  month TEXT NOT NULL,
  version INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  changed_by TEXT NOT NULL,
  changed_at TEXT NOT NULL
);

CREATE TABLE plans (
  from_month TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  version INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  changed_by TEXT NOT NULL,
  changed_at TEXT NOT NULL
);

-- Every accepted change once. A repeated id is a retry, so it is never applied twice.
-- `guard` is NULL when the row changed since the person saw it, which stops the whole transaction.
CREATE TABLE ops (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  item TEXT NOT NULL,
  person TEXT NOT NULL,
  at TEXT NOT NULL,
  version INTEGER NOT NULL,
  guard INTEGER NOT NULL
);
