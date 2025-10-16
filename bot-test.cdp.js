// bot-test.cdp.js (compact)
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const { newTab } = require('./browser.cdp');

const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

async function runGoogleQuery(query) {
  const dir = path.join(__dirname, 'screens', `test-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  await fs.promises.mkdir(dir, { recursive: true });

  const page = await newTab(); // same Chrome window, new tab
  try {
    await page.goto('https://www.google.com', { waitUntil: 'domcontentloaded', timeout: 60000 });

    // Best-effort consent
    await page.locator('#L2AGLb, button[aria-label="Accept all"]').first().click({ timeout: 800 }).catch(() => {});

    // Search box
    const box = page.locator('textarea[name="q"], input[name="q"]').first();
    await box.waitFor({ timeout: 15000 });
    await box.click();
    await page.keyboard.press('Control+A');  // clear
    await page.keyboard.press('Backspace');

    // Human-ish typing (single delay per key)
    await box.type(query, { delay: rand(20, 50) });

    // Small “thinking” pause, then submit
    await page.waitForTimeout(rand(500, 1000));
    await box.press('Enter');

    // If results don’t appear quickly, try simple fallbacks
    const haveResults = await page.waitForSelector('#search, [role="main"]', { timeout: 8000 }).catch(() => null);
    if (!haveResults) {
      await page.evaluate(() => document.querySelector('form[role="search"]')?.submit());
      const ok = await page.waitForSelector('#search, [role="main"]', { timeout: 6000 }).catch(() => null);
      if (!ok) {
        const btn = page.locator('input[name="btnK"], button[aria-label="Google Search"]').first();
        if (await btn.count()) await btn.click().catch(() => {});
        await page.waitForSelector('#search, [role="main"]', { timeout: 6000 }).catch(() => {});
      }
    }

    await page.screenshot({ path: path.join(dir, 'results.png'), fullPage: true });

    const top = await page.evaluate(() => {
      const a = document.querySelector('#search a h3')?.closest('a')
            || document.querySelector('#search a[href^="http"]')
            || document.querySelector('a h3')?.closest('a');
      return { title: a?.querySelector('h3')?.innerText || a?.innerText || null, url: a?.href || null };
    });

    return { ok: true, message: 'Search complete', query, topResult: top, screenshots: dir };
  } catch (e) {
    try { await page.screenshot({ path: path.join(dir, 'error.png'), fullPage: true }); } catch {}
    return { ok: false, message: e.message, query, screenshots: dir };
  } finally {
    // leave tab open so you can watch; uncomment to auto-close:
    // try { await page.close(); } catch {}
  }
}

module.exports = { runGoogleQuery };
