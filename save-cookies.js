// save-cookies.js
require('dotenv').config();
const fs = require('fs');
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

const COOKIE_PATH = process.env.COOKIE_PATH || './cookies.json';

(async () => {
  const browser = await puppeteer.launch({ headless: false, defaultViewport: null });
  const page = await browser.newPage();
  await page.goto('https://www.facebook.com', { waitUntil: 'networkidle2' });
  console.log('Please log in to Facebook in the opened browser. After you are logged in, press ENTER here to save cookies.');

  process.stdin.resume();
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', async function () {
    try {
      const cookies = await page.cookies();
      fs.writeFileSync(COOKIE_PATH, JSON.stringify(cookies, null, 2));
      console.log('Cookies saved to', COOKIE_PATH);
    } catch (e) {
      console.error('Failed to save cookies:', e);
    } finally {
      await browser.close();
      process.exit(0);
    }
  });
})();
