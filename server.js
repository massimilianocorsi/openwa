require('dotenv').config();
const { create } = require('@open-wa/wa-automate');
const express = require('express');
const basicAuth = require('express-basic-auth');
const axios = require('axios');

const app = express();
app.use(express.json());

// --- Optional basic auth to protect the REST API ---
if (process.env.API_USER && process.env.API_PASS) {
  app.use(
    basicAuth({
      users: { [process.env.API_USER]: process.env.API_PASS },
      challenge: true,
    })
  );
}

let waClient = null;

// -------------------------------------------------------
// REST API – called by n8n to send messages
// -------------------------------------------------------

/**
 * POST /send-text
 * Body: { "to": "393331234567@c.us", "message": "Hello!" }
 */
app.post('/send-text', async (req, res) => {
  const { to, message } = req.body;
  if (!to || !message) {
    return res.status(400).json({ error: 'Missing "to" or "message"' });
  }
  if (!waClient) {
    return res.status(503).json({ error: 'WhatsApp client not ready yet' });
  }
  try {
    const result = await waClient.sendText(to, message);
    res.json({ success: true, messageId: result });
  } catch (err) {
    console.error('send-text error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /send-image
 * Body: { "to": "393331234567@c.us", "url": "https://...", "caption": "optional" }
 */
app.post('/send-image', async (req, res) => {
  const { to, url, caption = '' } = req.body;
  if (!to || !url) {
    return res.status(400).json({ error: 'Missing "to" or "url"' });
  }
  if (!waClient) {
    return res.status(503).json({ error: 'WhatsApp client not ready yet' });
  }
  try {
    const result = await waClient.sendImage(to, url, 'image', caption);
    res.json({ success: true, messageId: result });
  } catch (err) {
    console.error('send-image error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /status
 * Returns gateway health info
 */
app.get('/status', (req, res) => {
  res.json({ ready: waClient !== null, timestamp: new Date().toISOString() });
});

// -------------------------------------------------------
// Forward incoming WhatsApp messages to n8n webhook
// -------------------------------------------------------
async function forwardToN8n(message) {
  const webhookUrl = process.env.N8N_WEBHOOK_URL;
  if (!webhookUrl) return;

  try {
    await axios.post(webhookUrl, {
      from: message.from,
      to: message.to,
      body: message.body,
      type: message.type,
      timestamp: message.timestamp,
      isGroupMsg: message.isGroupMsg,
      sender: message.sender?.pushname || message.sender?.id || message.from,
      messageId: message.id,
    });
  } catch (err) {
    console.error('Failed to forward message to n8n:', err.message);
  }
}

// -------------------------------------------------------
// Start WhatsApp client
// -------------------------------------------------------
async function startWhatsApp() {
  const sessionDataPath = process.env.SESSION_DATA_PATH || './.wa-session';
  const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium';

  await create({
    sessionId: 'n8n-gateway',
    sessionDataPath,
    headless: true,
    useChrome: true,
    executablePath,
    // Chromium flags for running inside Docker
    chromiumArgs: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage'
    ],
    // Print QR code in terminal for first login
    qrTimeout: 0,
    authTimeout: 0,
    killProcessOnBrowserClose: true,
    throwOnAsleep: false,
    onLoadingScreen: (percent, message) => {
      console.log(`Loading: ${percent}% – ${message}`);
    },
  }).then((client) => {
    waClient = client;
    console.log('WhatsApp client ready');

    client.onMessage(async (message) => {
      console.log(`[MSG] from=${message.from} type=${message.type}`);
      await forwardToN8n(message);
    });

    client.onStateChanged((state) => {
      console.log('WhatsApp state changed:', state);
      if (state === 'CONFLICT' || state === 'UNLAUNCHED') {
        client.forceRefocus();
      }
    });
  });
}

// -------------------------------------------------------
// Boot
// -------------------------------------------------------
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Gateway REST API listening on port ${PORT}`);
});

startWhatsApp().catch((err) => {
  console.error('Failed to start WhatsApp:', err.message || err);
  setTimeout(() => {
    startWhatsApp().catch((retryErr) => {
      console.error('Retry failed:', retryErr.message || retryErr);
    });
  }, 15000);
});
