import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const dbPath = path.resolve(process.cwd(), process.env.SQLITE_DB_PATH || './data/codeloop.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    bio TEXT NOT NULL DEFAULT 'Computer Science student exploring algorithms and systems.',
    default_language TEXT NOT NULL DEFAULT 'python',
    font_size INTEGER NOT NULL DEFAULT 14,
    tab_size INTEGER NOT NULL DEFAULT 2,
    word_wrap INTEGER NOT NULL DEFAULT 1,
    minimap INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS programs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    language TEXT NOT NULL,
    code TEXT NOT NULL,
    stdin TEXT NOT NULL DEFAULT '',
    last_compile_status TEXT NOT NULL DEFAULT 'untested',
    last_output TEXT NOT NULL DEFAULT '',
    last_score INTEGER,
    last_debug_report TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS program_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    program_id INTEGER NOT NULL,
    version_number INTEGER NOT NULL,
    code TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT 'Saved revision',
    score INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (program_id) REFERENCES programs(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS executions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    program_id INTEGER,
    language TEXT NOT NULL,
    status TEXT NOT NULL,
    error_count INTEGER NOT NULL DEFAULT 0,
    score INTEGER,
    execution_time_ms INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS practice_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    item_type TEXT NOT NULL,
    item_id TEXT NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 1,
    completed_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, item_type, item_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS login_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    ip_address TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Safe idempotent column migrations for existing databases
const userColumns = new Set(
  (db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name)
);
if (!userColumns.has('last_login_at')) {
  db.exec('ALTER TABLE users ADD COLUMN last_login_at TEXT');
}
if (!userColumns.has('login_count')) {
  db.exec('ALTER TABLE users ADD COLUMN login_count INTEGER NOT NULL DEFAULT 1');
}
if (!userColumns.has('is_demo')) {
  db.exec('ALTER TABLE users ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0');
}
if (!userColumns.has('demo_runs_used')) {
  db.exec('ALTER TABLE users ADD COLUMN demo_runs_used INTEGER NOT NULL DEFAULT 0');
}

const executionColumns = new Set(
  (db.prepare('PRAGMA table_info(executions)').all() as { name: string }[]).map((c) => c.name)
);
if (!executionColumns.has('stage')) {
  db.exec("ALTER TABLE executions ADD COLUMN stage TEXT NOT NULL DEFAULT 'runtime'");
}
if (!executionColumns.has('code')) {
  db.exec("ALTER TABLE executions ADD COLUMN code TEXT NOT NULL DEFAULT ''");
}
if (!executionColumns.has('stdin')) {
  db.exec("ALTER TABLE executions ADD COLUMN stdin TEXT NOT NULL DEFAULT ''");
}
if (!executionColumns.has('stdout')) {
  db.exec("ALTER TABLE executions ADD COLUMN stdout TEXT NOT NULL DEFAULT ''");
}
if (!executionColumns.has('stderr')) {
  db.exec("ALTER TABLE executions ADD COLUMN stderr TEXT NOT NULL DEFAULT ''");
}

export function recordLoginEvent(params: {
  userId: number;
  eventType: 'register' | 'login' | 'demo';
  ipAddress: string;
  userAgent: string;
}): void {
  const safeIp = params.ipAddress.slice(0, 64);
  const safeUa = params.userAgent.slice(0, 240);
  db.prepare(
    `INSERT INTO login_events (user_id, event_type, ip_address, user_agent) VALUES (?, ?, ?, ?)`
  ).run(params.userId, params.eventType, safeIp, safeUa);

  if (params.eventType === 'login') {
    db.prepare(
      `UPDATE users SET last_login_at = datetime('now'), login_count = COALESCE(login_count, 0) + 1 WHERE id = ?`
    ).run(params.userId);
  } else {
    db.prepare(
      `UPDATE users SET last_login_at = datetime('now'), login_count = COALESCE(login_count, 1) WHERE id = ?`
    ).run(params.userId);
  }
}

export interface DbUserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  bio: string;
  default_language: string;
  font_size: number;
  tab_size: number;
  word_wrap: number;
  minimap: number;
  created_at: string;
  last_login_at?: string | null;
  login_count?: number;
  is_demo?: number;
  demo_runs_used?: number;
}

export const DEMO_CODE_LIMIT = 2;

export function mapUserRow(row: DbUserRow) {
  const isDemo = Boolean(row.is_demo) || row.email.endsWith('@codeloop.student');
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    bio: row.bio,
    defaultLanguage: row.default_language as 'c' | 'cpp' | 'python' | 'java' | 'javascript',
    fontSize: row.font_size,
    tabSize: row.tab_size,
    wordWrap: Boolean(row.word_wrap),
    minimap: Boolean(row.minimap),
    createdAt: row.created_at,
    isDemo,
    demoRunsUsed: isDemo ? Number(row.demo_runs_used ?? 0) : 0,
    demoLimit: DEMO_CODE_LIMIT,
  };
}

export function seedStarterWorkspaceForUser(userId: number) {
  const existing = db.prepare('SELECT COUNT(*) as count FROM programs WHERE user_id = ?').get(userId) as { count: number };
  if (existing.count > 0) return;

  const insertProgram = db.prepare(`
    INSERT INTO programs (user_id, title, language, code, stdin, last_compile_status, last_output, last_score, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?), datetime('now', ?))
  `);
  const insertVersion = db.prepare(`
    INSERT INTO program_versions (program_id, version_number, code, note, score, created_at)
    VALUES (?, ?, ?, ?, ?, datetime('now', ?))
  `);
  const insertExec = db.prepare(`
    INSERT INTO executions (user_id, program_id, language, status, error_count, score, execution_time_ms, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', ?))
  `);

  const p1CodeV1 = `def binary_search(nums, target):
    for i in range(len(nums)):
        if nums[i] == target:
            return i
    return -1

arr = list(map(int, input().split()))
target = int(input())
print(binary_search(arr, target))
`;

  const p1CodeV2 = `def binary_search(nums, target):
    left, right = 0, len(nums) - 1
    while left <= right:
        mid = left + (right - left) // 2
        if nums[mid] == target:
            return mid
        elif nums[mid] < target:
            left = mid + 1
        else:
            right = mid - 1
    return -1

arr = list(map(int, input().split()))
target = int(input())
print(binary_search(arr, target))
`;

  const r1 = insertProgram.run(
    userId,
    'Binary Search in Sorted Array',
    'python',
    p1CodeV2,
    '2 5 8 12 16 23 38 56\n23',
    'passed',
    '5\n',
    92,
    '-3 days',
    '-1 days'
  );
  const p1Id = Number(r1.lastInsertRowid);
  insertVersion.run(p1Id, 1, p1CodeV1, 'Initial linear scan draft', 68, '-3 days');
  insertVersion.run(p1Id, 2, p1CodeV2, 'Optimized to O(log n) binary search', 92, '-1 days');
  insertExec.run(userId, p1Id, 'python', 'passed', 0, 68, 34, '-3 days');
  insertExec.run(userId, p1Id, 'python', 'passed', 0, 92, 26, '-1 days');

  const p2Code = `#include <stdio.h>

int factorial(int n) {
    if (n <= 1) return 1;
    return n * factorial(n - 1);
}

int main() {
    int n = 0;
    if (scanf("%d", &n) != 1) return 0;
    printf("%d\\n", factorial(n));
    return 0;
}
`;
  const r2 = insertProgram.run(
    userId,
    'Recursive Factorial (C)',
    'c',
    p2Code,
    '6',
    'passed',
    '720\n',
    86,
    '-2 days',
    '-2 days'
  );
  const p2Id = Number(r2.lastInsertRowid);
  insertVersion.run(p2Id, 1, p2Code, 'Verified GCC build and run', 86, '-2 days');
  insertExec.run(userId, p2Id, 'c', 'failed', 1, null, 18, '-2 days');
  insertExec.run(userId, p2Id, 'c', 'passed', 0, 86, 12, '-2 days');

  const p3Code = `#include <iostream>
#include <vector>
#include <unordered_map>
using namespace std;

int main() {
    int n, target;
    if (!(cin >> n >> target)) return 0;
    vector<int> nums(n);
    for (int i = 0; i < n; i++) cin >> nums[i];

    unordered_map<int, int> seen;
    for (int i = 0; i < n; i++) {
        int complement = target - nums[i];
        if (seen.count(complement)) {
            cout << seen[complement] << " " << i << "\\n";
            return 0;
        }
        seen[nums[i]] = i;
    }
    cout << "-1 -1\\n";
    return 0;
}
`;
  const r3 = insertProgram.run(
    userId,
    'Two Sum Hash Map (C++)',
    'cpp',
    p3Code,
    '4 9\n2 7 11 15',
    'passed',
    '0 1\n',
    95,
    '-1 days',
    '0 days'
  );
  const p3Id = Number(r3.lastInsertRowid);
  insertVersion.run(p3Id, 1, p3Code, 'O(n) unordered_map implementation', 95, '0 days');
  insertExec.run(userId, p3Id, 'cpp', 'passed', 0, 95, 14, '0 days');
}
