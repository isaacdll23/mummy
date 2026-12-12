import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
} from "node:crypto";
export function open(dir: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(dir, "mummy.db"));
  db.exec(
    "PRAGMA journal_mode=WAL;PRAGMA busy_timeout=5000;PRAGMA foreign_keys=ON;PRAGMA synchronous=FULL",
  );
  const one = <T = any>(sql: string, ...params: SQLInputValue[]) =>
    db.prepare(sql).get(...params) as T | undefined;
  const all = <T = any>(sql: string, ...params: SQLInputValue[]) =>
    db.prepare(sql).all(...params) as T[];
  const run = (sql: string, ...params: SQLInputValue[]) =>
    db.prepare(sql).run(...params);
  function tx<T>(fn: () => T) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const v = fn();
      db.exec("COMMIT");
      return v;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  tx(() => {
    const v = one("pragma user_version").user_version;
    if (v > 2) throw Error("Database created by a newer version");
    if (!v)
      db.exec(`
 CREATE TABLE settings(id INTEGER PRIMARY KEY CHECK(id=1), password TEXT,paused INTEGER DEFAULT 0,revision INTEGER DEFAULT 1);
 INSERT INTO settings(id) VALUES(1);
 CREATE TABLE sessions(hash TEXT PRIMARY KEY,expires INTEGER);
 CREATE TABLE profiles(id INTEGER PRIMARY KEY,name TEXT,instructions TEXT,threshold TEXT,cap INTEGER);
 INSERT INTO profiles VALUES(1,'Pragmatic','Prioritize correctness and regressions. Give concrete examples. Leave formatting to CI.','medium',5);
 CREATE TABLE providers(id INTEGER PRIMARY KEY,name TEXT,kind TEXT,model TEXT,endpoint TEXT,tested INTEGER,key TEXT);
 CREATE TABLE repositories(id INTEGER PRIMARY KEY,installation INTEGER,name TEXT,branch TEXT,enabled INTEGER DEFAULT 0,profile INTEGER REFERENCES profiles,provider INTEGER REFERENCES providers,mode TEXT DEFAULT 'comment',paths TEXT DEFAULT '');
 CREATE TABLE deliveries(id TEXT PRIMARY KEY,created INTEGER);
 CREATE TABLE reviews(id INTEGER PRIMARY KEY AUTOINCREMENT,repo INTEGER REFERENCES repositories,pr INTEGER,sha TEXT,base TEXT,revision INTEGER,created INTEGER,due INTEGER,state TEXT DEFAULT 'queued',verdict TEXT DEFAULT 'unknown',action TEXT DEFAULT 'pending',reason TEXT DEFAULT '',summary TEXT DEFAULT '',findings TEXT DEFAULT '[]',attempt INTEGER DEFAULT 0,lease TEXT,expires INTEGER,intent TEXT,remote TEXT,deadline INTEGER,parent INTEGER);
 CREATE INDEX due ON reviews(state,due);
 CREATE INDEX history ON reviews(repo,pr,id);
 PRAGMA user_version=1;`);
    if (v < 2)
      db.exec(`
 ALTER TABLE repositories ADD COLUMN revision INTEGER DEFAULT 1;
 ALTER TABLE reviews ADD COLUMN snapshot TEXT DEFAULT '{}';
 ALTER TABLE reviews ADD COLUMN usage INTEGER;
 ALTER TABLE reviews ADD COLUMN coverage INTEGER;
 PRAGMA user_version=2;`);
  });
  return { db, one, all, run, tx };
}
export type Store = ReturnType<typeof open>;
export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex");
export function vault(secret: string) {
  if (!/^[0-9a-f]{64}$/i.test(secret))
    throw Error("MUMMY_SECRET requires 64 hex characters");
  const key = Buffer.from(secret, "hex");
  return {
    seal(value: string, id: string) {
      const iv = randomBytes(12),
        c = createCipheriv("aes-256-gcm", key, iv);
      c.setAAD(Buffer.from(id));
      return Buffer.concat([
        iv,
        c.update(value, "utf8"),
        c.final(),
        c.getAuthTag(),
      ]).toString("base64");
    },
    read(value: string, id: string) {
      const b = Buffer.from(value, "base64"),
        c = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
      c.setAAD(Buffer.from(id));
      c.setAuthTag(b.subarray(-16));
      return Buffer.concat([c.update(b.subarray(12, -16)), c.final()]).toString(
        "utf8",
      );
    },
  };
}
