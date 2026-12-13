-- Move an @ to a new PC with a one-time code (POST /identity/transfer/start|claim).
-- Only the SHA-256 of the code is stored; the code itself is shown once to the old PC.
-- A `used` row also tells the old device that its @ moved away (error identity_transferred).
CREATE TABLE IF NOT EXISTS identity_transfers (
  code_hash TEXT PRIMARY KEY NOT NULL,
  from_device TEXT NOT NULL,
  instagram TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  claimed_by TEXT,
  claimed_at TEXT,
  CHECK (status IN ('pending', 'used', 'expired')),
  CHECK (length(from_device) BETWEEN 8 AND 64),
  CHECK (length(instagram) BETWEEN 1 AND 30)
);

CREATE INDEX IF NOT EXISTS idx_transfers_from_device ON identity_transfers (from_device);
