import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, extname, join, normalize } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

const voucherRoot = join(homedir(), 'Documents', 'HarvestAccounting')

const sanitizePathPart = (value: string) => value.replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')

const readBody = (request: import('node:http').IncomingMessage) =>
  new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
    request.on('end', () => resolve(Buffer.concat(chunks)))
    request.on('error', reject)
  })

const localVoucherPlugin = (): Plugin => ({
  name: 'local-voucher-storage',
  configureServer(server) {
    server.middlewares.use('/__local_vouchers', async (request, response) => {
      try {
        if (request.method === 'POST') {
          const userEmail = sanitizePathPart(String(request.headers['x-user-email'] ?? 'guest'))
          const entryId = String(request.headers['x-entry-id'] ?? '')
          const voucherId = String(request.headers['x-voucher-id'] ?? randomUUID())
          const originalName = sanitizePathPart(
            decodeURIComponent(String(request.headers['x-file-name'] ?? 'voucher.bin')),
          )
          const mimeType = String(request.headers['x-file-type'] ?? 'application/octet-stream')
          const body = await readBody(request)
          const userDirectory = join(voucherRoot, userEmail)
          if (!existsSync(userDirectory)) {
            mkdirSync(userDirectory, { recursive: true })
          }
          const storedName = `${voucherId}${extname(originalName) || extname(basename(originalName))}`
          const filePath = join(userDirectory, storedName)
          writeFileSync(filePath, body)
          response.setHeader('Content-Type', 'application/json')
          response.end(
            JSON.stringify({
              voucher: {
                id: voucherId,
                entryId,
                userEmail,
                fileName: originalName,
                storedName,
                mimeType,
                sizeBytes: body.byteLength,
                localPath: filePath,
                directoryPath: userDirectory,
                updatedAt: new Date().toISOString(),
              },
            }),
          )
          return
        }

        if (request.method === 'GET') {
          const url = new URL(request.url ?? '', 'http://localhost')
          const localPath = normalize(url.searchParams.get('path') ?? '')
          if (!localPath.startsWith(normalize(voucherRoot)) || !existsSync(localPath)) {
            response.statusCode = 404
            response.end()
            return
          }
          response.setHeader('Content-Type', String(url.searchParams.get('type') ?? 'application/octet-stream'))
          response.end(readFileSync(localPath))
          return
        }

        if (request.method === 'DELETE') {
          const url = new URL(request.url ?? '', 'http://localhost')
          const localPath = normalize(url.searchParams.get('path') ?? '')
          if (localPath.startsWith(normalize(voucherRoot)) && existsSync(localPath)) {
            rmSync(localPath, { force: true })
          }
          response.setHeader('Content-Type', 'application/json')
          response.end(JSON.stringify({ ok: true }))
          return
        }

        response.statusCode = 405
        response.end()
      } catch (error) {
        response.statusCode = 500
        response.setHeader('Content-Type', 'application/json')
        response.end(JSON.stringify({ error: error instanceof Error ? error.message : 'voucher_storage_failed' }))
      }
    })
  },
})

export default defineConfig({
  plugins: [vue(), localVoucherPlugin()],
})
