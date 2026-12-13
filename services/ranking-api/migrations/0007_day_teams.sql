-- Community Pokémon stats. The daily team comes from the seed, so every winner of a
-- (game, day) plays the same six Pokémon: store the TEAM once per day, not per player.
-- `species` = JSON array of the 6 species ids, sorted. `reports` counts how many new wins
-- sent that exact team; the stats use the most reported one per day (one forged client
-- cannot change it). No device id, no IP.
CREATE TABLE IF NOT EXISTS day_teams (
  game_id TEXT NOT NULL,
  play_date TEXT NOT NULL,
  species TEXT NOT NULL,
  reports INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (game_id, play_date, species),
  CHECK (length(game_id) BETWEEN 1 AND 32),
  CHECK (length(play_date) = 10),
  CHECK (reports >= 1)
);
