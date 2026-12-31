import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 开发模式下把 /api 转发给 backend/server.py（默认 127.0.0.1:5173）。
// 后端只接受与 Host 同源的 Origin，因此代理时同步改写 Host 与 Origin。
const backend = process.env.OPENBOT_BACKEND || 'http://127.0.0.1:5173'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: backend,
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', proxyReq => proxyReq.setHeader('origin', backend))
        },
      },
    },
  },
})
