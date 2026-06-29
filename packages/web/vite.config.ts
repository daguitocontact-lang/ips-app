import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The shared api-client reads process.env.EXPO_PUBLIC_API_URL; inline it here so
// the browser bundle can target a non-default API host when needed.
export default defineConfig({
  plugins: [react()],
  define: {
    'process.env.EXPO_PUBLIC_API_URL': JSON.stringify(
      process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000',
    ),
  },
  server: { port: 5174 },
})
