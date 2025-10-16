// browser.cdp.js — robust attach to your existing Chrome (same window, new tabs)
require('dotenv').config();
const { chromium } = require('playwright-core');
const axios = require('axios');

const BASE = (process.env.BROWSER_URL || '').replace(/\/+$/, ''); // e.g. http://127.0.0.1:9333
const KEEPALIVE_MS = Number(process.env.CDP_KEEPALIVE_MS || 30000);

let shared = null;
let keepAliveTimer = null;

async function resolveWsEndpoint() {
  if (!BASE) throw new Error('BROWSER_URL not set (e.g. http://127.0.0.1:9333)');
  const { data } = await axios.get(`${BASE}/json/version`, { timeout: 2000 });
  if (!data || !data.webSocketDebuggerUrl) {
    throw new Error('DevTools JSON missing webSocketDebuggerUrl');
  }
  return data.webSocketDebuggerUrl;
}

async function attach() {
  // This fetch also "wakes" the DevTools server (same effect as you manually refreshing /json/version)
  const ws = await resolveWsEndpoint();
  const b = await chromium.connectOverCDP(ws);
  b.on('disconnected', () => {
    shared = null;              // drop stale handle
    if (keepAliveTimer) clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  });
  // lightweight keep-alive so the port doesn’t go idle
  if (!keepAliveTimer && KEEPALIVE_MS > 0) {
    keepAliveTimer = setInterval(async () => {
      try { await axios.get(`${BASE}/json/version`, { timeout: 1000 }); } catch (_) {}
    }, KEEPALIVE_MS).unref?.();
  }
  return b;
}

async function getBrowser() {
  if (shared && shared.isConnected()) return shared;
  shared = await attach();
  return shared;
}

async function newTab() {
  const browser = await getBrowser();
  const ctx = browser.contexts()[0] || await browser.newContext(); // same window/profile
  const page = await ctx.newPage();                                // NEW TAB in that window
  await page.bringToFront();
  page.setDefaultTimeout(30000);
  return page;
}

module.exports = { newTab, getBrowser };
