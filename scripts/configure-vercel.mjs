import { writeFile } from 'node:fs/promises'

// Run once with the actual Render origin before importing/deploying on Vercel.
const url = new URL(process.argv[2] || '')
if (url.protocol !== 'https:' || !url.hostname.endsWith('.onrender.com') || url.username || url.password || url.pathname !== '/' || url.search || url.hash || url.port) {
  throw new Error('Provide only the HTTPS origin of your Render service.')
}
const config = {
  $schema: 'https://openapi.vercel.sh/vercel.json',
  services: { frontend: {
    root: '.', framework: 'vite',
    installCommand: 'npm ci --include=dev',
    buildCommand: 'npm run build', outputDirectory: 'dist',
    rewrites: [{ source: '/((?!assets/).*)', destination: '/index.html' }],
  } },
  build: { env: { VITE_SOCKET_TRANSPORT: 'polling' } },
  rewrites: [
    { source: '/api/:path*', destination: `${url.origin}/api/:path*` },
    { source: '/socket.io/(.*)', destination: `${url.origin}/socket.io/$1` },
    { source: '/socket.io/:path*', destination: `${url.origin}/socket.io/:path*` },
    { source: '/(.*)', destination: { service: 'frontend' } },
  ],
  headers: [
    { source: '/(.*)', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
    ] },
    ...['/api/:path*', '/socket.io/:path*', '/socket.io/(.*)'].map(source => ({ source, headers: [
      { key: 'Cache-Control', value: 'private, no-store' },
      { key: 'CDN-Cache-Control', value: 'no-store' },
      { key: 'Vercel-CDN-Cache-Control', value: 'no-store' },
    ] })),
  ],
}
await writeFile(new URL('../vercel.json', import.meta.url), `${JSON.stringify(config, null, 2)}\n`)
console.log('Created vercel.json with same-origin API and signalling proxies.')
