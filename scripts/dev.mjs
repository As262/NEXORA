import { spawn } from 'node:child_process'
const children = [spawn(process.execPath, ['--watch', 'server/index.js'], { stdio: 'inherit' }), spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { stdio: 'inherit' })]
for (const child of children) child.on('exit', code => { if (code) { children.forEach(c => c.kill()); process.exitCode = code } })
process.on('SIGINT', () => children.forEach(c => c.kill()))
