// utils.js
const fs = require('fs');

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

async function humanType(page, selectorOrHandle, text, { minDelay = 60, maxDelay = 180, mistakeProb = 0.04 } = {}) {
  // selectorOrHandle: string selector or ElementHandle
  let handle = null;
  if (typeof selectorOrHandle === 'string') {
    handle = await page.$(selectorOrHandle);
    if (!handle) throw new Error('Element not found for selector: ' + selectorOrHandle);
  } else {
    handle = selectorOrHandle;
  }

  await handle.focus();

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const delay = rand(minDelay, maxDelay);
    await page.keyboard.type(ch, { delay });

    // small chance to make a mistake, backspace, and retype correctly
    if (Math.random() < mistakeProb && i < text.length - 1) {
      // press a wrong char
      const wrong = String.fromCharCode(97 + Math.floor(Math.random() * 26));
      await page.keyboard.type(wrong, { delay: rand(80, 160) });
      await sleep(rand(80, 220));
      await page.keyboard.press('Backspace');
      await sleep(rand(60, 180));
      // retype the real char (ch)
      // already typed ch, so continue
    }
  }
  await sleep(rand(150, 600));
}

async function moveMouseRandomly(page, times = 3) {
  const viewport = page.viewport();
  const width = (viewport && viewport.width) || 1200;
  const height = (viewport && viewport.height) || 900;
  for (let i = 0; i < times; i++) {
    const x = Math.floor(Math.random() * width);
    const y = Math.floor(Math.random() * height);
    try {
      await page.mouse.move(x, y, { steps: rand(8, 18) });
    } catch (e) {}
    await sleep(rand(200, 800));
  }
}

function ensureDir(path) {
  if (!fs.existsSync(path)) fs.mkdirSync(path, { recursive: true });
}

module.exports = { sleep, rand, humanType, moveMouseRandomly, ensureDir };
