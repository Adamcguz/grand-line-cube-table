import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'

/**
 * If LOCAL_CARDS_DIR points at a checkout of Adamcguz/grand-line-cube, serve card images from disk
 * so tests don't depend on the network. Otherwise images load from the real CDN.
 */
export async function serveLocalCardImages(page: Page) {
  const dir = process.env.LOCAL_CARDS_DIR
  if (!dir || !existsSync(dir)) return
  await page.route(/grand-line-cube(@main)?\/(main\/)?(cards\/)?[\w.]+\.jpg/, (route) => {
    const url = route.request().url()
    const file = /cards\/([\w.]+\.jpg)/.exec(url)?.[1]
    // The card back sits at the repo root, one folder above cards/.
    const path = file ? join(dir, file) : /\/back\.jpg$/.test(url) ? join(dir, '..', 'back.jpg') : ''
    if (path && existsSync(path)) {
      return route.fulfill({ status: 200, contentType: 'image/jpeg', body: readFileSync(path) })
    }
    return route.fulfill({ status: 404, body: '' })
  })
}
