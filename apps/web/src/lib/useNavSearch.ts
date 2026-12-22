import { SEARCH_DEBOUNCE_MS } from '@zontv/core'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { SEARCH_PATH, searchPath } from './routes'

/**
 * The header's search: a sign in the capsule that opens into a field there. Typing goes to the
 * search page and keeps its results in step; emptying the field returns to the page before, with
 * the field still open. Escape, or clicking away from an empty field, folds it back.
 *
 * `asPage` is a phone's: search is a tab with a page of its own, and the field is there as long as
 * the page is, empty or not.
 */
export function useNavSearch(asPage: boolean) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const onSearchPage = pathname === SEARCH_PATH
  const [open, setOpen] = useState(onSearchPage)
  const [text, setText] = useState(onSearchPage ? (params.get('q') ?? '') : '')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  // Arriving on the search page (Back, a link) opens the field with its query; leaving it (a
  // result, a nav link) clears and folds the field — unless the leaving was emptying the field,
  // which goes back to the previous page with the field still open for the next search.
  const [wasOnSearchPage, setWasOnSearchPage] = useState(onSearchPage)
  const [keepOpen, setKeepOpen] = useState(false)
  if (wasOnSearchPage !== onSearchPage) {
    setWasOnSearchPage(onSearchPage)
    setOpen(onSearchPage || keepOpen)
    setText(onSearchPage ? (params.get('q') ?? '') : '')
    setKeepOpen(false)
  }

  useEffect(() => () => clearTimeout(timer.current), [])

  // The first search adds a history entry; refining it on the search page replaces it.
  const go = (value: string) => {
    clearTimeout(timer.current)
    navigate(searchPath(value.trim()), { replace: onSearchPage })
  }

  // Back to where the search started, or home when the search page was opened directly.
  const leave = () => {
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1)
    else navigate('/')
  }

  const change = (value: string) => {
    setText(value)
    clearTimeout(timer.current)
    if (value.trim()) timer.current = setTimeout(() => go(value), SEARCH_DEBOUNCE_MS)
    else if (onSearchPage)
      timer.current = setTimeout(() => {
        if (asPage) return go('')
        setKeepOpen(true)
        leave()
      }, SEARCH_DEBOUNCE_MS)
  }

  const close = () => {
    clearTimeout(timer.current)
    setText('')
    if (asPage) return
    setOpen(false)
    if (onSearchPage) leave()
  }

  return { open: asPage ? onSearchPage : open, show: () => setOpen(true), text, change, go, close, onSearchPage }
}

export type NavSearch = ReturnType<typeof useNavSearch>
