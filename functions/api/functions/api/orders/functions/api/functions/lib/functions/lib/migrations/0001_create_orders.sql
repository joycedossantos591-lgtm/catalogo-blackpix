
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  client_request_id TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  items_json TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  status TEXT NOT NULL CHECK (status IN ('creating', 'pending', 'paid', 'expired', 'cancelled', 'failed')),
  deposit_id TEXT UNIQUE,
  pix_code TEXT,
  expires_at TEXT,
  paid_at TEXT,
  retry_after_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  received_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS blackpix_usage (
  minute_window INTEGER PRIMARY KEY,
  calls INTEGER NOT NULL CHECK (calls BETWEEN 1 AND 110)
);
