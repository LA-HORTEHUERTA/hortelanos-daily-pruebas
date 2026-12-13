-- Follower polls (e.g. the boss of dailies 5 and 6). Created only by the admin script
-- (npm run admin:poll-create), never by a public endpoint.
-- One vote per device: a device id is a weak identity, so results are a guide, not a count.
CREATE TABLE IF NOT EXISTS polls (
  id TEXT PRIMARY KEY NOT NULL,
  question TEXT NOT NULL,
  options TEXT NOT NULL,           -- JSON array of 2..8 strings
  opens_at TEXT NOT NULL,          -- ISO-8601 UTC
  closes_at TEXT NOT NULL,         -- ISO-8601 UTC; voting closes on its own at this time
  CHECK (length(id) BETWEEN 1 AND 40),
  CHECK (length(question) BETWEEN 1 AND 200),
  CHECK (closes_at > opens_at)
);

CREATE INDEX IF NOT EXISTS idx_polls_window ON polls (opens_at, closes_at);

CREATE TABLE IF NOT EXISTS votes (
  poll_id TEXT NOT NULL,
  option_index INTEGER NOT NULL,
  device_id TEXT NOT NULL,
  voted_at TEXT NOT NULL,
  PRIMARY KEY (poll_id, device_id),
  CHECK (option_index >= 0),
  CHECK (length(device_id) BETWEEN 8 AND 64)
);

CREATE INDEX IF NOT EXISTS idx_votes_poll_option ON votes (poll_id, option_index);
