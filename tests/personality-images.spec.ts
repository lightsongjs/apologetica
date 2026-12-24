import { test, expect } from '@playwright/test';

test.describe('Personality Images', () => {
  const personalities = [
    { slug: 'andrei-criteanul', name: 'Andrei Criteanul' },
    { slug: 'daniel', name: 'Daniel' },
    { slug: 'ieremia', name: 'Ieremia' },
    { slug: 'iezechiel', name: 'Iezechiel' },
    { slug: 'ignatie-teoforul', name: 'Ignatie Teoforul' },
    { slug: 'irineu', name: 'Irineu' },
    { slug: 'isaia', name: 'Isaia' },
    { slug: 'manase-patriarhul', name: 'Manase' },
    { slug: 'policarp', name: 'Policarp' }
  ];

  for (const personality of personalities) {
    test(`should load image for ${personality.name}`, async ({ page }) => {
      await page.goto(`/personalitati/${personality.slug}`);

      // The portrait sits in the niche from the page head, and must really load
      const portret = page.locator('.banda .nisa img');
      await expect(portret).toBeVisible();
      await expect.poll(() => portret.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    });
  }
});
