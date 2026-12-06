// Công cụ khoá / mở app TOPIK-KIIP từ xa (chạy bằng Quan-ly-ma.bat).
// App trên mạng đọc public/access.json mỗi lần mở; nếu "locked" là true thì hiện màn hình tạm dừng.
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { execSync } = require('child_process');

const PUB = path.join(__dirname, 'public', 'access.json');
const load = () => (fs.existsSync(PUB) ? JSON.parse(fs.readFileSync(PUB, 'utf8')) : { locked: false, message: '' });
const save = (s) => fs.writeFileSync(PUB, JSON.stringify({ locked: !!s.locked, message: s.message || '' }, null, 1));
const status = (s) => (s.locked ? 'App ĐANG KHOÁ' + (s.message ? ' — lời nhắn: ' + s.message : '') : 'App đang mở');

function deploy() {
  const run = (c) => execSync(c, { cwd: __dirname, stdio: 'pipe' }).toString();
  run('git add public/access.json');
  try { run('git commit -m "Cap nhat trang thai khoa app"'); } catch (_) { return 'Không có gì thay đổi để đẩy lên.'; }
  run('git push origin main');
  run('git subtree push --prefix public origin gh-pages');
  return 'Đã đẩy lên mạng. Có hiệu lực sau khoảng 1–2 phút, khi người dùng mở app lần kế tiếp có mạng.';
}

async function menu() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q) => new Promise((r) => rl.question(q, (a) => r(a.trim())));
  let dirty = false;
  for (;;) {
    console.log('\n===== KHOÁ / MỞ APP =====\n' + status(load()) + '\n\n 1. Khoá app với tất cả mọi người\n 2. Mở lại app\n 3. Đẩy thay đổi lên mạng\n 0. Thoát' + (dirty ? '\n(!) Có thay đổi chưa đẩy lên mạng — chọn 3.' : ''));
    const k = await ask('Chọn: '); let msg = '';
    try {
      if (k === '0') break;
      else if (k === '1') { save({ locked: true, message: await ask('Lời nhắn hiện cho người dùng (có thể để trống): ') }); dirty = true; msg = 'Đã đặt khoá. Chọn 3 để có hiệu lực.'; }
      else if (k === '2') { save({ locked: false }); dirty = true; msg = 'Đã bỏ khoá. Chọn 3 để có hiệu lực.'; }
      else if (k === '3') { msg = deploy(); dirty = false; }
      else msg = 'Không có lựa chọn này.';
    } catch (e) { msg = 'Lỗi: ' + e.message; }
    console.log('\n' + msg);
  }
  rl.close();
}

if (require.main === module) { if (!fs.existsSync(PUB)) save({ locked: false }); menu(); }
module.exports = { load, save, deploy };
