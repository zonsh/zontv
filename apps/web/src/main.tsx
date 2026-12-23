import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { ThemeProvider } from '@zonsh/ui'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './tv/detect'
import App from './App'
import { followHome } from './lib/atHome'
import { keepHomeCache, restoreHomeCache } from './lib/homeCache'
import { picked } from './lib/picker'
import { queryClient } from './lib/queryClient'
import { moveToAccounts } from './lib/session'
import './index.css'

// A page opened afresh has no history entry of its own yet: the router calls it "default", like
// every other page opened afresh in this tab, and what is remembered for it (where it was scrolled)
// would mix with theirs. Its own key keeps it apart, and stays with it through a reload.
if (!(history.state as { key?: string } | null)?.key) {
  history.replaceState({ ...(history.state as object | null), key: Math.random().toString(36).slice(2, 10) }, '')
}

restoreHomeCache()
keepHomeCache()
void moveToAccounts(picked())
followHome()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Dark only: artwork and its white logos are made for a dark ground. The key is ZonTV's own,
        so a light or system choice once stored under zon/ui's default key is not read any more.
        The browser's bar keeps index.html's black, the player's and the app icon's. */}
    <ThemeProvider defaultTheme="dark" storageKey="zontv.theme" themeColor={false}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
)
