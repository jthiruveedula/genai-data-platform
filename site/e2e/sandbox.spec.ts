import { expect, test } from '@playwright/test';

// /sandbox/ is the one page whose claim is "this computation is real", so the
// tests worth having are the ones that would catch it becoming decorative:
// chunk boundaries that don't move when the controls do, and the illustrative
// label on the vector step going missing.

test('arrives already chunked, with no JavaScript interaction', async ({ page }) => {
  await page.goto('sandbox/');
  await expect(page).toHaveTitle(/Sandbox/);
  await expect(page.locator('h1')).toHaveText(/your own document/i);

  // Server-rendered at build time by the same functions the client calls, so
  // the page is useful (and CLS-free) before hydration.
  const chunks = page.locator('[data-sb-chunks] > li');
  await expect(chunks.first()).toBeVisible();
  const count = await chunks.count();
  expect(count).toBeGreaterThan(1);
  await expect(page.locator('[data-sb-stat="chunks"]')).toHaveText(String(count));
  await expect(page.locator('[data-sb-overlay] .sb-seg').first()).toBeVisible();
});

test('the fixed splitter hits the requested overlap exactly, and the boundaries prove it', async ({ page }) => {
  await page.goto('sandbox/');
  await page.locator('#sb-strategy-fixed').check();
  await page.locator('#sb-size').fill('300');
  await page.locator('#sb-overlap').fill('100');

  // Fixed cuts every size-overlap = 200 characters, whatever the text says.
  await expect(page.locator('[data-sb-chunks] > li').nth(0).locator('.sb-chunk-head')).toContainText('CHARS 0–300');
  await expect(page.locator('[data-sb-chunks] > li').nth(1).locator('.sb-chunk-head')).toContainText('CHARS 200–500');
  await expect(page.locator('[data-sb-chunks] > li').nth(2).locator('.sb-chunk-head')).toContainText('CHARS 400–700');
});

test('a structural strategy refuses to cut mid-sentence, so its boundaries differ from fixed', async ({ page }) => {
  await page.goto('sandbox/');
  await page.locator('#sb-size').fill('300');
  await page.locator('#sb-overlap').fill('0');

  await page.locator('#sb-strategy-fixed').check();
  const fixedFirst = await page.locator('[data-sb-chunks] > li').first().locator('.sb-chunk-text').innerText();

  await page.locator('#sb-strategy-sentence').check();
  const sentenceFirst = await page.locator('[data-sb-chunks] > li').first().locator('.sb-chunk-text').innerText();

  expect(sentenceFirst).not.toBe(fixedFirst);
  expect(sentenceFirst.trim()).toMatch(/[.!?]$/);
});

test('the size slider actually re-chunks, and overlap actually duplicates text', async ({ page }) => {
  await page.goto('sandbox/');
  await page.locator('#sb-overlap').fill('0');
  await page.locator('#sb-size').fill('2000');
  await expect(page.locator('[data-sb-stat="chunks"]')).toHaveText('1');
  await expect(page.locator('[data-sb-stat="dup"]')).toHaveText('0%');

  await page.locator('#sb-size').fill('120');
  const many = Number(await page.locator('[data-sb-stat="chunks"]').innerText());
  expect(many).toBeGreaterThan(4);

  await page.locator('#sb-overlap').fill('60');
  await expect(page.locator('[data-sb-stat="dup"]')).not.toHaveText('0%');
  await expect(page.locator('[data-sb-overlay] .sb-seg[data-overlap="true"]').first()).toBeVisible();
});

test('chunks the visitor’s own pasted text, not a canned response', async ({ page }) => {
  await page.goto('sandbox/');
  await page.locator('#sb-strategy-fixed').check();
  await page.locator('#sb-size').fill('60');
  await page.locator('#sb-overlap').fill('0');
  await page.locator('#sb-text').fill('X'.repeat(180));

  await expect(page.locator('[data-sb-stat="chunks"]')).toHaveText('3');
  await expect(page.locator('[data-sb-chunks] > li').first().locator('.sb-chunk-text')).toHaveText('X'.repeat(60));
  await expect(page.locator('[data-sb-meter]')).toContainText('180 CHARS');
});

test('loading a sample swaps the document and re-chunks it', async ({ page }) => {
  await page.goto('sandbox/');
  const before = await page.locator('#sb-text').inputValue();
  await page.getByRole('button', { name: /Support thread/ }).click();
  const after = await page.locator('#sb-text').inputValue();
  expect(after).not.toBe(before);
  expect(after).toContain('renewal quote doubled');
  await expect(page.locator('[data-sb-chunks] > li').first().locator('.sb-chunk-text')).toContainText('renewal quote');
});

test('the vector step is labelled illustrative and stays behind an explicit click', async ({ page }) => {
  await page.goto('sandbox/');
  // Nothing embeds on load — the honest label and the button are all there is.
  await expect(page.getByText('ILLUSTRATIVE VECTORS — NOT A LEARNED MODEL')).toBeVisible();
  await expect(page.locator('[data-sb-vectors]')).toBeHidden();

  const button = page.getByRole('button', { name: /Vectorise these chunks/ });
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.click();
  await expect(page.locator('[data-sb-vectors]')).toBeVisible();
  await expect(page.locator('[data-sb-ranked] > li')).not.toHaveCount(0);
  await expect(page.locator('[data-sb-ranked] > li').first().locator('.sb-chunk-head')).toContainText('NON-ZERO');
});

test('cosine ranking is real, and the synonym failure is stated rather than hidden', async ({ page }) => {
  await page.goto('sandbox/');
  await page.getByRole('button', { name: /Vectorise these chunks/ }).click();

  // A word that appears in the policy sample ranks something above zero.
  await page.locator('#sb-query').fill('administrator');
  await expect(page.locator('[data-sb-ranked] > li').first().locator('.sb-chunk-head')).toContainText('COSINE 0.');
  await expect(page.locator('[data-sb-vec-live]')).toContainText(/Top match for "administrator"/);
  await expect(page.locator('[data-sb-ranked] > li').first().locator('.sb-chunk-head')).not.toContainText('NO SHARED WORD');

  // A word that appears nowhere can still score, because words share buckets.
  // The page has to call that a collision, never a match.
  await page.locator('#sb-query').fill('banana');
  await expect(page.locator('[data-sb-vec-live]')).toContainText(/No chunk shares a word with "banana".*hash collisions/);
  await expect(page.locator('[data-sb-ranked] > li').first().locator('.sb-chunk-head')).toContainText('NO SHARED WORD');
});

test('every control is reachable and operable from the keyboard', async ({ page }) => {
  await page.goto('sandbox/');
  await page.locator('#sb-strategy-fixed').focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#sb-strategy-recursive')).toBeChecked();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#sb-strategy-sentence')).toBeChecked();

  await page.locator('#sb-size').focus();
  const before = Number(await page.locator('#sb-size').inputValue());
  await page.keyboard.press('ArrowRight');
  expect(Number(await page.locator('#sb-size').inputValue())).toBeGreaterThan(before);
});

test('the result is announced to assistive technology once the controls settle', async ({ page }) => {
  await page.goto('sandbox/');
  await page.locator('#sb-size').fill('400');
  await expect(page.locator('[data-sb-live]')).toContainText(/chunks, average \d+ estimated tokens/, {
    timeout: 5000,
  });
});

test('module 15 and module 20 both link here', async ({ page }) => {
  await page.goto('modules/15-chunking/');
  await expect(page.locator('article a[href$="/sandbox/"]')).toHaveCount(1);
  await page.goto('modules/20-embeddings/');
  await expect(page.locator('article a[href$="/sandbox/"]')).toHaveCount(1);
});
