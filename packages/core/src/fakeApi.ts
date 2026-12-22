import type { Api } from '@jellyfin/sdk'

/** A request's query, read as a test wants it (core type-checks without the DOM's URL). */
export class Query {
  private readonly pairs: [string, string][]
  constructor(search: string) {
    this.pairs = search
      .split('&')
      .filter(Boolean)
      .map((pair) => pair.split('=').map((part) => decodeURIComponent(part.replace(/\+/g, ' '))) as [string, string])
  }
  get(key: string): string | null {
    return this.pairs.find(([k]) => k === key)?.[1] ?? null
  }
  getAll(key: string): string[] {
    return this.pairs.filter(([k]) => k === key).map(([, v]) => v ?? '')
  }
  has(key: string): boolean {
    return this.pairs.some(([k]) => k === key)
  }
}

/** One request a test's server was asked, as the SDK sent it. */
export interface Asked {
  path: string
  params: Query
  /** The request's own options (its timeout, say). */
  config: Record<string, unknown>
}

/**
 * For core's tests only (index.ts doesn't export it): an Api whose requests never leave, each
 * answered by `answer` from its path and query (what it returns is the response's data; what it
 * throws, the failure) and kept in `asked`, so a test can check what was asked for.
 */
export function fakeApi(answer: (asked: Asked) => unknown) {
  const asked: Asked[] = []
  const api = {
    basePath: 'https://tv.example',
    accessToken: 'TOKEN',
    configuration: { basePath: 'https://tv.example', isJsonMime: () => true },
    // The SDK keeps a sign-in's token on the Api it was asked with.
    update: () => {},
    axiosInstance: {
      defaults: {},
      request: async (config: { url: string } & Record<string, unknown>) => {
        const [address = '', search = ''] = config.url.split('?')
        const request = { path: address.replace(/^https?:\/\/[^/]+/, ''), params: new Query(search), config }
        asked.push(request)
        return { data: await answer(request) }
      },
    },
  } as unknown as Api
  return { api, asked }
}

/** A list parameter's values, however the SDK spelled them (repeated, or joined with commas). */
export const listParam = (params: Query, key: string) => params.getAll(key).flatMap((v) => v.split(','))
