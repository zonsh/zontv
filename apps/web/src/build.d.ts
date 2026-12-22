/** The commit this build was made from (vite.config.ts): a short hash, maybe with "-dirty". */
declare const __ZONTV_COMMIT__: string

/** The app's version, package.json's (vite.config.ts). */
declare const __ZONTV_VERSION__: string

/** hls.js's light build ships without types of its own; its API is the full build's, less some parts. */
declare module 'hls.js/light' {
  export * from 'hls.js'
  export { default } from 'hls.js'
}

/** What JavaScript has gained since an older TV's browser was made (old/index.ts, from core-js). */
declare module 'virtual:zontv-old-core'
