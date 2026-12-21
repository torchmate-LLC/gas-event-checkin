/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_GAS_URL: string
    readonly VITE_EVENT_NAME: string
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}
