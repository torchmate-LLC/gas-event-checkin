/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
    plugins: [react(), tailwindcss()],
    server: { port: 5175, strictPort: true },
    test: {
        environment: 'jsdom',
        setupFiles: ['./src/testing/setup-tests.ts'],
        env: { VITE_GAS_URL: 'https://script.google.com/macros/s/TEST/exec', VITE_EVENT_NAME: 'テストイベント' },
    },
})
