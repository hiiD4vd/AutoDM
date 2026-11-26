// Checks an Instagram access token WITHOUT printing it, and tells you:
//   - which API host it works with (graph.instagram.com or graph.facebook.com) -> IG_API_HOST
//   - your Instagram user ID and username                                      -> IG_USER_ID
// Usage: npm run check-token   (paste the token at the hidden prompt)
// It uses the same Authorization: Bearer header as the bot, so a pass here means the bot can authenticate.
import readline from 'node:readline';

const VERSION = process.env.IG_API_VERSION || 'v23.0';

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) process.stdout.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

async function get(host, path, token) {
  const res = await fetch(`https://${host}/${VERSION}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, body };
}

const token = process.env.IG_ACCESS_TOKEN || (await askHidden('Paste access token (hidden): '));
if (!token) {
  console.error('No token given.');
  process.exit(1);
}

console.log(`\n1) graph.instagram.com (Instagram login token)`);
const ig = await get('graph.instagram.com', '/me?fields=user_id,username', token);
if (ig.ok) {
  console.log(`   OK  username=@${ig.body.username}  user_id=${ig.body.user_id}`);
  console.log(`\n=> Set in wrangler.toml:\n   IG_API_HOST = "graph.instagram.com"\n   IG_USER_ID  = "${ig.body.user_id}"`);
  process.exit(0);
}
console.log(`   no: ${ig.body?.error?.message ?? 'unknown error'}`);

console.log(`\n2) graph.facebook.com (Facebook / Unified login token)`);
const fb = await get('graph.facebook.com', '/me/accounts?fields=name,instagram_business_account{id,username}', token);
const linked = (fb.body?.data ?? []).filter((p) => p.instagram_business_account);
if (fb.ok && linked.length) {
  for (const p of linked) {
    console.log(`   OK  @${p.instagram_business_account.username}  ig_id=${p.instagram_business_account.id}  (page: ${p.name})`);
  }
  const first = linked[0].instagram_business_account;
  console.log(`\n=> Set in wrangler.toml:\n   IG_API_HOST = "graph.facebook.com"\n   IG_USER_ID  = "${first.id}"`);
  process.exit(0);
}
// Unified login often does not link the account to a Facebook Page, so ask for the Instagram ID directly.
const knownId = process.env.IG_USER_ID || '17841409897405518'; // @promptedsite
const direct = await get('graph.facebook.com', `/${knownId}?fields=id,username`, token);
if (direct.ok) {
  console.log(`\n3) graph.facebook.com direct lookup of ${knownId}`);
  console.log(`   OK  username=@${direct.body.username}  user_id=${direct.body.user_id ?? knownId}`);
  console.log(`\n=> Set in wrangler.toml:\n   IG_API_HOST = "graph.facebook.com"\n   IG_USER_ID  = "${knownId}"`);
  process.exit(0);
}
console.log(`\n3) direct lookup of ${knownId}: no: ${direct.body?.error?.message ?? 'unknown error'}`);
const me = await get('graph.facebook.com', '/me?fields=id,name', token);
console.log(`   ${fb.ok ? 'token works on graph.facebook.com but no linked Instagram account' : `no: ${fb.body?.error?.message ?? 'unknown error'}`}`);
if (me.ok) console.log(`   token belongs to: ${me.body.name ?? '?'} (id ${me.body.id ?? '?'})`);
else console.log(`   /me: ${me.body?.error?.message ?? 'no user (likely a system-user or app token)'}`);
const perms = await get('graph.facebook.com', '/me/permissions', token);
const granted = (perms.body?.data ?? []).filter((p) => p.status === 'granted').map((p) => p.permission);
console.log(`   granted permissions: ${granted.length ? granted.join(', ') : perms.body?.error?.message ?? 'none'}`);
const assets = await get('graph.facebook.com', '/me/instagram_accounts?fields=id,username', token);
const igs = assets.body?.data ?? [];
console.log(`   instagram accounts on this token: ${igs.length ? igs.map((a) => `@${a.username} (${a.id})`).join(', ') : assets.body?.error?.message ?? 'none'}`);
console.log('\nNo usable Instagram account found. Send the lines above (they contain no token) to Claude.');
process.exit(2);
