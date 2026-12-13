import { test, expect } from '@playwright/test';

test('two browser contexts transfer a file via copy/paste signalling', async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  await a.goto('/'); await b.goto('/');

  await a.getByRole('button', { name: /^Send files/ }).click();
  await a.getByText('No camera? Use a code instead').click();
  const offer = await a.locator('#code').inputValue();

  await b.getByRole('button', { name: /^Receive files/ }).click();
  await b.getByRole('button', { name: 'Close camera' }).click().catch(() => undefined);
  await b.getByText('No camera? Use a code instead').click();
  await b.locator('#paste').fill(offer);
  await b.getByRole('button', { name: 'Use pasted code' }).click();
  const answer = await b.locator('#code').inputValue();

  await a.locator('#paste').fill(answer);
  await a.getByRole('button', { name: 'Use pasted code' }).click();
  await expect(a.getByRole('status')).toHaveText('Connected', { timeout: 20000 });
  await expect(b.getByRole('status')).toHaveText('Connected', { timeout: 20000 });

  // Test the text path end to end (file receive uses a save dialog in Chromium).
  await a.locator('#txt').fill('hello from A');
  await a.getByRole('button', { name: 'Send text' }).click();
  await expect(b.getByText('Received: hello from A')).toBeVisible();
});
