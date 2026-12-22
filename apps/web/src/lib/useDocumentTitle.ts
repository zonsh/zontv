import { useEffect } from 'react'

const APP = 'ZonTV'

/** The browser tab's name while this page shows: what it's about, then the app. */
export function useDocumentTitle(name: string | undefined) {
  useEffect(() => {
    if (!name) return
    document.title = `${name} · ${APP}`
    return () => {
      document.title = APP
    }
  }, [name])
}
