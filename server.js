require('dotenv').config();
const express = require('express');
const cors = require('cors');

const { postToMarketplace } = require('./bot');
// const { runGoogleQuery } = require('./bot-test');

const app = express();
app.use(cors());
app.use(express.json());

// Health
app.get('/health', (req, res) => res.json({ ok: true }));

// Post listing to FB Marketplace
app.post('/post-listing', async (req, res) => {
  try {
    const result = await postToMarketplace(req.body || {});
    res.status(result.ok ? 200 : 500).json(result);
  } catch (e) {
    res.status(500).json({ ok: false, message: e.message });
  }
});

const { runLocalMarketplace } = require('./bot-test-marketplace.cdp');
app.post('/test-marketplace-bot', async (req, res) => {
  try {
    const out = await runLocalMarketplace(req.body || {});
    res.status(out.ok ? 200 : 500).json(out);
  } catch (e) {
    res.status(500).json({ ok: false, message: e.message });
  }
});

// TEST BOT (CDP attach to same window)
const { runGoogleQuery } = require('./bot-test.cdp');
app.post('/test-bot', async (req, res) => {
  const q = (req.body && req.body.query);
  const out = await runGoogleQuery(q);
  res.status(out.ok ? 200 : 500).json(out);
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Bot on ${PORT}`));
