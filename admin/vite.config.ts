/**
 * 配置后台基础路径、本地同源代理及生产预览的静态资源处理。
 */
import { existsSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

const apiTarget = process.env.ADMIN_API_TARGET ?? 'http://127.0.0.1:8081'
const webTarget = process.env.ADMIN_WEB_TARGET ?? 'http://127.0.0.1:3000'
const proxy = {
  '/api/v1': apiTarget,
  '/media': apiTarget,
  '/preview': webTarget,
  '/_next': webTarget,
}

/**
 * 统一无尾斜线的直接访问，保留原请求的查询参数。
 * @param request 当前进站请求。
 * @param response 重定向响应。
 * @param next 后续中间件。
 * @returns {void} 无返回值。
 */
function canonicalBase(request: IncomingMessage, response: ServerResponse, next: () => void): void {
  const url = request.url ?? ''
  if (url === '/admin' || url.startsWith('/admin?')) {
    response.writeHead(308, { Location: `/admin/${url.slice('/admin'.length)}` })
    response.end()
    return
  }
  next()
}

/**
 * 保留管理端深链的 HTML 回退，并避免丢失的静态文件错误地返回应用页面。
 * @returns 开发和生产预览使用的 Vite 插件。
 */
function adminRoutes(): Plugin {
  return {
    name: 'admin-routes',
    configureServer(server) {
      server.middlewares.use(canonicalBase)
    },
    configurePreviewServer(server) {
      server.middlewares.use(canonicalBase)
      const assetDir = resolve(server.config.root, server.config.build.outDir, server.config.build.assetsDir)
      server.middlewares.use((request, response, next) => {
        const pathname = (request.url ?? '').split('?')[0]
        const assetPrefix = `/admin/${server.config.build.assetsDir}/`
        if (!pathname.startsWith(assetPrefix)) {
          next()
          return
        }
        const asset = pathname.slice(assetPrefix.length)
        if (/^[\w.-]+$/.test(asset) && asset !== '.' && asset !== '..' && existsSync(resolve(assetDir, asset))) {
          next()
          return
        }
        response.writeHead(404)
        response.end()
      })
    },
  }
}

export default defineConfig({
  base: '/admin/',
  plugins: [react(), adminRoutes()],
  server: { proxy },
  preview: { proxy },
})
