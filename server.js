// Trợ lý đăng ký TOPIK / KIIP — server cục bộ, không cần cài thêm gì ngoài Node.js.
// Nhiệm vụ: (1) phục vụ index.html, (2) đo độ lệch giữa đồng hồ máy bạn và đồng hồ
// của trang đăng ký (đọc header "Date" của vài request tới trang chủ công khai).
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const PORT = 4747;
const SITES = {
  topik: 'https://www.topik.go.kr/',
  socinet: 'https://www.socinet.go.kr/',
  kiiptest: 'https://www.kiiptest.org/',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function sample(url, agent) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const req = https.request(url, { method: 'GET', agent, headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      const t1 = Date.now();
      const d = Date.parse(res.headers.date || '');
      res.destroy();
      if (Number.isNaN(d)) reject(new Error('Trang không trả header Date'));
      else resolve({ t0, t1, d });
    });
    req.setTimeout(8000, () => req.destroy(new Error('Hết thời gian chờ')));
    req.on('error', reject);
    req.end();
  });
}

// Header Date chỉ chính xác tới giây. Mỗi mẫu cho một khoảng chứa độ lệch thật:
//   offset ∈ (d − t1, d + 1000 − t0). Lấy giao của nhiều mẫu lệch pha để thu hẹp.
async function measure(url) {
  const agent = new https.Agent({ keepAlive: true, maxSockets: 1 });
  const samples = [];
  try {
    await sample(url, agent).catch(() => {}); // làm nóng kết nối TLS
    for (let i = 0; i < 8; i++) {
      try { samples.push(await sample(url, agent)); } catch (_) { /* bỏ mẫu lỗi */ }
      await sleep(170);
    }
  } finally {
    agent.destroy();
  }
  if (!samples.length) throw new Error('Không kết nối được tới trang');
  let lo = -Infinity, hi = Infinity;
  for (const s of samples) {
    lo = Math.max(lo, s.d - s.t1);
    hi = Math.min(hi, s.d + 1000 - s.t0);
  }
  if (lo > hi) { // mẫu mâu thuẫn (mạng chập chờn) → dùng mẫu nhanh nhất
    const b = samples.reduce((a, c) => (c.t1 - c.t0 < a.t1 - a.t0 ? c : a));
    lo = b.d - b.t1; hi = b.d + 1000 - b.t0;
  }
  const rtt = Math.min(...samples.map((s) => s.t1 - s.t0));
  return { offsetMs: Math.round((lo + hi) / 2), errMs: Math.round((hi - lo) / 2), rttMs: rtt, samples: samples.length };
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/api/time') {
    const site = SITES[u.searchParams.get('site')];
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (!site) { res.statusCode = 400; return res.end(JSON.stringify({ error: 'Trang không hợp lệ' })); }
    try { res.end(JSON.stringify(await measure(site))); }
    catch (e) { res.statusCode = 502; res.end(JSON.stringify({ error: e.message })); }
    return;
  }
  // File tĩnh trong thư mục public (chính là thư mục đem đi triển khai lên mạng)
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json; charset=utf-8', '.json': 'application/json; charset=utf-8' };
  const name = u.pathname === '/' ? 'index.html' : path.basename(u.pathname);
  const file = path.join(__dirname, 'public', name);
  if (TYPES[path.extname(name)] && fs.existsSync(file)) {
    res.setHeader('Content-Type', TYPES[path.extname(name)]);
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(file).pipe(res);
  }
  res.statusCode = 404; res.end('Not found');
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') { // app đã chạy sẵn → chỉ cần mở trình duyệt
    console.log('App đã chạy sẵn, mở lại trình duyệt.');
    exec(`start "" http://localhost:${PORT}`);
  } else console.error(e.message);
});
server.listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}`;
  console.log(`Trợ lý đăng ký TOPIK/KIIP đang chạy tại ${url}  (đóng cửa sổ này để tắt)`);
  if (!process.argv.includes('--no-open')) exec(`start "" ${url}`);
});
