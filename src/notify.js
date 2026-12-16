'use strict';
const fs = require('node:fs');

/**
 * Fire-and-forget Telegram notification. Never throws to the caller.
 */
function notifyTelegram(settings, { caption, photoPath }) {
  const token = settings.telegram_bot_token;
  const chatId = settings.telegram_chat_id;
  if (!token || !chatId) return;
  const run = async () => {
    try {
      if (photoPath && fs.existsSync(photoPath)) {
        const form = new FormData();
        form.append('chat_id', chatId);
        form.append('caption', caption || '');
        form.append('photo', new Blob([fs.readFileSync(photoPath)]), 'receipt.jpg');
        await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: form });
      } else {
        await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, text: caption || '' }),
        });
      }
    } catch (error) {
      console.error('[telegram] notify failed:', error.message);
    }
  };
  setImmediate(run);
}

module.exports = { notifyTelegram };
