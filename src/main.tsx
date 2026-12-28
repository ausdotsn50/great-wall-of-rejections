import '@fontsource/gochi-hand/index.css'
import '@fontsource/rubik/400.css'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { createWallStore } from './wallStore'

const store = createWallStore(indexedDB)
void store.sync()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App store={store} />
  </StrictMode>,
)
