// Storage. One row per comment ID: the primary key is what makes
// "handle each comment exactly once" hold across Meta's webhook retries.
// D1 is production; the memory store implements only what handler.js needs (tests/simulator).
import { normalizeAutomation } from './config.js';

const DAY = 24 * 60 * 60 * 1000;

// Rows written by older versions are upgraded on read; a broken row is skipped, not fatal.
function readAutomation(json) {
  try {
    return normalizeAutomation(JSON.parse(json), 'automation');
  } catch (err) {
    console.error('skipping unreadable automation', err.message);
    return null;
  }
}

export function createD1Store(db) {
  const run = (sql, ...args) => db.prepare(sql).bind(...args).run();
  const first = (sql, ...args) => db.prepare(sql).bind(...args).first();
  const all = async (sql, ...args) => (await db.prepare(sql).bind(...args).all()).results ?? [];

  return {
    // ---- comments (handler) ----
    async claimComment(row) {
      const res = await run(
        `INSERT OR IGNORE INTO comments
           (comment_id, automation_id, media_id, from_id, from_username, comment_at, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'processing', ?, ?)`,
        row.commentId, row.automationId, row.mediaId, row.fromId, row.fromUsername, row.commentAt, row.now, row.now,
      );
      return (res.meta?.changes ?? 0) > 0;
    },
    async update(commentId, fields) {
      const keys = Object.keys(fields);
      await run(`UPDATE comments SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE comment_id = ?`, ...keys.map((k) => fields[k]), commentId);
    },
    async countPrivateSince(ts) {
      return (await first(`SELECT COUNT(*) AS n FROM comments WHERE sent_at >= ?`, ts))?.n ?? 0;
    },
    async listQueued(limit) {
      return all(`SELECT * FROM comments WHERE status = 'queued' ORDER BY created_at ASC LIMIT ?`, limit);
    },
    async hasSentTo(automationId, fromId) {
      const r = await first(
        `SELECT 1 AS x FROM comments WHERE automation_id = ? AND from_id = ? AND status IN ('sent','queued') LIMIT 1`,
        automationId, fromId,
      );
      return Boolean(r);
    },

    // ---- contacts & events (handler) ----
    async touchContact({ igsid, username = null, follows = null, now }) {
      await run(
        `INSERT INTO contacts (igsid, username, follows, first_seen, last_seen) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(igsid) DO UPDATE SET
           username = COALESCE(excluded.username, contacts.username),
           follows = COALESCE(excluded.follows, contacts.follows),
           last_seen = excluded.last_seen`,
        igsid, username, follows, now, now,
      );
    },
    async getContact(igsid) {
      return first(`SELECT * FROM contacts WHERE igsid = ?`, igsid);
    },
    // Marks that we asked this person for their email (or clears it with automationId = null).
    async setPending(igsid, automationId, now) {
      await run(
        `INSERT INTO contacts (igsid, first_seen, last_seen, pending, pending_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(igsid) DO UPDATE SET pending = excluded.pending, pending_at = excluded.pending_at`,
        igsid, now, now, automationId, automationId ? now : null,
      );
    },
    async saveEmail(igsid, email, now) {
      await run(`UPDATE contacts SET email = ?, pending = NULL, pending_at = NULL, last_seen = ? WHERE igsid = ?`, email, now, igsid);
    },
    // The automation behind this person's most recent comment (the one whose button they can tap).
    async lastCommentAutomation(igsid, since) {
      return (await first(`SELECT automation_id FROM comments WHERE from_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 1`, igsid, since))?.automation_id ?? null;
    },
    async hasEventSince(igsid, kind, detail, since) {
      return Boolean(await first(`SELECT 1 AS x FROM events WHERE igsid = ? AND kind = ? AND detail = ? AND created_at >= ? LIMIT 1`, igsid, kind, detail, since));
    },
    async logEvent({ automationId = null, igsid = null, kind, status, detail = null, now }) {
      await run(
        `INSERT INTO events (automation_id, igsid, kind, status, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
        automationId, igsid, kind, status, detail, now,
      );
    },

    // ---- automations & settings ----
    async listAutomations() {
      const rows = await all(`SELECT data FROM automations ORDER BY created_at ASC`);
      return rows.map((r) => readAutomation(r.data)).filter(Boolean);
    },
    async getAutomation(id) {
      const r = await first(`SELECT data FROM automations WHERE id = ?`, id);
      return r ? readAutomation(r.data) : null;
    },
    async saveAutomation(a, now) {
      await run(
        `INSERT INTO automations (id, data, created_at, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
        a.id, JSON.stringify(a), now, now,
      );
    },
    async deleteAutomation(id) {
      await run(`DELETE FROM automations WHERE id = ?`, id);
    },
    async countAutomations() {
      return (await first(`SELECT COUNT(*) AS n FROM automations`))?.n ?? 0;
    },
    async getSetting(key) {
      return (await first(`SELECT value FROM settings WHERE key = ?`, key))?.value ?? null;
    },
    async setSetting(key, value) {
      await run(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, key, String(value));
    },

    // ---- metrics ----
    async recordFollowers(day, followers) {
      await run(`INSERT INTO metrics_daily (day, followers) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET followers = excluded.followers`, day, followers);
    },
    async followersOnOrBefore(day) {
      return (await first(`SELECT followers FROM metrics_daily WHERE day <= ? ORDER BY day DESC LIMIT 1`, day))?.followers ?? null;
    },

    // Totals for a time window [from, to): DMs (private replies + DMs), link clicks, leads (emails).
    async totals(from, to) {
      const c = await first(`SELECT COUNT(*) AS n FROM comments WHERE sent_at >= ? AND sent_at < ?`, from, to);
      const e = await all(
        `SELECT kind, COUNT(*) AS n FROM events WHERE created_at >= ? AND created_at < ? AND status IN ('sent','ok','dry_run') GROUP BY kind`,
        from, to,
      );
      const k = Object.fromEntries(e.map((r) => [r.kind, r.n]));
      const queued = await first(`SELECT COUNT(*) AS n FROM comments WHERE status = 'queued'`);
      return {
        dms: (c?.n ?? 0) + (k.link ?? 0) + (k.follow_gate ?? 0) + (k.email_ask ?? 0),
        clicks: k.click ?? 0,
        leads: k.email ?? 0,
        queued: queued?.n ?? 0,
      };
    },
    // All-time numbers per automation, for the automations table.
    async statsByAutomation(since = 0) {
      const comments = await all(
        `SELECT automation_id, COUNT(*) AS total,
                SUM(status = 'sent') AS sent, SUM(status = 'failed') AS failed, SUM(status = 'queued') AS queued
           FROM comments WHERE created_at >= ? GROUP BY automation_id`,
        since,
      );
      const events = await all(
        `SELECT automation_id, kind, COUNT(*) AS n FROM events
          WHERE created_at >= ? AND status IN ('sent','ok','dry_run') GROUP BY automation_id, kind`,
        since,
      );
      const out = {};
      const get = (id) =>
        (out[id] ??= { total: 0, sent: 0, failed: 0, queued: 0, dm_keyword: 0, button: 0, follow_gate: 0, email_ask: 0, email: 0, link: 0, click: 0 });
      for (const r of comments) Object.assign(get(r.automation_id), { total: r.total, sent: r.sent ?? 0, failed: r.failed ?? 0, queued: r.queued ?? 0 });
      for (const r of events) if (r.automation_id) get(r.automation_id)[r.kind] = r.n;
      for (const s of Object.values(out)) s.dms = s.sent + s.link + s.follow_gate + s.email_ask;
      return out;
    },
    // Per-day series for the analytics chart (UTC days).
    async daily(days, now = Date.now()) {
      const from = Math.floor(now / DAY) * DAY - (days - 1) * DAY;
      const c = await all(`SELECT sent_at / ${DAY} AS d, COUNT(*) AS n FROM comments WHERE sent_at >= ? GROUP BY d`, from);
      const e = await all(
        `SELECT created_at / ${DAY} AS d, kind, COUNT(*) AS n FROM events
          WHERE created_at >= ? AND status IN ('sent','ok','dry_run') GROUP BY d, kind`,
        from,
      );
      const rows = [];
      for (let i = 0; i < days; i++) {
        const d = Math.floor(from / DAY) + i;
        rows.push({ day: new Date(d * DAY).toISOString().slice(0, 10), dms: 0, clicks: 0, leads: 0 });
      }
      const at = (d) => rows[Math.floor(d) - Math.floor(from / DAY)];
      for (const r of c) if (at(r.d)) at(r.d).dms += r.n;
      for (const r of e) {
        const row = at(r.d);
        if (!row) continue;
        if (['link', 'follow_gate', 'email_ask'].includes(r.kind)) row.dms += r.n;
        if (r.kind === 'click') row.clicks += r.n;
        if (r.kind === 'email') row.leads += r.n;
      }
      return rows;
    },
    async recentComments(limit = 100) {
      return all(`SELECT * FROM comments ORDER BY created_at DESC LIMIT ?`, limit);
    },
    async recentEvents(limit = 100) {
      return all(
        `SELECT e.*, c.username FROM events e LEFT JOIN contacts c ON c.igsid = e.igsid ORDER BY e.id DESC LIMIT ?`,
        limit,
      );
    },
    async listContacts(limit = 1000) {
      return all(`SELECT * FROM contacts ORDER BY last_seen DESC LIMIT ?`, limit);
    },
    async countContacts() {
      return (await first(`SELECT COUNT(*) AS n FROM contacts`))?.n ?? 0;
    },
  };
}

export function createMemoryStore() {
  const rows = new Map();
  const contacts = new Map();
  const events = [];
  const automations = new Map();
  const contact = (igsid, now) => contacts.get(igsid) ?? { igsid, username: null, follows: null, email: null, pending: null, pending_at: null, first_seen: now, last_seen: now };
  return {
    rows,
    contacts,
    events,
    automations,
    async claimComment(row) {
      if (rows.has(row.commentId)) return false;
      rows.set(row.commentId, {
        comment_id: row.commentId,
        automation_id: row.automationId,
        media_id: row.mediaId,
        from_id: row.fromId,
        from_username: row.fromUsername,
        comment_at: row.commentAt,
        status: 'processing',
        created_at: row.now,
        updated_at: row.now,
        sent_at: null,
      });
      return true;
    },
    async update(commentId, fields) {
      Object.assign(rows.get(commentId), fields);
    },
    async countPrivateSince(ts) {
      return [...rows.values()].filter((r) => r.sent_at != null && r.sent_at >= ts).length;
    },
    async listQueued(limit) {
      return [...rows.values()]
        .filter((r) => r.status === 'queued')
        .sort((a, b) => a.created_at - b.created_at)
        .slice(0, limit);
    },
    async hasSentTo(automationId, fromId) {
      return [...rows.values()].some((r) => r.automation_id === automationId && r.from_id === fromId && ['sent', 'queued'].includes(r.status));
    },
    async touchContact({ igsid, username = null, follows = null, now }) {
      const c = contact(igsid, now);
      contacts.set(igsid, { ...c, username: username ?? c.username, follows: follows ?? c.follows, last_seen: now });
    },
    async getContact(igsid) {
      return contacts.get(igsid) ?? null;
    },
    async setPending(igsid, automationId, now) {
      contacts.set(igsid, { ...contact(igsid, now), pending: automationId, pending_at: automationId ? now : null });
    },
    async saveEmail(igsid, email, now) {
      contacts.set(igsid, { ...contact(igsid, now), email, pending: null, pending_at: null, last_seen: now });
    },
    async lastCommentAutomation(igsid, since) {
      const r = [...rows.values()].filter((x) => x.from_id === igsid && x.created_at >= since).sort((a, b) => b.created_at - a.created_at)[0];
      return r?.automation_id ?? null;
    },
    async hasEventSince(igsid, kind, detail, since) {
      return events.some((e) => e.igsid === igsid && e.kind === kind && e.detail === detail && e.created_at >= since);
    },
    async logEvent(e) {
      events.push({ automation_id: e.automationId ?? null, igsid: e.igsid ?? null, kind: e.kind, status: e.status, detail: e.detail ?? null, created_at: e.now });
    },
    async saveAutomation(a) {
      automations.set(a.id, a);
    },
  };
}
