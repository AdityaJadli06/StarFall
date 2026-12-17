CREATE TABLE pilots (
 id TEXT PRIMARY KEY,
 username TEXT NOT NULL COLLATE NOCASE UNIQUE,
 name TEXT NOT NULL,
 hash TEXT NOT NULL UNIQUE,
 rating INTEGER NOT NULL DEFAULT 1000,
 gear TEXT NOT NULL DEFAULT '[0,6,8]',
 sid TEXT NOT NULL,
 seen INTEGER NOT NULL DEFAULT 0,
 packet TEXT NOT NULL DEFAULT '[]'
);
--> statement-breakpoint
CREATE INDEX pilots_online ON pilots (seen);
--> statement-breakpoint
CREATE TABLE universe (
 id INTEGER PRIMARY KEY,
 revision INTEGER NOT NULL,
 writer TEXT NOT NULL,
 snapshot TEXT NOT NULL
);
