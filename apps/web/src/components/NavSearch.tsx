import { CloseIcon, SearchIcon } from 'licht-icons/react'
import { useRef } from 'react'
import { useT } from '../i18n'
import type { NavSearch } from '../lib/useNavSearch'

/** The header's search field (useNavSearch), in the place its parent gives it. */
export function NavSearchField({ search, className }: { search: NavSearch; className: string }) {
  const t = useT()
  const { text, change, go, close, onSearchPage } = search
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className={`relative flex items-center overflow-hidden rounded-full bg-white/14 text-foreground focus-within:shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.55)] forced-colors:border ${className}`}>
      {/* Exactly where the sign stood before the field opened. */}
      <SearchIcon aria-hidden className="pointer-events-none absolute start-2.5 size-5" />
      <input
        ref={input}
        // App's focus handling knows the field by it (the search page announces its own results).
        data-nav-search
        autoFocus
        type="text"
        enterKeyHint="search"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-label={t.nav.search}
        placeholder={t.nav.searchPlaceholder}
        // Longer than any title's name; the search itself reads only so far (core's MAX_QUERY).
        maxLength={100}
        value={text}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            go(text)
            // On a phone the keyboard would stay over the results.
            if (window.matchMedia('(pointer: coarse)').matches) e.currentTarget.blur()
          }
          if (e.key === 'Escape') {
            close()
            // The sign is back in the field's place: the keyboard goes on from there.
            requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-nav-search-open]')?.focus())
          }
        }}
        onBlur={() => !text && !onSearchPage && close()}
        // 16px on a touch screen: under that an iPhone zooms the page in.
        className="h-full w-full min-w-0 bg-transparent ps-10 pe-10 text-15 text-ellipsis outline-none placeholder:text-foreground/60 pointer-coarse:text-16"
      />
      {text && (
        <button
          type="button"
          aria-label={t.nav.clearSearch}
          onClick={() => {
            change('')
            input.current?.focus()
          }}
          className="absolute end-0 flex aspect-square h-full items-center justify-center rounded-full text-foreground/70 outline-none hover:text-foreground focus-visible:bg-foreground focus-visible:text-background"
        >
          <CloseIcon className="size-4" aria-hidden />
        </button>
      )}
    </div>
  )
}
