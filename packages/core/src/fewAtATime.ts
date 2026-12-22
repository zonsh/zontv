/**
 * The menus' questions to the server run this many at a time: a film with four audio tracks asks
 * about thirty, which all at once would hold up the picture's first segments and its subtitles.
 */
export const ASKED_AT_ONCE = 2

/** Each job's outcome, in order, with no more than `limit` running at once. */
export async function fewAtATime<T>(jobs: (() => Promise<T>)[], limit: number): Promise<PromiseSettledResult<T>[]> {
  const results: PromiseSettledResult<T>[] = Array.from({ length: jobs.length })
  let next = 0
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++
      try {
        results[i] = { status: 'fulfilled', value: await jobs[i]!() }
      } catch (reason) {
        results[i] = { status: 'rejected', reason }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker))
  return results
}
