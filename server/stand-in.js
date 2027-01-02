'use strict';
// For tests only: a stand-in for the forum, and the tournament list running on this computer with a test database.
// The stand-in checks what a real OAuth2 server checks: the client, the redirect address, the code challenge, and that a code works once.
const http = require('node:http'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { spawn, execFile, execFileSync } = require('node:child_process');

const DATABASE = process.env.PP_TEST_DATABASE || '';   // such as mysql:host=127.0.0.1;port=3307;dbname=pp_test;charset=utf8mb4
const USER = process.env.PP_TEST_DATABASE_USER || 'pp_test', PASSWORD = process.env.PP_TEST_DATABASE_PASSWORD || 'test';
const CLIENT = { id: 'client-1', secret: 'client-secret' };

const freePort = () => new Promise(done => { const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); });

function forum() {
  const state = { user: { user_id: 7, username: 'Lutra' }, refuse: false, broken: '', requests: [], redirect: '' }, codes = new Map(), tokens = new Map();
  const server = http.createServer((req, res) => {
    // Also as XenForo does without friendly addresses: /index.php?api/me
    const url = new URL(req.url.replace(/^\/index\.php\?([\w/]+)&?/, '/$1?'), 'http://x');
    state.long = req.url.startsWith('/index.php?');
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => {
      const json = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
      state.requests.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), body: Object.fromEntries(new URLSearchParams(body)), auth: req.headers.authorization });
      if (url.pathname === '/oauth2/authorize') {
        const q = url.searchParams, back = new URL(q.get('redirect_uri'));
        if (q.get('client_id') !== CLIENT.id || q.get('redirect_uri') !== state.redirect || q.get('response_type') !== 'code' || q.get('code_challenge_method') !== 'S256') return json(400, { error: 'invalid_request' });
        back.searchParams.set('state', q.get('state'));
        if (state.refuse) back.searchParams.set('error', 'access_denied');
        else { const code = crypto.randomBytes(16).toString('hex'); codes.set(code, { challenge: q.get('code_challenge'), user: state.user }); back.searchParams.set('code', code); }
        res.writeHead(302, { Location: String(back) }); return res.end();
      }
      if (url.pathname === '/api/oauth2/token') {
        const p = new URLSearchParams(body), code = codes.get(p.get('code'));
        codes.delete(p.get('code'));
        if (state.broken === 'token') return json(500, {});
        const challenge = crypto.createHash('sha256').update(p.get('code_verifier') || '').digest('base64url');
        if (!code || p.get('grant_type') !== 'authorization_code' || p.get('client_id') !== CLIENT.id || p.get('client_secret') !== CLIENT.secret || p.get('redirect_uri') !== state.redirect || challenge !== code.challenge) return json(400, { error: 'invalid_grant' });
        const token = crypto.randomBytes(16).toString('hex'); tokens.set(token, code.user);
        return json(200, { access_token: token, token_type: 'bearer', expires_in: 7200, refresh_token: 'r' });
      }
      if (url.pathname === '/api/me') {
        const user = tokens.get((req.headers.authorization || '').replace('Bearer ', ''));
        if (state.broken === 'me') return json(200, { me: {} });
        return user ? json(200, { me: user }) : json(401, { errors: [{ code: 'api_error', message: 'no' }] });
      }
      json(404, {});
    });
  });
  return new Promise(done => server.listen(0, '127.0.0.1', () => done({ state, url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })));
}

// Starts everything with empty tables. hosts: {user id: name}
// workers: how many requests the server works on at the same time (not on Windows, where it is always one)
async function start({ hosts = { 7: 'Lutra', 8: 'Second host' }, workers = 1 } = {}) {
  const board = await forum(), port = await freePort(), site = `http://127.0.0.1:${port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-list-')), web = path.join(dir, 'web'), file = path.join(dir, 'tournaments-settings.php');
  fs.mkdirSync(web);
  fs.copyFileSync(path.join(__dirname, 'tournaments-api.php'), path.join(web, 'tournaments-api.php'));
  for (const f of ['pairings.html', 'tournaments.html']) if (fs.existsSync(path.join(__dirname, '..', f))) fs.copyFileSync(path.join(__dirname, '..', f), path.join(web, f));
  board.state.redirect = `${site}/tournaments-api.php`;
  const text = s => `'${String(s).replace(/[\\']/g, '\\$&')}'`;
  const write = (list, more = {}) => fs.writeFileSync(file, `<?php return [${Object.entries({ site, database: DATABASE, database_user: USER, database_password: PASSWORD, forum: board.url, client_id: CLIENT.id, client_secret: CLIENT.secret, ...more }).map(([k, v]) => `'${k}' => ${text(v)}`).join(', ')}, 'hosts' => [${Object.entries(list).map(([k, v]) => `${Number(k)} => ${text(v)}`).join(', ')}]];`);
  write(hosts);
  const php = (...args) => execFileSync('php', args, { cwd: web, encoding: 'utf8' });
  const wipe = `$p = new PDO(${text(DATABASE)}, ${text(USER)}, ${text(PASSWORD)}); foreach (['tournaments', 'draws', 'log', 'sessions', 'logins', 'backups'] as $t) $p->exec("DROP TABLE IF EXISTS pp_$t");`;
  php('-r', wipe);
  // Not waited for in one go: it asks the stand-in forum, which runs in this same process. Gives what it printed, also if it failed.
  const runSetup = () => new Promise(done => execFile('php', ['tournaments-api.php', 'setup'], { cwd: web, encoding: 'utf8' }, (e, out) => done(out))), setup = await runSetup();
  const server = spawn('php', ['-d', 'opcache.enable=0', '-d', 'log_errors=1', '-d', `error_log=${path.join(dir, 'errors.log')}`, '-S', `127.0.0.1:${port}`, '-t', web], { stdio: 'ignore', detached: true, env: { ...process.env, ...(workers > 1 ? { PHP_CLI_SERVER_WORKERS: String(workers) } : {}) } });
  for (let i = 0; i < 100; i++) { try { await fetch(site + '/tournaments-api.php?do=list'); break; } catch (e) { await new Promise(r => setTimeout(r, 50)); } }
  const rows = sql => JSON.parse(php('-r', `$p = new PDO(${text(DATABASE)}, ${text(USER)}, ${text(PASSWORD)}); echo json_encode($p->query(${text(sql)})->fetchAll(PDO::FETCH_ASSOC));`));
  const sql = text_ => php('-r', `$p = new PDO(${text(DATABASE)}, ${text(USER)}, ${text(PASSWORD)}); $p->exec(${text(text_)});`);
  return { sql, board, site, setup, runSetup, web, folder: path.join(dir, 'tournaments-backups'), write, rows, php, errors: () => { try { return fs.readFileSync(path.join(dir, 'errors.log'), 'utf8'); } catch (e) { return ''; } }, stop() { try { process.kill(-server.pid); } catch (e) { server.kill(); } board.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

// A visitor who keeps cookies, as a browser does
function visitor(site) {
  const jar = new Map();
  const visit = async (url, options = {}) => {
    const own = String(url).startsWith(site);
    const res = await fetch(url, { redirect: 'manual', ...options, headers: { ...(own && jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}), ...options.headers } });
    if (own) for (const c of res.headers.getSetCookie()) { const [, k, v] = c.match(/^([^=]+)=([^;]*)/); if (v === '' || /Max-Age=0|expires=Thu, 01[- ]Jan[- ]1970/i.test(c)) jar.delete(k); else jar.set(k, v); }
    return res;
  };
  const get = async (what, more = '') => (await visit(`${site}/tournaments-api.php?do=${what}${more}`)).json();
  let token = '';
  return {
    jar, visit, get,
    // Follows the redirects to the forum and back
    async connect() {
      let res = await visit(`${site}/tournaments-api.php?do=login`);
      for (let i = 0; i < 5 && res.status === 302; i++) res = await visit(res.headers.get('location'));
      token = (await get('me')).host?.token || '';
      return res.text();
    },
    token: () => token,
    async post(what, body, headers = {}) { return (await visit(`${site}/tournaments-api.php?do=${what}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: site, 'X-PP-Token': token, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) })).json(); },
  };
}

module.exports = { start, visitor, DATABASE };
