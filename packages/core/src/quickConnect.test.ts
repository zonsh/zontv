import { describe, expect, it, vi } from 'vitest'
import { fakeApi } from './fakeApi'
import { quickConnect } from './quickConnect'

const wait = async () => {}
const failed = (status: number) => Object.assign(new Error('failed'), { isAxiosError: true, response: { status } })

/** A server that approves the code at the `after`-th ask; `trouble` can throw instead. */
function server(after: number, trouble?: (ask: number) => void) {
  let asks = 0
  return fakeApi(({ path }) => {
    if (path === '/QuickConnect/Initiate') return { Secret: 'SECRET', Code: '123456' }
    if (path === '/QuickConnect/Connect') {
      asks++
      trouble?.(asks)
      return { Authenticated: asks >= after }
    }
    if (path === '/Users/AuthenticateWithQuickConnect') return { AccessToken: 'NEW', User: { Id: 'u' } }
    throw new Error(`not asked for: ${path}`)
  })
}

describe('Quick Connect', () => {
  it('shows the code, waits for its approval and redeems it once', async () => {
    const { api, asked } = server(3)
    const onCode = vi.fn()
    await expect(quickConnect(api, { onCode, wait })).resolves.toMatchObject({ AccessToken: 'NEW' })
    expect(onCode).toHaveBeenCalledExactlyOnceWith('123456')
    expect(asked.filter((a) => a.path === '/Users/AuthenticateWithQuickConnect')).toHaveLength(1)
  })

  it('asks again after a dropped request, and ends when the server no longer knows the code', async () => {
    const dropped = server(2, (ask) => {
      if (ask === 1) throw Object.assign(new Error('Network Error'), { isAxiosError: true })
    })
    await expect(quickConnect(dropped.api, { onCode: () => {}, wait })).resolves.toMatchObject({ AccessToken: 'NEW' })
    const gone = server(9, () => {
      throw failed(404)
    })
    await expect(quickConnect(gone.api, { onCode: () => {}, wait })).rejects.toMatchObject({ reason: 'expired' })
  })

  it('says where the server has it turned off, apart from one out of reach', async () => {
    const answering = (error: Error) =>
      fakeApi(() => {
        throw error
      }).api
    await expect(quickConnect(answering(failed(401)), { onCode: () => {}, wait })).rejects.toMatchObject({ reason: 'disabled' })
    await expect(quickConnect(answering(failed(502)), { onCode: () => {}, wait })).rejects.toMatchObject({ reason: 'failed' })
  })

  it('stops when told to', async () => {
    const signal = { aborted: false }
    const { api, asked } = server(9)
    await expect(quickConnect(api, { onCode: () => (signal.aborted = true), signal: signal as AbortSignal, wait })).resolves.toBeUndefined()
    expect(asked).toHaveLength(1)
  })
})
