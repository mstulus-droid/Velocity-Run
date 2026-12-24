-- Race of the day: runs handed out, the board, and the salt that scrambles addresses for one day.
CREATE TABLE runs (id TEXT PRIMARY KEY, day TEXT NOT NULL, started INTEGER NOT NULL, who TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0);
CREATE INDEX runs_who ON runs (who, started);
CREATE INDEX runs_started ON runs (started);
CREATE TABLE scores (day TEXT NOT NULL, player TEXT NOT NULL, name TEXT NOT NULL, ms INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (day, player));
CREATE INDEX scores_top ON scores (day, ms, at);
CREATE TABLE days (day TEXT PRIMARY KEY, salt TEXT NOT NULL);
