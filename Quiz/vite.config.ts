import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'

const MIME_MAP: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
}

function serveEditionsPlugin(): Plugin {
  const editionsRoot = path.resolve(__dirname, '../Edizioni')
  return {
    name: 'imperio-serve-editions',
    configureServer(server) {
      server.middlewares.use('/editions', (req, res, next) => {
        if (!req.url || (req.method !== 'GET' && req.method !== 'HEAD')) return next()
        const rawPath = req.url.split('?')[0]
        let decodedPath = rawPath
        try {
          decodedPath = decodeURIComponent(rawPath)
        } catch {
          return next()
        }
        const safeRel = decodedPath.replace(/^\/+/, '')
        const candidate = path.resolve(editionsRoot, safeRel)
        if (!candidate.startsWith(editionsRoot + path.sep)) {
          res.statusCode = 403
          res.end('Forbidden')
          return
        }
        const existing = fs.existsSync(candidate)
          ? candidate
          : fs.existsSync(candidate.normalize('NFC'))
            ? candidate.normalize('NFC')
            : fs.existsSync(candidate.normalize('NFD'))
              ? candidate.normalize('NFD')
              : null

        if (!existing || !fs.statSync(existing).isFile()) {
          return next()
        }

        const stat = fs.statSync(existing)
        const ext = path.extname(existing).toLowerCase()
        const contentType = MIME_MAP[ext] || 'application/octet-stream'
        const range = req.headers.range

        res.setHeader('Accept-Ranges', 'bytes')
        res.setHeader('Content-Type', contentType)

        if (range) {
          const match = /bytes=(\d*)-(\d*)/.exec(range)
          if (match) {
            const start = match[1] ? parseInt(match[1], 10) : 0
            const end = match[2] ? Math.min(parseInt(match[2], 10), stat.size - 1) : stat.size - 1
            if (start <= end && start < stat.size) {
              res.statusCode = 206
              res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`)
              res.setHeader('Content-Length', end - start + 1)
              if (req.method === 'HEAD') return res.end()
              fs.createReadStream(existing, { start, end }).pipe(res)
              return
            }
          }
        }

        res.statusCode = 200
        res.setHeader('Content-Length', stat.size)
        if (req.method === 'HEAD') return res.end()
        fs.createReadStream(existing).pipe(res)
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), serveEditionsPlugin()],
  base: './', // Ensures assets are loaded with relative paths in production
  server: {
    host: true, // Permette l'accesso da iPad sulla rete locale
  },
})
