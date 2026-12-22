import { getLocalizationApi } from '@jellyfin/sdk/lib/utils/api/localization-api'
import { useQuery } from '@tanstack/react-query'
import { getApi } from './session'
import { bcp47, keys } from '@zontv/core'

// Only the Settings page asks for these: on its own, the server's localization client stays out of
// the first load.

/** The languages Jellyfin knows, by their three-letter code, named in the interface language. */
export function useLanguageList(locale: string) {
  return useQuery({
    queryKey: keys.cultures(locale),
    staleTime: Infinity,
    queryFn: async () => {
      const { data } = await getLocalizationApi(getApi()).getCultures()
      const names = new Intl.DisplayNames([locale], { type: 'language' })
      const seen = new Set<string>()
      return data
        .flatMap((c) => {
          const code = c.ThreeLetterISOLanguageName
          if (!code || seen.has(code)) return []
          seen.add(code)
          let name = c.DisplayName ?? code
          try {
            name = (c.TwoLetterISOLanguageName && names.of(c.TwoLetterISOLanguageName)) || name
          } catch {
            // A code Intl doesn't know: the server's English name will do.
          }
          return [{ code, name: name.charAt(0).toLocaleUpperCase(locale) + name.slice(1) }]
        })
        // The languages most chosen here first, then all the rest by name.
        .sort((a, b) => common(a.code) - common(b.code) || a.name.localeCompare(b.name, locale))
    },
  })
}

/** Where a language sits among the usual ones (German, English, Japanese, …); others after them. */
const COMMON = ['de', 'en', 'ja', 'fr', 'es', 'it', 'ko']
function common(code: string): number {
  const at = COMMON.indexOf(bcp47(code))
  return at < 0 ? COMMON.length : at
}
