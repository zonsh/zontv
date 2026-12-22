import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { config } from './config.ts'

/*
 * What ZonTV's accounts are kept in (accounts.ts): one SQLite file only the server's user may
 * read, and beside it the key the Jellyfin keys in it are sealed with. docs/accounts.md says what
 * that protects from and what not.
 */

let db: DatabaseSync | undefined

export async function accountsDb(): Promise<DatabaseSync> {
  if (db) return db
  const { DatabaseSync } = await import('node:sqlite')
  // Another call may have opened it meanwhile.
  if (db) return db
  mkdirSync(dirname(config.accountsFile), { recursive: true })
  // Made for its owner alone before anything is in it; SQLite gives the files beside it the same rights.
  if (!existsSync(config.accountsFile)) closeSync(openSync(config.accountsFile, 'a', 0o600))
  chmodSync(config.accountsFile, 0o600)
  const opened = new DatabaseSync(config.accountsFile)
  opened.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA secure_delete = ON;
    -- A person: the same id as their Jellyfin user. \`pin\` is slow-hashed; \`pin_was\` is the hash the
    -- older apps share (core's pinHash) that it was made from, to notice a PIN they changed.
    CREATE TABLE IF NOT EXISTS people (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      admin INTEGER NOT NULL DEFAULT 0,
      picture TEXT,
      pin TEXT,
      pin_was TEXT,
      seen INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created INTEGER NOT NULL,
      used INTEGER NOT NULL
    );
    -- A device may hold more than one key: two tabs that moved in at the same moment.
    CREATE TABLE IF NOT EXISTS device_keys (
      key_hash TEXT PRIMARY KEY,
      device TEXT NOT NULL,
      created INTEGER NOT NULL
    );
    -- Who is signed in on which device: their Jellyfin key for it (sealed), and wrong PINs there.
    CREATE TABLE IF NOT EXISTS links (
      device TEXT NOT NULL,
      person TEXT NOT NULL,
      jellyfin TEXT NOT NULL,
      jellyfin_hash TEXT NOT NULL UNIQUE,
      created INTEGER NOT NULL,
      used INTEGER NOT NULL,
      pin_fails INTEGER NOT NULL DEFAULT 0,
      pin_locks INTEGER NOT NULL DEFAULT 0,
      pin_wait_until INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (device, person)
    );
    -- A profile opened on a device: what the app sends with every request.
    CREATE TABLE IF NOT EXISTS grants (
      key_hash TEXT PRIMARY KEY,
      device TEXT NOT NULL,
      person TEXT NOT NULL,
      created INTEGER NOT NULL,
      used INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS grants_link ON grants (device, person);
    -- Jellyfin keys of sign-ins ended here that Jellyfin hasn't been told of yet.
    CREATE TABLE IF NOT EXISTS ended (
      jellyfin_hash TEXT PRIMARY KEY,
      jellyfin TEXT NOT NULL,
      at INTEGER NOT NULL
    );
  `)
  db = opened
  return db
}

/** All of it, or none of it. */
export function together<T>(d: DatabaseSync, work: () => T): T {
  d.exec('BEGIN IMMEDIATE')
  try {
    const done = work()
    d.exec('COMMIT')
    return done
  } catch (err) {
    d.exec('ROLLBACK')
    throw err
  }
}

/* ── Keys ─────────────────────────────────────────────────────────────────────────────────── */

export const DEVICE_PREFIX = 'ztvd_'
export const PROFILE_PREFIX = 'ztv_'

/** A key as it is kept. 256 random bits need no slow hash, and looking one up by its hash tells nothing by its timing. */
export const hashOf = (key: string) => createHash('sha256').update(key).digest('hex')
export const newKey = (prefix: string) => prefix + randomBytes(32).toString('base64url')
export const newDeviceId = () => randomBytes(12).toString('hex')

let sealKey: Buffer | undefined
/** The key Jellyfin's keys are sealed with: made once, readable by the server alone. */
function sealing(): Buffer {
  if (sealKey) return sealKey
  const file = `${config.accountsFile}.key`
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, randomBytes(32).toString('base64'), { mode: 0o600, flag: 'wx' })
  }
  const key = Buffer.from(readFileSync(file, 'utf8').trim(), 'base64')
  if (key.length !== 32) throw new Error(`${file} isn't a key`)
  return (sealKey = key)
}

/** Sealed for one place (`where`): moved to another row, it doesn't open. */
export function seal(text: string, where: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', sealing(), iv).setAAD(Buffer.from(where))
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString('base64')).join('.')
}

/** What was sealed, or undefined where it can't be opened (another sealing key: that sign-in is over). */
export function unseal(sealed: string, where: string): string | undefined {
  const [iv, tag, body] = sealed.split('.').map((p) => Buffer.from(p, 'base64'))
  if (iv?.length !== 12 || tag?.length !== 16 || !body) return undefined
  const key = sealing()
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(where)).setAuthTag(tag)
    return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8')
  } catch {
    return undefined
  }
}

/* ── PINs ─────────────────────────────────────────────────────────────────────────────────── */

const slow = (pin: string, salt: Buffer) => new Promise<Buffer>((ok, fail) => scrypt(pin, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 << 20 }, (err, hash) => (err ? fail(err) : ok(hash))))

/** A PIN's slow hash (scrypt, salted): `salt$hash`. */
export async function slowPin(pin: string): Promise<string> {
  const salt = randomBytes(16)
  return `${salt.toString('base64')}$${(await slow(pin, salt)).toString('base64')}`
}

export async function pinMatches(stored: string, pin: string): Promise<boolean> {
  const [salt, hash] = stored.split('$').map((p) => Buffer.from(p, 'base64'))
  if (!salt?.length || hash?.length !== 32) return false
  return timingSafeEqual(hash, await slow(pin, salt))
}

/** Whether two short texts are the same, in a time that doesn't say how much of them is. */
export const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())
