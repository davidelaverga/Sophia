import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
const r = (p: string) => resolve('/tmp/a2r/node_modules', p)
export default defineConfig({ root: 'fixtures', configFile: false, plugins: [react()],
 resolve: { dedupe: ['react', 'react-dom'], alias: [{ find: '@a2ui/react', replacement: r('@a2ui/react/index.js') }, { find: /^@a2ui\/web_core\/v1_0$/, replacement: r('@a2ui/web_core/src/v1_0/index.js') }, { find: /^@a2ui\/web_core$/, replacement: r('@a2ui/web_core/src/index.js') }, { find: /^react$/, replacement: resolve('node_modules/react/index.js') }] },
 build: { outDir: '/tmp/look/dist', emptyOutDir: true, minify: false, rollupOptions: { input: 'fixtures/zz-look.html' } } } as any)
