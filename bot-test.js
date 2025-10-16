require('dotenv').config();
const path = require('path');
const fs = require('fs');
const { newTab } = require('./browser');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function makeRunDir(prefix='test') {
  const stamp = new Date().toISOString().replace(/[:.]/g,'-');
  const dir = path.join(__dirname, 'screens', `${prefix}-${stamp}`);
  await fs.promises.mkdir(dir, { recursive: true });
  return dir;
}

async function maybeAcceptGoogleConsent(page) {
  const selectors = ['#L2AGLb', 'button[aria-label="Accept all"]'];
  for (const sel of selectors) {
    const el = await page.$(sel);
    if (el) { await el.click().catch(()=>{}); await sleep(600); return; }
  }
  for (const f of page.frames()) {
    try {
      const btn = await f.$('#L2AGLb') || await f.$('button[aria-label="Accept all"]');
      if (btn) { await btn.click(); await sleep(600); return; }
    } catch {}
  }
}

async function runGoogleQuery(query = 'what is the latest model of SamSung') {
  const runDir = await makeRunDir('test');
  const page = await newTab();  // NEW TAB in same Chrome window
  try {
    await page.goto('https://www.google.com/ncr?hl=en', { waitUntil: 'networkidle2', timeout: 60000 });
    await maybeAcceptGoogleConsent(page);
    await page.screenshot({ path: path.join(runDir, '01-home.png') });

    // textarea first (new UI), then input
    const sels = ['textarea[name="q"]', 'input[name="q"]', 'form[role="search"] input'];
    let activeSel = null;
    for (const s of sels) { if (await page.$(s)) { activeSel = s; break; } }
    if (!activeSel) { await sleep(800); for (const s of sels) { if (await page.$(s)) { activeSel = s; break; } } }
    if (!activeSel) throw new Error('Search box not found');

    await page.click(activeSel, { delay: 10 });
    await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
    await page.type(activeSel, query, { delay: 20 });

    // Submit robustly: Enter -> form.submit() -> click "Google Search"
    const waitForResults = async () => {
      await Promise.race([
        page.waitForSelector('#search', { timeout: 15000 }),
        page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(()=>{})
      ]);
    };

    await page.keyboard.press('Enter');
    try { await waitForResults(); }
    catch {
      await page.evaluate(() => document.querySelector('form[role="search"]')?.submit());
      try { await waitForResults(); }
      catch {
        const btn = await page.$('input[name="btnK"], button[aria-label="Google Search"]');
        if (btn) { await btn.click(); await waitForResults(); }
      }
    }

    await page.waitForSelector('#search, [data-hveid], [role="main"]', { timeout: 30000 });
    await page.screenshot({ path: path.join(runDir, '02-results.png'), fullPage: true });

    const topResult = await page.evaluate(() => {
      const a = document.querySelector('#search a h3')?.closest('a')
            || document.querySelector('#search a[href^="http"]')
            || document.querySelector('a h3')?.closest('a');
      return { title: a?.querySelector('h3')?.innerText || a?.innerText || null, url: a?.href || null };
    });

    return { ok: true, message: 'Search complete', query, topResult, screenshots: runDir };
  } catch (e) {
    try { await page.screenshot({ path: path.join(runDir, 'error.png'), fullPage: true }); } catch {}
    return { ok: false, message: e.message, query, screenshots: runDir };
  } finally {
    try { await page.close(); } catch {}
  }
}

module.exports = { runGoogleQuery };
