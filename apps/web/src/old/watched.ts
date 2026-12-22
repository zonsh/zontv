/**
 * What the styles ask with `:has()` where a TV shows it (Chromium knows that from 105 on): for older
 * TVs, old/styles.ts writes `[data-has~="<n>"]` in its place and shims.ts keeps that attribute on
 * the element holding it. `has` is written as in the finished stylesheet: no quotes or spare spaces.
 */
export const WATCHED: { has: string; on: string }[] = [
  // The player's menus, placed over its controls; the episodes' is wider (tv.css).
  { has: '>[data-slot=menu-content][role=menu]', on: '*' },
  { has: '[data-current]', on: '[data-slot=menu-content]' },
  { has: '[aria-label^=Staffel],[aria-label^=Season]', on: '[data-slot=menu-content]' },
  // Watching together: its corner over the player, and the title that keeps clear of it.
  { has: '>[data-party-corner]', on: '[data-slot=video-player-overlay]' },
  { has: '[data-party-corner]', on: '[data-slot=video-player]' },
  // A label with its switch, box or dot in it (the pages shared with the web).
  { has: '[data-slot=switch]', on: 'label' },
  { has: ':is([data-slot=checkbox],[data-slot=radio])', on: 'label' },
]
