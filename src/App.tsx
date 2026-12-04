import { AnimatePresence, motion } from 'motion/react'
import { useEffect } from 'react'
import { AppFrame } from './apps/AppFrame'
import { appById } from './apps/registry'
import { TopBar } from './components/TopBar'
import { Wallpaper } from './components/Wallpaper'
import { Home } from './screens/Home'
import { Login, ParentButton } from './screens/Login'
import { ParentDialog } from './screens/Parent'
import { Setup } from './screens/Setup'
import { useDomek } from './store/useDomek'
import { loadWilga } from './lib/wilga'

export default function App() {
  const screen = useDomek((s) => s.screen)
  const openApp = useDomek((s) => s.openApp)
  const wallpaper = useDomek((s) => s.settings.wallpaper)
  const app = appById(openApp)
  const signedIn = screen === 'home' || screen === 'app'
  const engine = useDomek((s) => s.settings.engine ?? 'wilga')
  // Start downloading the Wilga voice right away (cached after the first visit).
  useEffect(() => {
    if (engine === 'wilga') void loadWilga()
  }, [engine])

  return (
    <div data-app="system" className="grain relative flex h-full flex-col overflow-hidden">
      <Wallpaper kind={wallpaper} />
      <AnimatePresence mode="wait">
        <motion.main
          key={signedIn ? 'desk' : screen}
          className="relative flex min-h-0 flex-1 flex-col"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
        >
          {screen === 'setup' && <Setup />}
          {screen === 'login' && (
            <>
              <Login />
              <ParentButton />
            </>
          )}
          {signedIn && (
            <>
              <TopBar />
              <Home />
            </>
          )}
        </motion.main>
      </AnimatePresence>
      <AnimatePresence>{screen === 'app' && app && <AppFrame key={app.id} app={app} />}</AnimatePresence>
      <ParentDialog />
    </div>
  )
}
