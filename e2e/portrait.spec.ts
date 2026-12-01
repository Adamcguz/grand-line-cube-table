import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

test('a phone held upright is asked to rotate', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByText('Rotate your device')).toBeVisible()
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(page.getByText('Rotate your device')).toBeHidden()
})
