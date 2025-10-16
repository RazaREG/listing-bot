// browser.js — single Chrome instance, new tabs per run
require('dotenv').config();
const path = require('path');
const puppeteer = require('puppeteer-extra');
const Stealth = require('puppeteer-extra-plugin-stealth');
puppeteer.use(Stealth());

const HEADLESS = (process.env.HEADLESS || 'false').toLowerCase() === 'true';
const USER_DATA_DIR = process.env.USER_DATA_DIR || path.resolve(__dirname, '.puppeteer-profile');
const CHROME_PATH = process.env.CHROME_PATH && process.env.CHROME_PATH.trim() ? process.env.CHROME_PATH : undefined;

let sharedBrowser = null;

async function getBrowser() {
  if (sharedBrowser && sharedBrowser.isConnected()) return sharedBrowser;

  const launchOpts = {
    headless: HEADLESS,
    userDataDir: USER_DATA_DIR,
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--lang=en-US,en',
      '--start-maximized'
    ],
    defaultViewport: null
  };
  if (CHROME_PATH) launchOpts.executablePath = CHROME_PATH;

  sharedBrowser = await puppeteer.launch(launchOpts);
  return sharedBrowser;
}

async function newTab() {
  const browser = await getBrowser();
  const page = await browser.newPage();
  await page.bringToFront();
  await page.setViewport({ width: 1366, height: 900 });
  page.setDefaultTimeout(30000);
  return page;
}

module.exports = { getBrowser, newTab };
