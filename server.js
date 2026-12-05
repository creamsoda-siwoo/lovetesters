// 연애 궁합 테스트 서버 (외부 패키지 없음)
// 실행: ADMIN_PASSWORD=비밀번호 node server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'records.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

if (!ADMIN_PASSWORD) {
  console.error('ADMIN_PASSWORD 환경변수를 설정해 주세요. 예: ADMIN_PASSWORD=mypass node server.js');
  process.exit(1);
}

fs.mkdirSync(DATA_DIR, { recursive: true });
function loadRecords() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { return []; }
}
function saveRecords(records) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(records, null, 2));
}

// 이름 순서와 상관없이 항상 같은 점수가 나오도록 계산
function compatibility(a, b) {
  const key = [a.trim(), b.trim()].sort().join('♥');
  const hash = crypto.createHash('sha256').update(key).digest();
  return 40 + (hash.readUInt32BE(0) % 61); // 40~100점
}
function comment(score) {
  if (score >= 95) return '운명의 상대! 💘 이미 서로 끌리고 있을지도?';
  if (score >= 85) return '찰떡궁합! 같이 있으면 시간 가는 줄 몰라요 💕';
  if (score >= 70) return '꽤 잘 맞아요! 조금만 더 다가가 봐요 😊';
  if (score >= 55) return '알아가는 재미가 있는 사이 🌱';
  return '아직은 친구 사이… 하지만 궁합은 노력으로 바뀌어요! 💪';
}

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
function checkAdmin(req) {
  const given = req.headers['x-admin-password'] || '';
  const a = Buffer.from(String(given));
  const b = Buffer.from(ADMIN_PASSWORD);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'POST' && url.pathname === '/api/test') {
    let data;
    try { data = JSON.parse(await readBody(req)); } catch { return json(res, 400, { error: '잘못된 요청' }); }
    const me = String(data.me || '').trim().slice(0, 30);
    const crush = String(data.crush || '').trim().slice(0, 30);
    if (!me || !crush) return json(res, 400, { error: '이름 두 개를 모두 입력해 주세요.' });
    if (data.consent !== true) return json(res, 400, { error: '저장 안내에 동의해야 테스트할 수 있어요.' });
    const score = compatibility(me, crush);
    const records = loadRecords();
    records.push({ me, crush, score, at: new Date().toISOString() });
    saveRecords(records);
    return json(res, 200, { score, comment: comment(score) });
  }

  if (url.pathname === '/api/records') {
    if (!checkAdmin(req)) return json(res, 401, { error: '비밀번호가 틀렸어요.' });
    if (req.method === 'GET') return json(res, 200, loadRecords());
    if (req.method === 'DELETE') { saveRecords([]); return json(res, 200, { ok: true }); }
  }

  // 정적 파일
  let file = url.pathname === '/' ? '/index.html' : url.pathname === '/admin' ? '/admin.html' : url.pathname;
  const full = path.join(PUBLIC_DIR, path.normalize(file));
  if (!full.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, content) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
    res.end(content);
  });
}).listen(PORT, () => console.log(`http://localhost:${PORT} 에서 실행 중 (기록: /admin)`));
