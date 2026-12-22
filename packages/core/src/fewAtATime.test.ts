import { describe, expect, it } from 'vitest'
import { fewAtATime } from './fewAtATime'

/** A job that settles when the test says, counting how many run at once. */
function jobs(n: number) {
  let running = 0
  let most = 0
  const settle: ((ok: boolean) => void)[] = []
  const list = Array.from({ length: n }, (_, i) => () => {
    running++
    most = Math.max(most, running)
    return new Promise<number>((resolve, reject) => {
      settle[i] = (ok) => {
        running--
        if (ok) resolve(i)
        else reject(new Error(`job ${i}`))
      }
    })
  })
  return { list, settle, most: () => most, started: () => settle.filter(Boolean).length }
}

/** Lets the settled jobs' callbacks and the next ones' starts run. */
const tick = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

describe('a few at a time', () => {
  it('runs no more than the limit at once, and gives every outcome in the jobs’ order', async () => {
    const { list, settle, most, started } = jobs(5)
    const done = fewAtATime(list, 2)
    await tick()
    expect(started()).toBe(2)
    // Settled out of order: the later one first, and one fails.
    settle[1]!(true)
    await tick()
    settle[0]!(false)
    await tick()
    for (const i of [2, 3, 4]) {
      settle[i]!(true)
      await tick()
    }
    const results = await done
    expect(most()).toBe(2)
    expect(results.map((r) => r.status)).toEqual(['rejected', 'fulfilled', 'fulfilled', 'fulfilled', 'fulfilled'])
    expect(results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))).toEqual([1, 2, 3, 4])
    expect(results[0]).toMatchObject({ status: 'rejected', reason: new Error('job 0') })
  })

  it('takes no jobs, and a limit above their number', async () => {
    expect(await fewAtATime([], 2)).toEqual([])
    expect(await fewAtATime([() => Promise.resolve('a')], 4)).toEqual([{ status: 'fulfilled', value: 'a' }])
  })
})
