// Công cụ quản lý mã truy cập cho app TOPIK/KIIP (chạy bằng Quan-ly-ma.bat).
//  - Sổ riêng (tên người, mã gốc):  ma-truy-cap.private.json  → KHÔNG đưa lên mạng (đã nằm trong .gitignore)
//  - Tệp công khai app đọc:          public/access.json         → chỉ chứa mã băm và trạng thái, không có tên ai
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');
const { execSync } = require('child_process');

const PRIV = path.join(__dirname, 'ma-truy-cap.private.json');
const PUB = path.join(__dirname, 'public', 'access.json');
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // bỏ I, O, 0, 1 cho khỏi nhầm

const load = () => (fs.existsSync(PRIV) ? JSON.parse(fs.readFileSync(PRIV, 'utf8')) : { locked: false, message: '', groups: {}, codes: [] });
const normalize = (c) => String(c).toUpperCase().replace(/[^A-Z0-9]/g, '');
const hash = (c) => crypto.createHash('sha256').update(normalize(c)).digest('hex');
const newCode = () => { const b = crypto.randomBytes(10); let s = ''; for (let i = 0; i < 10; i++) s += ALPHA[b[i] % 32]; return s.slice(0, 5) + '-' + s.slice(5); };

function save(db) {
  fs.writeFileSync(PRIV, JSON.stringify(db, null, 2));
  const pub = { locked: !!db.locked, message: db.message || '', groups: {}, codes: {} };
  for (const [id, g] of Object.entries(db.groups)) pub.groups[id] = { active: g.active !== false };
  for (const c of db.codes) pub.codes[hash(c.code)] = { g: c.g, active: c.active !== false };
  fs.writeFileSync(PUB, JSON.stringify(pub, null, 1));
}
const findGroup = (db, q) => Object.entries(db.groups).find(([id, g]) => id === q || g.name.toLowerCase() === String(q).toLowerCase());
const findCodes = (db, q) => db.codes.filter((c) => normalize(c.code) === normalize(q) || c.name.toLowerCase() === String(q).toLowerCase());

const api = {
  addGroup(db, name) {
    if (findGroup(db, name)) throw new Error('Nhóm này đã có.');
    const id = crypto.randomBytes(3).toString('hex'); db.groups[id] = { name, active: true }; return `Đã tạo nhóm "${name}".`;
  },
  addCode(db, groupQ, name, shared) {
    const g = findGroup(db, groupQ); if (!g) throw new Error('Không tìm thấy nhóm. Tạo nhóm trước.');
    const code = newCode(); db.codes.push({ code, name, g: g[0], shared: !!shared, active: true, created: new Date().toISOString().slice(0, 10) });
    return `Mã của ${shared ? 'cả nhóm' : 'cá nhân'} "${name}" (nhóm ${g[1].name}):  ${code}`;
  },
  setCode(db, q, active) {
    const cs = findCodes(db, q); if (!cs.length) throw new Error('Không tìm thấy mã hoặc tên này.');
    cs.forEach((c) => (c.active = active)); return `${active ? 'Đã mở lại' : 'Đã khoá'} ${cs.length} mã của "${cs[0].name}".`;
  },
  setGroup(db, q, active) {
    const g = findGroup(db, q); if (!g) throw new Error('Không tìm thấy nhóm.');
    g[1].active = active; return `${active ? 'Đã mở lại' : 'Đã khoá'} cả nhóm "${g[1].name}" (${db.codes.filter((c) => c.g === g[0]).length} mã).`;
  },
  setAll(db, locked, message) { db.locked = locked; db.message = locked ? message || '' : ''; return locked ? 'Đã khoá app với tất cả mọi người.' : 'Đã mở lại app.'; },
  list(db) {
    const out = [`Toàn bộ app: ${db.locked ? 'ĐANG KHOÁ' + (db.message ? ' — ' + db.message : '') : 'đang mở'}`];
    for (const [id, g] of Object.entries(db.groups)) {
      out.push(`\nNhóm "${g.name}" — ${g.active !== false ? 'đang mở' : 'ĐANG KHOÁ'}`);
      for (const c of db.codes.filter((x) => x.g === id)) out.push(`   ${c.code}   ${c.active !== false ? 'mở ' : 'KHOÁ'}   ${c.shared ? '[mã chung] ' : ''}${c.name}`);
    }
    if (!Object.keys(db.groups).length) out.push('\nChưa có nhóm nào.');
    return out.join('\n');
  },
};

function deploy() {
  const run = (c) => execSync(c, { cwd: __dirname, stdio: 'pipe' }).toString();
  run('git add public/access.json');
  try { run('git commit -m "Cap nhat quyen truy cap"'); } catch (_) { return 'Không có gì thay đổi để đẩy lên.'; }
  run('git push origin main');
  run('git subtree push --prefix public origin gh-pages');
  return 'Đã đẩy lên mạng. Thay đổi có hiệu lực sau khoảng 1–2 phút, khi người dùng mở app lần kế tiếp có mạng.';
}

async function menu() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q) => new Promise((r) => rl.question(q, (a) => r(a.trim())));
  let dirty = false;
  for (;;) {
    console.log('\n===== QUẢN LÝ MÃ TRUY CẬP =====\n 1. Xem danh sách\n 2. Tạo nhóm\n 3. Tạo mã cá nhân\n 4. Tạo mã chung cho cả nhóm\n 5. Khoá một người (theo tên hoặc mã)\n 6. Mở lại một người\n 7. Khoá cả nhóm\n 8. Mở lại cả nhóm\n 9. Khoá TOÀN BỘ app\n10. Mở lại toàn bộ app\n11. Đẩy thay đổi lên mạng\n 0. Thoát' + (dirty ? '\n(!) Có thay đổi chưa đẩy lên mạng — chọn 11.' : ''));
    const k = await ask('Chọn: '); const db = load(); let msg = '';
    try {
      if (k === '0') break;
      else if (k === '1') msg = api.list(db);
      else if (k === '2') msg = api.addGroup(db, await ask('Tên nhóm: '));
      else if (k === '3') msg = api.addCode(db, await ask('Thuộc nhóm: '), await ask('Tên người: '), false);
      else if (k === '4') { const g = await ask('Nhóm: '); msg = api.addCode(db, g, 'Mã chung ' + g, true); }
      else if (k === '5') msg = api.setCode(db, await ask('Tên hoặc mã cần khoá: '), false);
      else if (k === '6') msg = api.setCode(db, await ask('Tên hoặc mã cần mở: '), true);
      else if (k === '7') msg = api.setGroup(db, await ask('Nhóm cần khoá: '), false);
      else if (k === '8') msg = api.setGroup(db, await ask('Nhóm cần mở: '), true);
      else if (k === '9') msg = api.setAll(db, true, await ask('Lời nhắn hiện cho người dùng (có thể để trống): '));
      else if (k === '10') msg = api.setAll(db, false);
      else if (k === '11') { msg = deploy(); dirty = false; }
      else msg = 'Không có lựa chọn này.';
      if (!['1', '11'].includes(k) && +k >= 2 && +k <= 10) { save(db); dirty = true; }
    } catch (e) { msg = 'Lỗi: ' + e.message; }
    console.log('\n' + msg);
  }
  rl.close();
}

if (require.main === module) {
  if (!fs.existsSync(PUB)) save(load());
  menu();
}
module.exports = { api, load, save, hash, deploy };
