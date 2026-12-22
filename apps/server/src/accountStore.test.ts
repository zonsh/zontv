import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'zontv-store-'))
process.env.ZONTV_ACCOUNTS_FILE = join(dir, 'new/accounts.db')
const { accountsDb, pinMatches, same, seal, slowPin, unseal } = await import('./accountStore.ts')

describe('what is kept', () => {
  it('is for the server alone to read', async () => {
    const d = await accountsDb()
    d.exec("INSERT INTO devices VALUES ('a', 'b', 1, 1)")
    seal('x', 'y')
    for (const suffix of ['', '-wal', '-shm', '.key']) expect(statSync(process.env.ZONTV_ACCOUNTS_FILE + suffix).mode & 0o777, suffix).toBe(0o600)
  })

  it('is sealed for its place, and no two seals are alike', () => {
    const sealed = seal('jellyfin key', 'device:person')
    expect(sealed).not.toContain('jellyfin')
    expect(seal('jellyfin key', 'device:person')).not.toBe(sealed)
    expect(unseal(sealed, 'device:person')).toBe('jellyfin key')
    expect(unseal(sealed, 'device:someone else')).toBeUndefined()
    const [iv, tag, body] = sealed.split('.')
    expect(unseal(`${iv}.${tag}.${Buffer.from('jellyfin kex').toString('base64')}`, 'device:person')).toBeUndefined()
    // A short tag is easier to forge: not taken.
    expect(unseal(`${iv}.${Buffer.from(tag!, 'base64').subarray(0, 4).toString('base64')}.${body}`, 'device:person')).toBeUndefined()
    expect(unseal('nonsense', 'device:person')).toBeUndefined()
    expect(readFileSync(`${process.env.ZONTV_ACCOUNTS_FILE}.key`, 'utf8')).toHaveLength(44)
  })

  it('holds a PIN as a salted slow hash', async () => {
    const one = await slowPin('1234')
    expect(await slowPin('1234')).not.toBe(one)
    expect(await pinMatches(one, '1234')).toBe(true)
    expect(await pinMatches(one, '1235')).toBe(false)
    expect(await pinMatches('', '1234')).toBe(false)
    expect(same('a', 'a')).toBe(true)
    expect(same('a', 'ab')).toBe(false)
  })
})
