require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { newTab } = require('./browser');

const HEADLESS = (process.env.HEADLESS || 'false').toLowerCase() === 'true';
const SHOULD_PUBLISH = (process.env.PUBLISH || 'false').toLowerCase() === 'true';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function makeRunDir(prefix='run') {
  const stamp = new Date().toISOString().replace(/[:.]/g,'-');
  const dir = path.join(__dirname, 'screens', `${prefix}-${stamp}`);
  await fs.promises.mkdir(dir, { recursive: true });
  return dir;
}

function absPaths(arr) {
  if (!arr) return [];
  const list = Array.isArray(arr) ? arr : [arr];
  return list.filter(Boolean).map(p => path.isAbsolute(p) ? p : path.resolve(process.cwd(), p));
}

async function postToMarketplace(listing) {
  const runDir = await makeRunDir('marketplace');

  if (!listing || typeof listing !== 'object') return { ok: false, message: 'Invalid payload' };
  if (!listing.title || !listing.description) return { ok: false, message: 'title and description are required' };

  const images = absPaths(listing.imagePaths);

  let page;
  try {
    page = await newTab();                      // NEW TAB in same Chrome window

    // 1) Go to create page
    await page.goto('https://www.facebook.com/marketplace/create/item', { waitUntil: 'networkidle2', timeout: 60000 });
    await page.screenshot({ path: path.join(runDir, '01-landed.png') });

    // 2) If login needed, wait for you to log in once (profile persists)
    const needsLogin = await page.$('input[name="email"], input#email');
    if (needsLogin) {
      console.log('[BOT] Login required — log in in the visible window.');
      await page.screenshot({ path: path.join(runDir, '02-login.png') });
      await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 180000 }).catch(()=>{});
      await page.goto('https://www.facebook.com/marketplace/create/item', { waitUntil: 'networkidle2' });
      await page.screenshot({ path: path.join(runDir, '03-after-login.png') });
    }

    // 3) Fill Title
    const titleSel = 'input[aria-label="Title"], input[name="title"], input[aria-label*="title" i]';
    await page.waitForSelector(titleSel, { timeout: 30000 });
    await page.click(titleSel);
    await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
    await page.type(titleSel, String(listing.title), { delay: 15 });
    await page.screenshot({ path: path.join(runDir, '04-title.png') });

    // 4) Price (optional)
    if (listing.price != null && String(listing.price).trim() !== '') {
      const priceSel = 'input[aria-label="Price"], input[name="price"], input[aria-label*="price" i]';
      const priceField = await page.$(priceSel);
      if (priceField) {
        await page.click(priceSel);
        await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
        await page.type(priceSel, String(listing.price), { delay: 15 });
        await page.screenshot({ path: path.join(runDir, '05-price.png') });
      }
    }

    // 5) Description
    const descSel = 'textarea[aria-label="Description"], textarea[name="description"], [role="textbox"][contenteditable="true"]';
    const descField = await page.$(descSel);
    if (!descField) throw new Error('Description field not found');
    if (descSel.includes('contenteditable')) {
      await page.click(descSel);
      await page.keyboard.type(String(listing.description), { delay: 10 });
    } else {
      await page.click(descSel);
      await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
      await page.type(descSel, String(listing.description), { delay: 10 });
    }
    await page.screenshot({ path: path.join(runDir, '06-description.png') });

    // 6) Images (optional)
    if (images.length) {
      const fileInput = await page.$('input[type="file"]');
      if (fileInput) {
        await fileInput.uploadFile(...images);
        await sleep(3000);
        await page.screenshot({ path: path.join(runDir, '07-images.png') });
      }
    }

    // 7) Publish (optional)
    if (SHOULD_PUBLISH) {
      // try common labels; marketplace flow can vary
      const publishClicked =
        (await page.$x("//div[@role='button'][.//span[contains(.,'Publish')]]")).length &&
        await page.$eval("//div[@role='button'][.//span[contains(.,'Publish')]]", el => el.click());
      await sleep(3000);
      await page.screenshot({ path: path.join(runDir, '10-published.png') });
    }

    return { ok: true, message: SHOULD_PUBLISH ? 'Submitted (attempted publish)' : 'Filled form (not published)', screenshots: runDir };
  } catch (e) {
    try { if (page) await page.screenshot({ path: path.join(runDir, `error.png`), fullPage: true }); } catch {}
    return { ok: false, message: e.message, screenshots: runDir };
  } finally {
    try { if (page) await page.close(); } catch {}
  }
}

module.exports = { postToMarketplace };
