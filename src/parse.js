// 共用解析：Node 建置時與瀏覽器上傳時都用這一份
function parseWorkbook(X, wb) {
  const BRAND = { '55': 'ig', '56': 'ir' };
  const toInt = v => {
    if (v == null || v === '') return 0;
    if (v instanceof Date) return v.getFullYear() * 10000 + (v.getMonth() + 1) * 100 + v.getDate();
    if (typeof v === 'number' && v > 20000 && v < 80000) { // Excel 序號日期
      const d = new Date(Math.round((v - 25569) * 86400000));
      return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
    }
    const s = String(v).replace(/[^0-9]/g, '');
    return s.length >= 8 ? parseInt(s.slice(0, 8), 10) : 0;
  };
  const num = v => (typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, '')) || 0);
  const isProduct = c => /^5[56][0-9A-Za-z]{3}/.test(c);
  const rowsOf = name => {
    const ws = wb.Sheets[name];
    return ws ? X.utils.sheet_to_json(ws, { header: 1, raw: true }) : null;
  };
  const findHeader = (rows, key) => rows.findIndex(r => r && r.some(c => String(c).trim() === key));

  // 入庫庫存
  const inv = {};
  const invRows = rowsOf('入庫庫存');
  if (!invRows) throw new Error('找不到「入庫庫存」工作表');
  const ih = findHeader(invRows, '貨號');
  const H = invRows[ih].map(c => String(c ?? '').trim());
  const ci = k => H.indexOf(k);
  const cCode = ci('貨號'), cIn = ci('實入庫'), cDate = ci('入庫日');
  if (cIn < 0) throw new Error('「入庫庫存」缺少「實入庫」欄');
  for (const r of invRows.slice(ih + 1)) {
    const code = String(r[cCode] ?? '').trim();
    if (!isProduct(code)) continue;
    const k = code.slice(0, 5).toUpperCase();
    const o = inv[k] || (inv[k] = { q: 0, d: 0 });
    o.q += num(r[cIn]);
    const d = cDate >= 0 ? toInt(r[cDate]) : 0;
    if (d && (!o.d || d < o.d)) o.d = d;
  }

  // 銷售 ir / ig
  const sales = {}, ded = {};
  for (const sheet of ['ig', 'ir']) {
    const rows = rowsOf(sheet);
    if (!rows) continue;
    const h = findHeader(rows, '貨號');
    const HH = rows[h].map(c => String(c ?? '').trim());
    const sd = HH.indexOf('日期'), sc = HH.indexOf('貨號'), sq = HH.indexOf('件數'), sa = HH.indexOf('業績');
    for (const r of rows.slice(h + 1)) {
      const code = String(r[sc] ?? '').trim();
      if (!code || String(r[0] ?? '').trim() === '合計') continue;
      const d = toInt(r[sd]);
      const q = num(r[sq]), a = num(r[sa]);
      if (isProduct(code)) {
        const key = code.slice(0, 5).toUpperCase() + '|' + d;
        const o = sales[key] || (sales[key] = [0, 0]);
        o[0] += q; o[1] += a;
      } else {
        const key = sheet + '|' + d + '|' + code;
        const o = ded[key] || (ded[key] = [0, 0, 0]);
        o[0] += q; o[1] += a; o[2]++;
      }
    }
  }
  return {
    inv: Object.entries(inv).map(([k, o]) => [k, o.q, o.d]),
    sales: Object.entries(sales).map(([k, o]) => { const [c, d] = k.split('|'); return [c, +d, o[0], o[1]]; }),
    ded: Object.entries(ded).map(([k, o]) => { const [b, d, ...c] = k.split('|'); return [b, +d, c.join('|'), o[0], o[1], o[2]]; }),
  };
}
if (typeof module !== 'undefined') module.exports = parseWorkbook;
