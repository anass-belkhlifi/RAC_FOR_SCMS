import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const port = Number(loadEnv(mode, process.cwd(), 'CSMS_').CSMS_API_PORT) || 8080
  const proxy = { '/api': 'http://127.0.0.1:' + port }
  return {
    server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy },
    preview: { host: '127.0.0.1', proxy },
  }
})
