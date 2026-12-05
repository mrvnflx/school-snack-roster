PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('admin', 'parent')),
  full_name TEXT,
  phone TEXT UNIQUE,
  email TEXT UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sections (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS holidays (
  id TEXT PRIMARY KEY,
  academic_year TEXT NOT NULL,
  date TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS blackout_days (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  reason TEXT,
  section_id TEXT REFERENCES sections(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS menus (
  id TEXT PRIMARY KEY,
  section_id TEXT UNIQUE REFERENCES sections(id),
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS menu_items (
  id TEXT PRIMARY KEY,
  menu_id TEXT NOT NULL REFERENCES menus(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS children (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  section_id TEXT NOT NULL REFERENCES sections(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS parent_children (
  parent_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  PRIMARY KEY (parent_id, child_id)
);

CREATE TABLE IF NOT EXISTS schedules (
  id TEXT PRIMARY KEY,
  section_id TEXT NOT NULL REFERENCES sections(id),
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  generated_at TEXT NOT NULL,
  UNIQUE (section_id, year, month)
);

CREATE TABLE IF NOT EXISTS slots (
  id TEXT PRIMARY KEY,
  schedule_id TEXT NOT NULL REFERENCES schedules(id) ON DELETE CASCADE,
  section_id TEXT NOT NULL REFERENCES sections(id),
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open', 'filled', 'skipped')),
  child_id TEXT REFERENCES children(id),
  parent_id TEXT REFERENCES profiles(id),
  menu_item_id TEXT REFERENCES menu_items(id),
  signed_up_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS slots_schedule_id ON slots (schedule_id);
CREATE INDEX IF NOT EXISTS slots_section_date ON slots (section_id, date);
CREATE INDEX IF NOT EXISTS slots_parent_id ON slots (parent_id);

CREATE TABLE IF NOT EXISTS swap_requests (
  id TEXT PRIMARY KEY,
  from_slot_id TEXT NOT NULL REFERENCES slots(id),
  to_slot_id TEXT NOT NULL REFERENCES slots(id),
  requester_parent_id TEXT NOT NULL REFERENCES profiles(id),
  target_parent_id TEXT NOT NULL REFERENCES profiles(id),
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  created_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE INDEX IF NOT EXISTS swap_requests_target ON swap_requests (target_parent_id, status);

CREATE TABLE IF NOT EXISTS notifications_log (
  id TEXT PRIMARY KEY,
  parent_id TEXT NOT NULL REFERENCES profiles(id),
  section_id TEXT REFERENCES sections(id),
  type TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  sent INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS notifications_parent ON notifications_log (parent_id, created_at);

-- Magic-link tokens for the mock email login. One-time use, expires after 15 minutes.
CREATE TABLE IF NOT EXISTS magic_tokens (
  token TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS magic_tokens_expires_at ON magic_tokens (expires_at);