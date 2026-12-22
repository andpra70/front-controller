import { createRoot } from 'react-dom/client'
import AuthenticatedConsole from './AuthenticatedConsole'
import './style.css'

createRoot(document.getElementById('front-controller-console')!).render(<AuthenticatedConsole />)
