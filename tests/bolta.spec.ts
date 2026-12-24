import { test, expect } from '@playwright/test';
import { pasti, praznicul } from '../src/lib/calendar';
import { CITIRI } from '../src/lib/citire';
import { existsSync } from 'node:fs';
import { PRAZNUIRI } from '../src/lib/chipuri';

const zi = (an: number, luna: number, z: number) => new Date(Date.UTC(an, luna - 1, z));

test('Paștile ortodoxe, pe ani cunoscuți', () => {
  const stiute = { 2024: '05-05', 2025: '04-20', 2026: '04-12', 2027: '05-02', 2028: '04-16' };
  for (const [an, data] of Object.entries(stiute)) {
    expect(pasti(Number(an)).toISOString().slice(5, 10)).toBe(data);
  }
});

test('praznicele fixe și cele legate de Paști', () => {
  expect(praznicul(zi(2026, 12, 25))?.nume).toBe('Nașterea Domnului');
  expect(praznicul(zi(2026, 4, 12))?.nume).toBe('Învierea Domnului');
  expect(praznicul(zi(2026, 5, 21))?.nume).toBe('Înălțarea Domnului');
  expect(praznicul(zi(2026, 5, 31))?.nume).toBe('Pogorârea Sfântului Duh');
  expect(praznicul(zi(2026, 7, 7))).toBeNull();
});

test('citirea pe rând acoperă cele 89 de capitole, iar prăznuirile duc la pagini existente', () => {
  expect(CITIRI).toHaveLength(89);
  for (const slug of Object.values(PRAZNUIRI).flat()) {
    expect(existsSync(`src/content/personalitati/${slug}.md`), slug).toBe(true);
  }
});

test('ziua de azi duce la capitol, iar „Am citit” aprinde steaua', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-27T10:00:00'));
  await page.goto('/biblia');
  await expect(page.locator('#azi-zi')).toHaveText('27');
  await expect(page.locator('#chip-nume')).toContainText('Ștefan');
  await expect(page.locator('#azi-stele')).toHaveText('Fiecare capitol citit aprinde o stea pe boltă.');

  await page.locator('#azi-citeste').click();
  const buton = page.locator('.am-citit').first();
  await buton.click();
  await expect(buton).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/biblia');
  await expect(page.locator('#azi-stele')).toHaveText('O stea aprinsă din 1346.');
  await expect(page.locator('#azi-citeste')).toContainText('Recitește');
});
