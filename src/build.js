// 產生單一 HTML 網頁
//   node src/build.js 銷售.xlsx [輸出.html] [季別]
//     季別預設 2025秋冬；不給 Excel 則產生不含資料的空白版。
//   設定環境變數 SITE_PASSWORD 時，網頁程式與資料會用該密碼加密（AES-256-GCM，金鑰由 PBKDF2 推導），
//   開啟網頁需輸入密碼才能解密使用。密碼不會寫入任何檔案。
//   日後改為直接讀資料庫時，只需把各季別資料整理成 { inv, sales } 放進 DATASETS。
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const parse = require('./parse.js');
const src = process.argv[2], out = process.argv[3] || path.join(__dirname, '..', 'index.html'), season = process.argv[4] || '2025秋冬';
const datasets = {};
if (src) {
  const X = require('xlsx'), d = parse(X, X.readFile(src));
  datasets[season] = { inv: d.inv, sales: d.sales, src: path.basename(src) };
}
let html = fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8');
html = html.replace('/*DATA*/', () => JSON.stringify(datasets));

const pw = process.env.SITE_PASSWORD;
if (pw) html = protect(html, pw);
fs.writeFileSync(out, html);
for (const [k, d] of Object.entries(datasets)) console.log(k, '｜入庫', d.inv.length, '款｜銷售', d.sales.length, '筆');
console.log('輸出', out, html.length, 'bytes', pw ? '（已加密，需密碼開啟）' : '（未加密）');

// 把主程式（含資料）加密，換成密碼輸入畫面與解密程式
function protect(html, pw) {
  const a = html.lastIndexOf('<script>'), b = html.lastIndexOf('</script>');
  const code = html.slice(a + 8, b);
  const it = 250000, salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(pw, salt, it, 32, 'sha256');
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(code, 'utf8'), c.final(), c.getAuthTag()]);
  const ENC = { it, s: salt.toString('base64'), iv: iv.toString('base64'), c: enc.toString('base64') };
  const gate = `<div id="gate" style="position:fixed;inset:0;z-index:9999;background:#f6f7f9;display:flex;align-items:center;justify-content:center;font:15px/1.5 system-ui,'Microsoft JhengHei',sans-serif">
<form id="gateF" style="background:#fff;border:1px solid #e3e6eb;border-radius:14px;padding:28px 30px;width:min(340px,90vw);box-shadow:0 6px 24px rgba(0,0,0,.06)">
<div style="font-size:20px;font-weight:700;margin-bottom:4px">🔒 銷率分組分析</div>
<div style="color:#667085;font-size:13px;margin-bottom:16px">請輸入密碼</div>
<input id="gateP" type="password" autocomplete="current-password" autofocus style="width:100%;font-size:16px;padding:9px 11px;border:1px solid #cfd4dc;border-radius:8px;box-sizing:border-box">
<button style="width:100%;margin-top:12px;padding:10px;font-size:15px;font-weight:600;color:#fff;background:#2f6fde;border:0;border-radius:8px;cursor:pointer">進入</button>
<div id="gateE" style="color:#c2342b;font-size:13px;min-height:20px;margin-top:8px"></div>
</form></div>`;
  const loader = `<script>
(() => {
  const ENC = ${JSON.stringify(ENC)};
  const b = x => Uint8Array.from(atob(x), ch => ch.charCodeAt(0));
  async function unlock(pw) {
    const km = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b(ENC.s), iterations: ENC.it, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const code = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b(ENC.iv) }, key, b(ENC.c)));
    sessionStorage.setItem('sellrate-pw', pw);
    document.getElementById('gate').remove();
    const s = document.createElement('script'); s.textContent = code; document.body.appendChild(s);
  }
  const E = document.getElementById('gateE'), P = document.getElementById('gateP');
  document.getElementById('gateF').addEventListener('submit', async e => {
    e.preventDefault(); E.textContent = '驗證中…';
    try { await unlock(P.value); } catch (err) { E.textContent = window.crypto && crypto.subtle ? '密碼錯誤' : '此瀏覽器不支援解密，請改用 Chrome 或 Edge'; P.select(); }
  });
  const saved = sessionStorage.getItem('sellrate-pw');   // 同一個分頁重新整理不必再輸入
  if (saved) unlock(saved).catch(() => sessionStorage.removeItem('sellrate-pw'));
})();
</script>`;
  return html.slice(0, a) + gate + '\n' + loader + html.slice(b + 9);
}
