// What a failed request means lives in core, shared with the app; these are its names here.
export { describeProblem, problemOf, quietly, statusOf } from '@zontv/core'

/**
 * A page's code that didn't come: each browser words it its own way (Chrome, Firefox, Safari), and
 * Vite's own preload of a page's styles too. Asked again in the same tab (loadOnce), some browsers
 * fetch it anew and some keep the failure for the rest of the tab (the module map), so a reload is
 * the one sure way: once loadOnce's second ask has failed too, that is what's offered.
 */
const PAGE_NOT_LOADED = /dynamically imported module|Importing a module script failed|Unable to preload CSS/i

/** Whether an error is the app's own code not coming, rather than something it did wrong. */
export const codeNotLoaded = (error: unknown) => error instanceof Error && PAGE_NOT_LOADED.test(error.message)
