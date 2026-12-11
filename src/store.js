import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const dbPath = process.env.DATABASE_PATH || './data/instagram.sqlite';
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY CHECK (id = 1), ig_user_id TEXT NOT NULL, username TEXT,
  account_type TEXT, access_token_enc TEXT NOT NULL, token_expires_at INTEGER,
  connected_at INTEGER NOT NULL
);
`);

function key() {
  const hex = process.env.TOKEN_ENCRYPTION_KEY || '';
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error('TOKEN_ENCRYPTION_KEY must be exactly 64 hex characters.');
  return Buffer.from(hex, 'hex');
}
export function encrypt(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map(x => x.toString('base64')).join('.');
}
export function decrypt(value) {
  const [ivB, tagB, dataB] = value.split('.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(ivB, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(dataB, 'base64')), decipher.final()]).toString('utf8');
}
export function saveState(state) {
  db.prepare('INSERT INTO oauth_states(state,created_at) VALUES(?,?)').run(state, Date.now());
}
export function consumeState(state) {
  const row = db.prepare('SELECT state,created_at FROM oauth_states WHERE state=?').get(state);
  db.prepare('DELETE FROM oauth_states WHERE state=?').run(state);
  return !!row && Date.now() - row.created_at < 10 * 60 * 1000;
}
export function saveAccount(a) {
  db.prepare(`INSERT INTO accounts(id,ig_user_id,username,account_type,access_token_enc,token_expires_at,connected_at)
  VALUES(1,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET ig_user_id=excluded.ig_user_id, username=excluded.username,
  account_type=excluded.account_type, access_token_enc=excluded.access_token_enc,
  token_expires_at=excluded.token_expires_at, connected_at=excluded.connected_at`)
    .run(a.ig_user_id, a.username || null, a.account_type || null, encrypt(a.access_token), a.token_expires_at || null, Date.now());
}
export function getAccount() {
  const a = db.prepare('SELECT * FROM accounts WHERE id=1').get();
  if (!a) return null;
  return { ...a, access_token: decrypt(a.access_token_enc) };
}
export function disconnect() { db.prepare('DELETE FROM accounts WHERE id=1').run(); }
