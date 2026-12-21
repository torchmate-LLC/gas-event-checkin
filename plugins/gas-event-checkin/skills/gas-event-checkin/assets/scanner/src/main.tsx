import '@fontsource-variable/inter'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './app'
import { setupFeedbackUnlock } from './features/check-ins/utils/feedback'
import './index.css'

if (!import.meta.env.VITE_GAS_URL) {
    throw new Error('VITE_GAS_URL（受付の Web アプリの URL）がありません。scripts/build_scanner.cjs でビルドしてください')
}

setupFeedbackUnlock()

const root = document.getElementById('root')
if (!root) {
    throw new Error('#root が見つかりません')
}

createRoot(root).render(
    <StrictMode>
        <App />
    </StrictMode>,
)
