/** The screens open over one another, as plain data: what Back, a push or a replacement makes of them. */

/** The app's screens. `Main` holds the places of the menu bar; the rest come over it. */
export type Screens = {
  Main: undefined
  Profiles: undefined
  /** `username`: whose sign-in is asked again. */
  SignIn: { username?: string } | undefined
  /** `season`: the season a show opens at. */
  Title: { id: string; season?: string }
  /** `start`: where to start instead of the saved position, in milliseconds. */
  Watch: { id: string; start?: number }
}
export type ScreenName = keyof Screens
export type Route = { [N in ScreenName]: { key: number; name: N; params: Screens[N] } }[ScreenName]
/** A screen to open: its name, and its parameters where it has any it needs. */
export type Target = { [N in ScreenName]: undefined extends Screens[N] ? [name: N, params?: Screens[N]] : [name: N, params: Screens[N]] }[ScreenName]

let made = 0
/** A new route with a key of its own: the same title opened twice is two screens. */
export const route = (...[name, params]: Target): Route => ({ key: ++made, name, params }) as Route

export const pushed = (stack: Route[], next: Route): Route[] => {
  const top = stack.at(-1)
  // A press that comes twice opens it once.
  if (top?.name === next.name && JSON.stringify(top.params) === JSON.stringify(next.params)) return stack
  return [...stack, next]
}
export const replaced = (stack: Route[], next: Route): Route[] => [...stack.slice(0, -1), next]
/** One screen back; the first one stays. */
export const popped = (stack: Route[]): Route[] => (stack.length > 1 ? stack.slice(0, -1) : stack)
