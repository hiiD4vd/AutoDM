// PLACEHOLDER legal pages. Meta requires both URLs before the app can go Live.
// Replace the text with your own policy and review it yourself; this is not legal advice.

const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:680px;margin:40px auto;padding:0 16px;color:#222}</style>
</head><body><h1>${title}</h1>${body}</body></html>`;

export const PRIVACY_HTML = page(
  'Privacy policy',
  `<p>This bot replies to comments on our Instagram posts. When you comment a keyword, we store your
Instagram-scoped user ID, username, the comment ID and the time, so we can send you one direct message
with the link you asked for and avoid sending it twice. If you reply to our message with your email
address, we store that email so we can send you what you asked for and, where you agreed, follow up by email.</p>
<p>We do not sell this data or share it with third parties. Records are kept for up to 90 days.</p>
<p>To have your data deleted, see <a href="/data-deletion">data deletion</a>.</p>`,
);

export const DELETION_HTML = page(
  'Data deletion',
  `<p>To delete the data this bot stores about you, send a direct message to
<a href="https://instagram.com/promptedsite">@promptedsite</a> on Instagram with the words "delete my data".
We remove your records within 30 days and confirm by reply.</p>`,
);
