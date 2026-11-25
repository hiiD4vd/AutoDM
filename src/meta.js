// Minimal Instagram Graph API client.
//   Public reply:   POST /{comment-id}/replies         { message }
//   Private reply:  POST /{ig-user-id}/messages        { recipient: { comment_id }, message }
//   Send DM:        POST /{ig-user-id}/messages        { recipient: { id: IGSID }, message }
//   User profile:   GET  /{igsid}?fields=username,is_user_follow_business
//   Posts:          GET  /{ig-user-id}/media?fields=...
//   Profile:        GET  /{ig-user-id}?fields=followers_count,...
//   Comments:       GET  /{media-id}/comments (Rewind)
// Private reply + public reply were verified live on graph.facebook.com (2026-12-08).
// In dry-run mode nothing is SENT (reads still happen); each POST is pushed to `outbox` instead.

export class MetaError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

// Message builders (Instagram Messaging format).
export const msg = {
  text: (text) => ({ text }),
  postbackButton: (text, label, payload) => ({
    attachment: {
      type: 'template',
      payload: { template_type: 'button', text, buttons: [{ type: 'postback', title: label, payload }] },
    },
  }),
  // Up to 3 buttons: {type:'web_url', title, url} or {type:'postback', title, payload}.
  buttons: (text, buttons) => ({
    attachment: { type: 'template', payload: { template_type: 'button', text, buttons } },
  }),
  linkButton: (text, label, url) => ({
    attachment: {
      type: 'template',
      payload: { template_type: 'button', text, buttons: [{ type: 'web_url', title: label, url }] },
    },
  }),
};

// apiHost: "graph.instagram.com" for Instagram-login tokens, "graph.facebook.com" for tokens from
// Facebook Login for Business / Unified login. `npm run check-token` tells you which one your token uses.
export function createMetaClient({ token, igUserId, apiHost = 'graph.instagram.com', apiVersion = 'v23.0', dryRun = false, outbox = [], fetchImpl = fetch }) {
  const base = `https://${apiHost}/${apiVersion}`;

  async function call(method, path, payload) {
    const res = await fetchImpl(`${base}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const text = await res.text();
    if (!res.ok) throw new MetaError(`Meta API ${res.status} on ${path.split('?')[0]}`, res.status, text);
    return text ? JSON.parse(text) : {};
  }

  async function post(path, payload) {
    if (dryRun) {
      outbox.push({ path, payload });
      return { dryRun: true };
    }
    return call('POST', path, payload);
  }

  const asMessage = (m) => (typeof m === 'string' ? msg.text(m) : m);

  return {
    outbox,
    dryRun,
    publicReply(commentId, message) {
      return post(`/${encodeURIComponent(commentId)}/replies`, { message });
    },
    privateReply(commentId, message) {
      return post(`/${encodeURIComponent(igUserId)}/messages`, { recipient: { comment_id: commentId }, message: asMessage(message) });
    },
    sendMessage(igsid, message) {
      return post(`/${encodeURIComponent(igUserId)}/messages`, { recipient: { id: igsid }, message: asMessage(message) });
    },
    getUser(igsid) {
      return call('GET', `/${encodeURIComponent(igsid)}?fields=username,is_user_follow_business`);
    },
    async listMedia(limit = 24) {
      const r = await call(
        'GET',
        `/${encodeURIComponent(igUserId)}/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count&limit=${limit}`,
      );
      return r.data ?? [];
    },
    getMedia(mediaId) {
      return call('GET', `/${encodeURIComponent(mediaId)}?fields=id,timestamp,caption,media_url,thumbnail_url`);
    },
    // Incoming DMs from the most recently active conversations (newest conversations first).
    // Used instead of messaging webhooks: a tapped button shows up here as a message with the button's title.
    async listInbox(conversations = 25, perConversation = 5) {
      const r = await call(
        'GET',
        `/${encodeURIComponent(igUserId)}/conversations?platform=instagram&limit=${conversations}&fields=messages.limit(${perConversation}){id,from,created_time,message}`,
      );
      const out = [];
      for (const c of r.data ?? []) {
        for (const m of c.messages?.data ?? []) {
          if (!m.from?.id || m.from.id === igUserId) continue;
          out.push({ mid: m.id, from: m.from.id, at: Date.parse(m.created_time), text: m.message ?? '' });
        }
      }
      return out;
    },
    getProfile() {
      return call('GET', `/${encodeURIComponent(igUserId)}?fields=username,followers_count,media_count,profile_picture_url`);
    },
    // Comments on one post, newest first (used by Rewind). Only top-level comments.
    async listComments(mediaId, limit = 100) {
      const r = await call('GET', `/${encodeURIComponent(mediaId)}/comments?fields=id,text,timestamp,from,username&limit=${limit}`);
      return r.data ?? [];
    },
  };
}
