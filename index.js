// index.js
require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const { postListing } = require('./bot');

const app = express();
app.use(cors());
app.use(bodyParser.json({ limit: '10mb' }));

app.post('/post-listing', async (req, res) => {
  try {
    const listing = req.body;
    // Validate minimum fields
    if (!listing.title || !listing.description || !listing.imagePaths) {
      return res.status(400).json({ ok: false, message: 'title, description and imagePaths required' });
    }

    // Call bot
    const result = await postListing(listing);
    return res.json(result);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ ok: false, message: String(err) });
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Puppeteer bot service running on port ${PORT}`));
