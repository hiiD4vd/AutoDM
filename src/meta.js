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

