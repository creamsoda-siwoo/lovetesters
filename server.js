// 짝사랑 궁합 테스트 서버 (외부 패키지 없음)
// 사용자에게 저장 사실을 알리고 동의를 받은 경우에만 이름과 점수를 저장합니다.
// 실행: ADMIN_PASSWORD=비밀번호 node server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'stats.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

if (!ADMIN_PASSWORD) {
  console.error('ADMIN_PASSWORD 환경변수를 설정해 주세요. 예: ADMIN_PASSWORD=mypass node server.js');
  process.exit(1);
}
fs.mkdirSync(DATA_DIR, { recursive: true });
const load = () => { try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { return []; } };
const save = (rows) => fs.writeFileSync(DATA_FILE, JSON.stringify(rows));

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1e4) req.destroy(); });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}
function json(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}
function isAdmin(req) {
  const a = Buffer.from(String(req.headers['x-admin-password'] || ''));
  const b = Buffer.from(ADMIN_PASSWORD);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  // 테스트 1회 기록: 동의한 경우에만 저장
  if (req.method === 'POST' && url.pathname === '/api/play') {
    let d;
    try { d = JSON.parse(await readBody(req)); } catch { return json(res, 400, {}); }
    const score = Number(d.score);
    const me = String(d.me || '').trim().slice(0, 30);
    const crush = String(d.crush || '').trim().slice(0, 30);
    if (d.consent !== true) return json(res, 400, { error: '동의가 필요해요.' });
    if (!me || !crush || !Number.isInteger(score) || score < 40 || score > 100) return json(res, 400, {});
    const rows = load(); rows.push({ me, crush, score, at: new Date().toISOString() }); save(rows);
    return json(res, 200, { ok: true });
  }

  if (url.pathname === '/api/stats') {
    if (!isAdmin(req)) return json(res, 401, { error: '비밀번호가 틀렸어요.' });
    if (req.method === 'DELETE') { save([]); return json(res, 200, { ok: true }); }
    const rows = load();
    const today = new Date().toISOString().slice(0, 10);
    const buckets = { '95~100': 0, '85~94': 0, '70~84': 0, '55~69': 0, '40~54': 0 };
    for (const r of rows) {
      const k = r.score >= 95 ? '95~100' : r.score >= 85 ? '85~94' : r.score >= 70 ? '70~84' : r.score >= 55 ? '55~69' : '40~54';
      buckets[k]++;
    }
    return json(res, 200, {
      total: rows.length,
      today: rows.filter((r) => r.at.startsWith(today)).length,
      average: rows.length ? Math.round(rows.reduce((s, r) => s + r.score, 0) / rows.length) : 0,
      buckets,
      records: rows.slice().reverse(),
    });
  }

  const file = url.pathname === '/' ? '/index.html' : url.pathname === '/admin' ? '/admin.html' : url.pathname;
  const full = path.join(PUBLIC_DIR, path.normalize(file));
  if (!full.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, content) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
    res.end(content);
  });
}).listen(PORT, () => console.log(`http://localhost:${PORT} 에서 실행 중 (관리자: /admin)`));
