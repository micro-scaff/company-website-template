/**
 * 复用后台的 Vite 转换，并从后台项目的镜像目录运行组件测试。
 */
import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(viteConfig, defineConfig({
  test: {
    include: ['__test__/**/*.spec.{js,jsx,ts,tsx}'],
    environment: 'jsdom',
  },
}))
