import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const path = process.env.DATABASE_URL || `${import.meta.dir}/../data/app.db`;
mkdirSync(dirname(path), { recursive: true });

export const db = new Database(path, { create: true });
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS groups (
    id TEXT PRIMARY KEY,               -- the group link; knowing it = being in the group
    receipt_id TEXT NOT NULL UNIQUE,   -- separate read-only link for lecturers
    title TEXT NOT NULL,
    course TEXT NOT NULL DEFAULT '',
    due_date TEXT,
    brief TEXT NOT NULL DEFAULT '',
    brief_file_id TEXT,
    brief_file_name TEXT,
    summary TEXT NOT NULL DEFAULT '',
    rev INTEGER NOT NULL DEFAULT 1,    -- bumped on every change so clients can poll cheaply
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    phase TEXT NOT NULL DEFAULT '',
    points INTEGER NOT NULL DEFAULT 2,
    status TEXT NOT NULL DEFAULT 'open',  -- open | done
    assignee_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
    position INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'manual', -- ai | manual
    created_at INTEGER NOT NULL,
    done_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS evidence (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
    kind TEXT NOT NULL,                   -- link | file | note
    url TEXT,
    file_id TEXT,
    file_name TEXT,
    note TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  -- Only files that finished uploading through the app are ever served back.
  CREATE TABLE IF NOT EXISTS files (
    file_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_members_group ON members(group_id);
  CREATE INDEX IF NOT EXISTS idx_tasks_group ON tasks(group_id);
  CREATE INDEX IF NOT EXISTS idx_evidence_task ON evidence(task_id);
  CREATE INDEX IF NOT EXISTS idx_activity_group ON activity(group_id, id);
`);

// Members who leave are kept (with left_at set) so their finished work stays on the receipt.
if (!db.query<{ name: string }, []>('PRAGMA table_info(members)').all().some((c) => c.name === 'left_at')) {
  db.exec('ALTER TABLE members ADD COLUMN left_at INTEGER');
}

// Demo groups from "Try a sample assignment" are flagged so the board can show a guide and old ones can be cleared.
if (!db.query<{ name: string }, []>('PRAGMA table_info(groups)').all().some((c) => c.name === 'is_sample')) {
  db.exec('ALTER TABLE groups ADD COLUMN is_sample INTEGER NOT NULL DEFAULT 0');
}
