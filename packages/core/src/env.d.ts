// The little core uses of its runtime, which browsers, React Native and Node all have. Declared
// here, for core's own type check only, so core keeps clear of the DOM's types; nothing imports
// this file, so the clients see their platform's own declarations instead.

interface AbortSignal {
  readonly aborted: boolean
}

declare function setTimeout(handler: () => void, ms: number): unknown

declare var console: { warn: (...data: unknown[]) => void }
