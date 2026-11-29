/* global process, console */
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const server = await preview({
  root,
  preview: { host: '127.0.0.1', port: 15176, strictPort: true },
})
let browser
try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHANNEL
      ? { channel: process.env.PLAYWRIGHT_CHANNEL }
      : process.platform === 'win32'
        ? { channel: 'chrome' }
        : {}),
  })
  const context = await browser.newContext()
  const page = await context.newPage()
  const origin = 'http://127.0.0.1:15176'
  await page.goto(`${origin}/dang-nhap`)
  await expect(page.getByRole('heading', { name: 'Chào mừng bạn trở lại' })).toBeVisible()
  await expect(page.getByText('Kết nối phiên phát triển', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toBeEnabled()
  console.log(
    'PASS built production login enables credentials and excludes development token import.',
  )

  for (const route of ['/ban-do-that-lac', '/quan-tri/phan-tich-that-lac']) {
    await page.goto(`${origin}${route}`)
    await expect(page.getByRole('heading', { name: 'Trang này chưa có trên bản đồ' })).toBeVisible()
  }
  const desktopNav = page.getByRole('navigation', { name: 'Điều hướng chính' })
  await expect(desktopNav.getByRole('link', { name: 'Khám phá đồ thất lạc' })).toBeVisible()
  await expect(desktopNav.getByRole('link', { name: 'Bản đồ thất lạc' })).toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Mở menu' }).click()
  const mobileNav = page.getByRole('navigation', { name: 'Điều hướng di động' })
  await expect(mobileNav.getByRole('link', { name: 'Khám phá đồ thất lạc' })).toBeVisible()
  await expect(mobileNav.getByRole('link', { name: 'Bản đồ thất lạc' })).toHaveCount(0)
  console.log('PASS retired hotspot pages and navigation links are absent in the production build.')
} finally {
  if (browser) await browser.close()
  await new Promise((resolve, reject) =>
    server.httpServer.close((error) => (error ? reject(error) : resolve())),
  )
}
