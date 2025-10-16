require('dotenv').config();
const path = require('path');
const fs   = require('fs');
const { newTab } = require('./browser.cdp');

const KEEP_TAB_OPEN = (process.env.KEEP_TAB_OPEN || 'true').toLowerCase() === 'true';

const dly = (a,b)=>a+Math.floor(Math.random()*(b-a+1));
const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

async function typeSlow(locator, text, a=70, b=130){
  try { await locator.fill(''); } catch {}
  await locator.type(String(text), { delay: dly(a,b) });
}

async function revealDescriptionIfHidden(page) {
  // already visible?
  const visible = await page
    .locator('textarea[aria-label="Description"], [role="textbox"][contenteditable="true"]')
    .first().isVisible().catch(()=>false);
  if (visible) return;

  // find a collapsible trigger called "More details" (English UI)
  const triggerCandidates = [
    p => p.getByRole('button', { name: /more details|show more details|additional details/i }),
    'div[role="button"]:has-text("More details")',
    'button:has-text("More details")',
    p => p.getByText(/More details/i)
          .locator('xpath=ancestor-or-self::*[1]')
          .locator('[role="button"], button, [aria-expanded]')
  ];

  let trigger = null;
  for (const c of triggerCandidates) {
    const loc = typeof c === 'string' ? page.locator(c) : c(page);
    if (await loc.count().catch(()=>0)) { trigger = loc.first(); break; }
  }
  if (!trigger) return; // nothing to expand, continue

  // ensure in view and click to expand (if it has aria-expanded, click until true)
  try { await trigger.scrollIntoViewIfNeeded(); } catch {}
  const hasAria = await trigger.getAttribute('aria-expanded').catch(()=>null);
  if (hasAria != null) {
    for (let i=0;i<2;i++){
      const expanded = await trigger.getAttribute('aria-expanded').catch(()=>null);
      if (expanded === 'true') break;
      await trigger.click().catch(()=>{});
      await page.waitForTimeout(200);
    }
  } else {
    await trigger.click().catch(()=>{});
    await page.waitForTimeout(200);
  }

  // wait for Description to appear
  await page
    .locator('textarea[aria-label="Description"], [role="textbox"][contenteditable="true"]')
    .first().waitFor({ timeout: 3000 }).catch(()=>{});
}

async function scrollToLocator(page, locator) {
  // bring the input into view and also scroll its nearest scrollable parent
  try { await locator.scrollIntoViewIfNeeded(); } catch {}
  await page.waitForTimeout(100);
  await locator.evaluate(el => {
    let p = el.parentElement, tries = 0;
    while (p && tries++ < 12) {
      const st = getComputedStyle(p);
      if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && p.scrollHeight > p.clientHeight) {
        const r = el.getBoundingClientRect();
        const pr = p.getBoundingClientRect();
        p.scrollTop += (r.top - pr.top) - (pr.height/2 - r.height/2); // center it
        break;
      }
      p = p.parentElement;
    }
  }).catch(()=>{});
  await page.waitForTimeout(120);
}

async function pickFirstVisibleSuggestion(page, preferText) {
  const list = page.locator('[role="listbox"]:visible, [role="menu"]:visible').first();
  const hasList = await list.count().catch(()=>0);
  if (!hasList) return false;

  let opts = list.locator('[role="option"]:visible, [role="menuitemcheckbox"]:visible, [role="menuitemradio"]:visible');
  if (preferText) {
    const exact = opts.filter({ hasText: new RegExp(`^${esc(preferText)}`, 'i') }).first();
    if (await exact.count()) { await exact.scrollIntoViewIfNeeded(); await exact.click(); return true; }
  }
  const first = opts.first();
  if (await first.count()) { await first.scrollIntoViewIfNeeded(); await first.click(); return true; }
  return false;
}

async function selectLocation(page, locationInput, text) {
  await scrollToLocator(page, locationInput);
  await locationInput.click();
  await typeSlow(locationInput, text, 20, 30);
  await page.waitForTimeout(250);

  // Try up to a few cycles: if list not visible, nudge with ArrowDown, then try clicking
  for (let i = 0; i < 5; i++) {
    const clicked = await pickFirstVisibleSuggestion(page, text);
    if (clicked) return true;
    await locationInput.press('ArrowDown').catch(()=>{});
    await page.waitForTimeout(160);
  }
  // Final fallback: ArrowDown + Enter
  await locationInput.press('ArrowDown').catch(()=>{});
  await page.waitForTimeout(120);
  await locationInput.press('Enter').catch(()=>{});
  return true;
}

async function typeSlow(locator, text, a=30, b=50){
  try { await locator.fill(''); } catch {}
  await locator.type(String(text), { delay: dly(a,b) });
}
async function clickIfExists(locator){
  if (await locator.count().catch(()=>0)) await locator.first().click().catch(()=>{});
}

/** Pick from a listbox/menu by exact text first, then contains; returns true if clicked */
async function chooseFromList(page, desired){
  const list = page.locator('[role="listbox"], [role="menu"]');
  await list.first().waitFor({ timeout: 4000 }).catch(()=>{});
  const opts = list.locator('[role="option"], [role="menuitemcheckbox"], [role="menuitemradio"]');

  // 1) exact (case-insensitive)
  const exact = opts.filter({ hasText: new RegExp(`^${esc(desired)}$`, 'i') }).first();
  if (await exact.count()) { await exact.scrollIntoViewIfNeeded(); await exact.click(); return true; }

  // 2) flexible variants for "&"
  const amp = desired.replace(/&/g, '\\s*&\\s*').replace(/\s+/g,'\\s+');
  const and = desired.replace(/&/g, 'and').replace(/\s+/g,'\\s+');
  const reFlex = new RegExp(amp + '|' + and, 'i');
  const flex = opts.filter({ hasText: reFlex }).first();
  if (await flex.count()) { await flex.scrollIntoViewIfNeeded(); await flex.click(); return true; }

  // 3) substring fallback
  const contains = opts.filter({ hasText: new RegExp(esc(desired), 'i') }).first();
  if (await contains.count()) { await contains.scrollIntoViewIfNeeded(); await contains.click(); return true; }

  return false;
}

/** Open a combobox/button by label text and pick desired option; verifies the selection */
async function pickCombo(page, labelText, desired, verifyContainsRe){
  // open the trigger near label
  const trigger =
    page.getByRole('combobox', { name: new RegExp(labelText,'i') }).first()
      .or(page.getByRole('button', { name: new RegExp(labelText,'i') }).first())
      .or(page.locator(`[aria-label="${labelText}"]`).first());

  await clickIfExists(trigger);
  if (desired && desired.trim()){
    // clear filter box if present (many menus focus a hidden filter)
    await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
    await page.keyboard.press('Backspace');
    await page.keyboard.type(desired, { delay: dly(5,7) });
    await page.waitForTimeout(300);
    await chooseFromList(page, desired);
  } else {
    // no desired text: pick first visible option
    const first = page.locator('[role="listbox"], [role="menu"]')
      .locator('[role="option"], [role="menuitemcheckbox"], [role="menuitemradio"]').first();
    await first.scrollIntoViewIfNeeded().catch(()=>{});
    await first.click().catch(()=>{});
  }

  // simple verification: the trigger now shows desired text
  if (verifyContainsRe) {
    const label = await trigger.innerText().catch(()=> '');
    if (!verifyContainsRe.test(label || '')) {
      // try again quickly (sometimes the first click lands on a group)
      await clickIfExists(trigger);
      await page.waitForTimeout(200);
      await chooseFromList(page, desired);
    }
  }
}

async function fillMarketplace(page, listing){
  // page ready
  await page.waitForLoadState('domcontentloaded');
  await page.waitForSelector('text=Item for sale', { timeout: 20000 }).catch(()=>{});
  await page.waitForSelector('text=Title',        { timeout: 20000 });

  // Title
  const title = page.getByPlaceholder(/title/i).first().or(page.getByLabel(/title/i));
  await typeSlow(title, listing.title);

  // Price (optional)
  if (listing.price != null && String(listing.price).trim() !== ''){
    const price = page.getByPlaceholder(/price/i).first().or(page.getByLabel(/price/i));
    await typeSlow(price, String(listing.price), 5, 10);
  }

  // Description
  await revealDescriptionIfHidden(page);

  const desc = page
    .getByPlaceholder(/description/i).first()
    .or(page.getByLabel(/description/i))
    .or(page.getByRole('textbox', { name: /description/i }))
    .or(page.locator('[role="textbox"][contenteditable="true"]').first());
  await typeSlow(desc, listing.description, 1, 2);

  // ✅ Category FIRST (otherwise Location stays hidden)
  const wantCategory = (listing.categoryLabel || listing.category || 'Electronics & computers').trim();
  await pickCombo(page, 'Category', wantCategory, new RegExp('Electronics|Computers|Phones','i'));

  // Condition (optional)
  if (listing.conditionLabel || listing.condition) {
    const wantCond = (listing.conditionLabel || listing.condition).trim();
    await pickCombo(page, 'Condition', wantCond);
  }

  // Location (appears after Category)
    if (listing.location) {
    const location = page
        .getByPlaceholder(/location/i).first()
        .or(page.getByLabel(/location/i))
        .or(page.getByRole('combobox', { name: /location/i }).first());

    await selectLocation(page, location, listing.location);

    // If FB still shows the red "Please enter a valid location" warning, force-pick again
    if (await page.getByText(/Please enter a valid location/i).count().catch(()=>0)) {
        await location.click();
        await page.waitForTimeout(150);
        await selectLocation(page, location, listing.location);
    }
    }


  // Photos (optional)
  if (Array.isArray(listing.imagePaths) && listing.imagePaths.length) {
    const fileInput = page.locator('input[type="file"]');
    if (await fileInput.count()) {
      await fileInput.first().setInputFiles(listing.imagePaths);
      await page.waitForTimeout(1200);
    }
  }

  // Next → Publish/Post
  for (let i=0;i<3;i++){
    const nextBtn = page.getByRole('button', { name: /next/i });
    if (await nextBtn.count()) { await nextBtn.first().click(); await page.waitForTimeout(600); }
  }
  await clickIfExists(page.getByRole('button', { name: /publish|post/i }));
}

// exported runner
async function runLocalMarketplace(listing){
  const stamp = new Date().toISOString().replace(/[:.]/g,'-');
  const dir   = path.join(__dirname,'screens',`fb-${stamp}`);
  await fs.promises.mkdir(dir,{recursive:true});

  if (!listing?.title || !listing?.description) {
    return { ok:false, message:'listing requires {title, description}' };
  }
  if (Array.isArray(listing.imagePaths)) {
    listing.imagePaths = listing.imagePaths.map(p => path.isAbsolute(p) ? p : path.resolve(process.cwd(), p));
  }

  const page = await newTab();
  try {
    await page.goto('https://www.facebook.com/marketplace/create/item', { waitUntil:'domcontentloaded', timeout:60000 });

    if (await page.locator('input[name="email"], input#email').count()){
      console.log('[BOT] Please log in on Facebook; the bot will continue afterwards.');
      await page.waitForNavigation({ waitUntil:'networkidle', timeout:180000 }).catch(()=>{});
      await page.goto('https://www.facebook.com/marketplace/create/item', { waitUntil:'domcontentloaded', timeout:60000 });
    }

    await fillMarketplace(page, listing);

    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(dir,'after-submit.png'), fullPage:true });
    return { ok:true, message:'Filled Marketplace form (picked exact category + selected location).', screenshots:dir };
  } catch (e) {
    try { await page.screenshot({ path: path.join(dir,'error.png'), fullPage:true }); } catch {}
    return { ok:false, message:e.message, screenshots:dir };
  } finally {
    if (!KEEP_TAB_OPEN) { try { await page.close(); } catch {} }
  }
}

module.exports = { runLocalMarketplace };