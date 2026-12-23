/* ===== bando_tracuu.js — Công cụ tra cứu trên bản đồ (Đợt 1, 22/12/2026; kế hoạch: KE_HOACH_BANDO_GIS.md) =====
   Tách khỏi index.html: tệp này thiếu hoặc lỗi thì bản đồ và danh sách dự án vẫn chạy bình thường.
   Gồm: 1) tọa độ VN-2000 và tìm theo tọa độ   2) phiếu tra cứu tại điểm   3) mở tệp xem tạm KML, KMZ, GeoJSON, DXF
        4) kiểm tra khu đất: ranh, diện tích, cạnh   5) kiểm tra khu đất: % loại đất   6) xuất KML, DXF
   Tệp mở ở đây chỉ xử lý trong trình duyệt, KHÔNG gửi đi đâu.
   Kiểm hàm tính:  node cong_cu/kiem_tracuu.mjs      Bàn thử giao diện:  cong_cu/ban_thu_app.html */
(function () {
  'use strict';
  const T = {}, R = Math.PI / 180;
  const E = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const so = (v, n) => Number(v).toLocaleString('vi-VN', { minimumFractionDigits: n || 0, maximumFractionDigits: n || 0 });
  const boDau = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

  /* ---------- 1a. VN-2000 ⇄ WGS84 ----------
     7 tham số lấy từ GPK_TOWGS84 của index.html (một bộ duy nhất cho cả app, quy ước position vector như proj4).
     Đã so pyproj 2.000 điểm trên mọi kinh tuyến trục: xem cong_cu/kiem_tracuu.mjs. */
  const A0 = 6378137, F0 = 1 / 298.257223563, E2 = F0 * (2 - F0), N0 = F0 / (2 - F0), C0 = 2 * Math.sqrt(N0) / (1 + N0);
  const P7 = GPK_TOWGS84.split(',').map(Number), TX = P7[0], TY = P7[1], TZ = P7[2], RX = P7[3] * R / 3600, RY = P7[4] * R / 3600, RZ = P7[5] * R / 3600, TL = 1 + P7[6] * 1e-6;
  const toXYZ = (la, lo) => { const n = A0 / Math.sqrt(1 - E2 * Math.sin(la) ** 2); return [n * Math.cos(la) * Math.cos(lo), n * Math.cos(la) * Math.sin(lo), n * (1 - E2) * Math.sin(la)]; };
  const toLL = ([x, y, z]) => { const p = Math.hypot(x, y); let la = Math.atan2(z, p * (1 - E2)); for (let i = 0; i < 6; i++) { const n = A0 / Math.sqrt(1 - E2 * Math.sin(la) ** 2); la = Math.atan2(z + E2 * n * Math.sin(la), p); } return [la, Math.atan2(y, x)]; };
  const v2w = ([x, y, z]) => [TX + TL * (x - RZ * y + RY * z), TY + TL * (RZ * x + y - RX * z), TZ + TL * (-RY * x + RX * y + z)];
  const w2v = ([x, y, z]) => { x = (x - TX) / TL; y = (y - TY) / TL; z = (z - TZ) / TL; return [x + RZ * y - RY * z, -RZ * x + y + RX * z, RY * x - RX * y + z]; };
  /* phép chiếu TM: chuỗi Krüger bậc 3 */
  const AK = A0 / (1 + N0) * (1 + N0 ** 2 / 4 + N0 ** 4 / 64);
  const AL = [N0 / 2 - 2 * N0 ** 2 / 3 + 5 * N0 ** 3 / 16, 13 * N0 ** 2 / 48 - 3 * N0 ** 3 / 5, 61 * N0 ** 3 / 240];
  const BE = [N0 / 2 - 2 * N0 ** 2 / 3 + 37 * N0 ** 3 / 96, N0 ** 2 / 48 + N0 ** 3 / 15, 17 * N0 ** 3 / 480];
  const DE = [2 * N0 - 2 * N0 ** 2 / 3 - 2 * N0 ** 3, 7 * N0 ** 2 / 3 - 8 * N0 ** 3 / 5, 56 * N0 ** 3 / 15];
  const tm = (la, lo, k0, l0) => { const s = Math.sin(la), t = Math.sinh(Math.atanh(s) - C0 * Math.atanh(C0 * s)), dl = lo - l0, xi = Math.atan2(t, Math.cos(dl)), et = Math.atanh(Math.sin(dl) / Math.hypot(1, t)); let n = xi, e = et; AL.forEach((v, j) => { const m = 2 * (j + 1); n += v * Math.sin(m * xi) * Math.cosh(m * et); e += v * Math.cos(m * xi) * Math.sinh(m * et); }); return [k0 * AK * n, 500000 + k0 * AK * e]; };
  const itm = (n, e, k0, l0) => { const x = n / (k0 * AK), y = (e - 500000) / (k0 * AK); let xi = x, et = y; BE.forEach((v, j) => { const m = 2 * (j + 1); xi -= v * Math.sin(m * x) * Math.cosh(m * y); et -= v * Math.cos(m * x) * Math.sinh(m * y); }); const ch = Math.asin(Math.sin(xi) / Math.cosh(et)); let la = ch; DE.forEach((v, j) => { la += v * Math.sin(2 * (j + 1) * ch); }); return [la, l0 + Math.atan2(Math.sinh(et), Math.cos(xi))]; };
  /* k: kinh tuyến trục (độ). k0 = 0,9999 múi 3° (địa chính, quy hoạch) · 0,9996 múi 6° (bản đồ địa hình tỷ lệ nhỏ) */
  const wgsToVn = (lat, lng, k, k0) => { const q = toLL(w2v(toXYZ(lat * R, lng * R))); return tm(q[0], q[1], k0 || 0.9999, k * R); };        // → [X bắc, Y đông]
  /* chiều ngược tính hai lượt: lượt sau bù phần lệch 1 mm của phép quay 7 tham số, nên đổi đi đổi lại vẫn ra đúng số ban đầu */
  const vnToWgs = (X, Y, k, k0) => { const f = (a, b) => { const p = itm(a, b, k0 || 0.9999, k * R), q = toLL(v2w(toXYZ(p[0], p[1]))); return [q[0] / R, q[1] / R]; }, q = f(X, Y), v = wgsToVn(q[0], q[1], k, k0); return f(2 * X - v[0], 2 * Y - v[1]); };   // → [lat, lng]

  /* ---------- 1b. Kinh tuyến trục theo TỈNH CŨ ----------
     Nguồn: bảng 63 tỉnh ở 02_CADtoGIS\code\HoSoGIS_V5\app\loi\toa_do.py (đã đối chiếu gis.vn 22/12/2026).
     17/34 tỉnh mới gộp từ các tỉnh cũ khác kinh tuyến; chọn nhầm 15' là lệch ~26 km. Mã phường/xã sau sáp nhập vẫn nằm
     trong dải mã của tỉnh cũ, nên tra được tỉnh cũ từ mã xã: mỗi khúc là [mã lớn nhất, tỉnh cũ, kinh tuyến trục]
     (ranh các dải đã soát bằng tên xã hai bên). Hồ sơ lập SAU sáp nhập có thể dùng kinh tuyến khác → luôn cho đổi tay. */
  const KTT = {
    'Hà Nội': 105, 'Cao Bằng': 105.75, 'Điện Biên': 103, 'Lai Châu': 103, 'Sơn La': 104, 'Lào Cai': 104.75, 'Thái Nguyên': 106.5, 'Lạng Sơn': 107.25,
    'Quảng Ninh': 107.75, 'Hưng Yên': 105.5, 'Thanh Hóa': 105, 'Nghệ An': 104.75, 'Hà Tĩnh': 105.5, 'Huế': 107, 'Đà Nẵng': 107.75, 'Khánh Hòa': 108.25, 'Đắk Lắk': 108.5,
    'Tuyên Quang': [[1999, 'Hà Giang', 105.5], [99999, 'Tuyên Quang', 106]],
    'Bắc Ninh': [[7999, 'Bắc Giang', 107], [99999, 'Bắc Ninh', 105.5]],
    'Phú Thọ': [[5999, 'Hòa Bình', 106], [8706, 'Phú Thọ', 104.75], [99999, 'Vĩnh Phúc', 105]],
    'Hải Phòng': [[11295, 'Hải Dương', 105.5], [99999, 'Hải Phòng', 105.75]],
    'Ninh Bình': [[13632, 'Hà Nam', 105], [14319, 'Nam Định', 105.5], [99999, 'Ninh Bình', 105]],
    'Quảng Trị': [[19332, 'Quảng Bình', 106], [99999, 'Quảng Trị', 106.25]],
    'Quảng Ngãi': [[21999, 'Quảng Ngãi', 108], [99999, 'Kon Tum', 107.5]],
    'Gia Lai': [[22499, 'Bình Định', 108.25], [99999, 'Gia Lai', 108.5]],
    'Lâm Đồng': [[23499, 'Bình Thuận', 108.5], [24768, 'Đắk Nông', 108.5], [99999, 'Lâm Đồng', 107.75]],
    'Đồng Nai': [[25499, 'Bình Phước', 106.25], [99999, 'Đồng Nai', 107.75]],
    'TP. Hồ Chí Minh': [[25999, 'Bình Dương', 105.75], [26733, 'Bà Rịa - Vũng Tàu', 107.75], [99999, 'TP. Hồ Chí Minh', 105.75]],
    'Tây Ninh': [[25999, 'Tây Ninh', 105.5], [99999, 'Long An', 105.75]],
    'Đồng Tháp': [[28999, 'Tiền Giang', 105.75], [99999, 'Đồng Tháp', 105]],
    'Vĩnh Long': [[29241, 'Bến Tre', 105.75], [29550, 'Trà Vinh', 105.5], [99999, 'Vĩnh Long', 105.5]],
    'An Giang': [[30732, 'An Giang', 104.75], [99999, 'Kiên Giang', 104.5]],
    'Cần Thơ': [[31497, 'Cần Thơ, Hậu Giang', 105], [99999, 'Sóc Trăng', 105.5]],
    'Cà Mau': [[31999, 'Bạc Liêu', 105], [99999, 'Cà Mau', 104.5]]
  };
  /* hai nơi nguồn chưa thống nhất: báo để người dùng tự kiểm, không tự phân xử */
  const KTT_NGHI = { 'Lai Châu': "có mẫu GIS ghi 104°45'", 'Tuyên Quang': "có nguồn ghi 105°30'" };
  const KTT_EPSG = { 5896: 102, 9205: 103, 9206: 104, 9207: 104.5, 9208: 104.75, 5897: 105, 9209: 105.5, 9210: 105.75, 9211: 106, 9212: 106.25, 9213: 106.5, 9214: 107, 9215: 107.25, 9216: 107.5, 5899: 107.75, 5898: 108, 9217: 108.25, 9218: 108.5, 3405: '105u', 3406: '111u', 32648: '105w', 32649: '111w', 4756: 'g' };
  const khuc = (tinh) => { const v = KTT[tinh]; return v == null ? [] : typeof v === 'number' ? [[99999, tinh, v]] : v; };
  const DS_KTT = [...new Set([].concat(...Object.keys(KTT).map((t) => khuc(t).map((x) => x[2]))))].sort((a, b) => a - b);
  const doPhut = (k) => Math.floor(k + 1e-9) + '°' + String(Math.round((k % 1) * 60)).padStart(2, '0') + "'";
  /* mã hệ tọa độ: '105' = VN-2000 múi 3° · '105u' = VN-2000 múi 6° · '105w' = WGS84/UTM (hay gặp ở tệp QGIS) · 'g' = VN-2000 kinh vĩ độ */
  const sangXY = (lat, lng, m) => { m = String(m); const k = parseFloat(m); return /w$/.test(m) ? tm(lat * R, lng * R, 0.9996, k * R) : wgsToVn(lat, lng, k, /u$/.test(m) ? 0.9996 : 0.9999); };
  const sangLL = (X, Y, m) => {
    m = String(m); const k = parseFloat(m);
    if (m === 'g') { const q = toLL(v2w(toXYZ(X * R, Y * R))); return [q[0] / R, q[1] / R]; }
    if (/w$/.test(m)) { const p = itm(X, Y, 0.9996, k * R); return [p[0] / R, p[1] / R]; }
    return vnToWgs(X, Y, k, /u$/.test(m) ? 0.9996 : 0.9999);
  };
  /* diện tích và tọa độ góc luôn tính theo múi 3° cho khớp trích lục; tệp ghi hệ khác (múi 6°, WGS84 UTM, kinh vĩ độ) thì trả rỗng để tự chọn theo vị trí */
  const maMui3 = (m) => (/^[\d.]+$/.test(String(m || '')) ? String(m) : '');
  const tenMa = (m) => (m === 'g' ? 'VN-2000 kinh vĩ độ' : /w$/.test(m) ? 'WGS84 UTM ' + (parseFloat(m) + 183) / 6 + 'N' : 'KTT ' + doPhut(parseFloat(m)) + (/u$/.test(String(m)) ? ' (múi 6°)' : ''));

  /* Điểm thuộc tỉnh nào, tỉnh cũ nào, kinh tuyến nào. chac = false: chưa đủ dữ liệu để tự chọn kinh tuyến.
     Ranh phường/xã đã giản lược nên giữa hai xã có khe hở (~2% diện tích): điểm rơi vào khe thì lấy xã gần nhất trong ~1,3 km (gan = true).
     Dữ liệu còn 31 cặp xã trùng ranh, 28 cặp trùng hoàn toàn (PXA.trung): nêu cả hai tên, khác kinh tuyến thì không tự chọn. */
  function khuVuc(lat, lng) {
    const px = window.PXA, co = px && px.coDuLieu && px.coDuLieu(); let dv = co ? px.timDV(lng, lat) : null, gan = false;
    if (co && !dv) for (const r of [0.002, 0.005, 0.012]) { for (let i = 0; i < 8 && !dv; i++) dv = px.timDV(lng + r * Math.cos(i * Math.PI / 4), lat + r * Math.sin(i * Math.PI / 4)); if (dv) { gan = true; break; } }
    const g = window.__legal, p = !dv && g && g.provLL ? g.provLL(lat, lng) : null, tinh = dv ? px.tenTinh(dv) : p ? p.name : '';
    const cua = (t, d) => { const ks = khuc(t); return new Set(ks.map((x) => x[2])).size < 2 ? ks[0] : d ? ks.find((q) => +d.ma <= q[0]) : null; };
    if (!khuc(tinh).length) return { tinh: '', cu: '', ktt: null, dv: null, chac: false, gop: false };
    const tr = dv && px.trung ? px.trung(dv) : null, x = cua(tinh, dv), y = tr ? cua(px.tenTinh(tr), tr) : null, lech = !!y && y[2] !== x[2];
    return { tinh, dv, gan, trung: tr, gop: new Set(khuc(tinh).map((q) => q[2])).size > 1, chac: !!x && !lech, cu: x && x[1] !== tinh ? x[1] : '', ktt: x && !lech ? x[2] : null, cac: lech && x ? [x[2], y[2]] : [], tinhB: tr && px.tenTinh(tr) !== tinh ? px.tenTinh(tr) : '', nghi: x ? KTT_NGHI[x[1]] || '' : '' };
  }
  const noi = (v) => (v.dv ? (v.gan ? 'gần ' : '') + PXA.tenDV(v.dv) + (v.trung ? (v.tinhB && v.tinh ? ', ' + v.tinh : '') + ' hoặc ' + PXA.tenDV(v.trung) : '') + ', ' : '') + (v.tinh && v.tinhB || v.tinh || 'ngoài Việt Nam');
  /* tỉnh mà các nguồn ghi kinh tuyến trục khác nhau: nhắc cả trên màn hình lẫn trong bản chép, bản in */
  const canhNghi = (v) => (v && v.nghi ? 'Kinh tuyến trục của ' + (v.cu || v.tinh) + ' chưa thống nhất giữa các nguồn (' + v.nghi + '), cần đối chiếu với hồ sơ.' : '');
  const thieuKTT = (v) => (v && v.tinhB && v.cac.length ? 'Hai xã ở đây đang trùng ranh trong app nên chưa rõ kinh tuyến trục: chọn ' + doPhut(v.cac[0]) + ' nếu thuộc ' + v.tinh + ', ' + doPhut(v.cac[1]) + ' nếu thuộc ' + v.tinhB + '.' : 'Chưa xác định được kinh tuyến trục, hãy chọn ở dưới.');
  const canXa = (v) => !!(v.tinh && !v.chac && window.PXA && PXA.nap && !PXA.coDuLieu());   // cần tải ranh phường/xã (6,5 MB) mới biết tỉnh cũ

  /* ---------- 1c. Đọc tọa độ người dùng gõ hoặc dán ---------- */
  /* mọi cách hiểu một con số: 588.123 có thể là 588,123 hoặc 588123 → trả cả hai, để khoảng giá trị quyết định */
  function docSo(t) {
    t = String(t).trim().replace(/[\u00a0\u202f']/g, ' ').replace(/ (?=\d{3}(?:\D|$))/g, '').replace(/[.,]+$/, '');
    if (!/^[-+]?\d[\d.,]*$/.test(t)) return [];
    const c = t.split('.').length - 1, p = t.split(',').length - 1, kq = [];
    if (c && p) { const tp = t.lastIndexOf('.') > t.lastIndexOf(',') ? '.' : ',', ng = tp === '.' ? ',' : '.'; if ((tp === '.' ? c : p) === 1) kq.push(+t.split(ng).join('').replace(tp, '.')); }
    else if (c + p > 1) { if (/^[-+]?\d{1,3}([.,]\d{3})+$/.test(t)) kq.push(+t.replace(/[.,]/g, '')); }
    else if (c + p === 1) { kq.push(+t.replace(',', '.')); if (/^[-+]?\d{1,3}[.,]\d{3}$/.test(t)) kq.push(+t.replace(/[.,]/, '')); }
    else kq.push(+t);
    return kq.filter((v) => isFinite(v));
  }
  const laX = (v) => v >= 900000 && v <= 2650000, laY = (v) => v >= 150000 && v < 900000, laB = (v) => v >= 6 && v <= 24, laL = (v) => v >= 101 && v <= 118;
  /* ghép 2 con số thành tọa độ; dao = người dùng để Y (Đông) hoặc kinh độ đứng trước */
  function ghep(a, b) {
    for (const u of docSo(a)) for (const v of docSo(b)) {
      if (laX(u) && laY(v)) return { loai: 'vn', X: u, Y: v, dao: false };
      if (laY(u) && laX(v)) return { loai: 'vn', X: v, Y: u, dao: true };
      if (laB(u) && laL(v)) return { loai: 'gps', lat: u, lng: v, dao: false };
      if (laL(u) && laB(v)) return { loai: 'gps', lat: v, lng: u, dao: true };
    }
    return null;
  }
  const CHU_TD = new Set(['x', 'y', 'n', 'e', 'b', 'd', 'm', 'lat', 'lng', 'lon', 'long', 'vi', 'kinh', 'do', 'bac', 'dong', 'toa', 'gps', 'vn', 'wgs']);
  function docToaDo(q) {
    q = String(q || '').trim(); if (!/\d/.test(q) || q.length > (/^https?:/i.test(q) ? 4000 : 400)) return null;
    if (/%[0-9a-f]{2}/i.test(q)) { try { q = decodeURIComponent(q); } catch (e) { /* giữ nguyên chữ đã dán */ } }
    const m = /!3d(-?[\d.]+)!4d(-?[\d.]+)/.exec(q) || /[@=/:](-?\d{1,2}\.\d+),[\s+]*(-?\d{2,3}\.\d+)/.exec(q);      // link Google Maps (!3d!4d = ghim, @ = tâm màn hình), link vị trí của app
    const lk = /https?:|www\.|google\.|phaply\/map\/|loc:/i.test(q);                                                     // không phải link thì phải đủ 3 số lẻ: "Lô 1/12.5, 105.0" là địa chỉ, không phải GPS
    if (m && (lk || (/\.\d{3}/.test(m[1]) && /\.\d{3}/.test(m[2])))) { const r = ghep(m[1], m[2]); if (r) return r; }
    if (/https?:/i.test(q)) return null;
    const dms = [...q.matchAll(/(\d{1,3})\s*[°ºᵒ]\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*['’′´]\s*)?(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:["”″]|''|’’))?/g)];
    if (dms.length === 2) { const g = dms.map((d) => +d[1] + (+(d[2] || '0').replace(',', '.')) / 60 + (+(d[3] || '0').replace(',', '.')) / 3600); return ghep(String(g[0]), String(g[1])); }
    if ((q.match(/\p{L}+/gu) || []).some((w) => !CHU_TD.has(boDau(w).toLowerCase()))) return null;                            // có chữ khác nhãn tọa độ → là tên đường, địa chỉ
    const s = q.replace(/VN-?2000|WGS-?84/gi, ' ').replace(/[\p{L}=:()]+/gu, ' ; ').trim();
    const cach = [/[;\t\n|/]+/, /,\s+|\s+,|;/, /[\s;]+/, /[,;]/].map((r) => s.split(r)).concat([s.match(/\d{1,3}(?:[ \u00a0]\d{3})+(?:[.,]\d+)?/g) || []]);
    for (const c of cach) { const p = c.map((x) => x.trim()).filter((x) => /\d/.test(x)); if (p.length === 2) { const r = ghep(p[0], p[1]); if (r) return r; } }
    return null;
  }
  /* X, Y không ghi kinh tuyến trục: thử mọi kinh tuyến, chỉ giữ nơi tỉnh cũ đúng là dùng kinh tuyến đó.
     hang 0 = khớp tỉnh cũ · 1 = tỉnh gộp chưa rõ tỉnh cũ, hoặc hai xã trùng ranh khác kinh tuyến · 2 = kinh tuyến của tỉnh cùng gộp (hồ sơ sau sáp nhập có thể dùng).
     Cùng hạng: đang phóng gần thì nơi gần màn hình đứng trước; đang xem cả nước thì tỉnh có nhiều dự án trong app đứng trước. */
  function timKTT(X, Y, gan) {
    const kq = [], xa = !gan || gan.z < 9, da = (window.__legal && __legal.ALL) || [], dem = (t) => da.filter((o) => o.prov && o.prov.name === t).length;
    DS_KTT.forEach((k) => {
      const q = vnToWgs(X, Y, k), v = khuVuc(q[0], q[1]); if (!v.tinh) return;
      const hang = v.ktt === k ? 0 : v.cac.includes(k) ? 1 : khuc(v.tinh).some((x) => x[2] === k) ? (v.chac ? 2 : 1) : -1;
      if (hang >= 0) kq.push({ k, lat: q[0], lng: q[1], v, hang, xa: gan ? Math.hypot((q[1] - gan.lng) * Math.cos(q[0] * R), q[0] - gan.lat) : 0 });
    });
    return kq.sort((a, b) => a.hang - b.hang || (xa ? dem(b.v.tinh) - dem(a.v.tinh) : 0) || a.xa - b.xa);
  }

  /* ---------- 4a. Bảng tọa độ góc: mỗi dòng một góc; cột số thứ tự, chiều dài cạnh, dòng tiêu đề đều tự bỏ qua ---------- */
  function docBang(txt) {
    const dong = String(txt || '').split(/\r?\n/).map((d) => d.trim()).filter(Boolean), goc = [], bo = [];
    const tach = (d) => [d.split(/[\t;|]+/), d.split(/\s+/), d.split(/[\s;|]+|,(?=\s)/), d.split(/,/), [].concat(...d.split(/[\t;|]+/).map((x) => x.match(/\d{1,3}(?:[ \u00a0]\d{3})+(?:[.,]\d+)?|[^\s]+/g) || []))];
    /* Cột khác dễ giống tọa độ: số thứ tự 6…24 và cạnh 6…24 m giống vĩ độ, góc đánh số 101…118 giống kinh độ, cạnh ghi 150.123 giống Y = 150123.
       Nên lấy cặp cột cùng vị trí với đa số dòng (uu), đứng sát nhau; còn phân vân thì lấy số nhiều chữ số lẻ (GPS) hoặc số chỉ hiểu được một cách (VN-2000) */
    const cap = (d, vn, uu) => {
      for (const o of tach(d)) {
        const p = o.map((x) => x.trim().replace(/^[A-Za-zĐđ]\s*[=:]\s*/, '')).filter(Boolean), g = p.map(docSo), ds = [];
        g.forEach((a, i) => { if (a.some(vn ? laX : laB)) g.forEach((b, j) => { if (j !== i && b.some(vn ? laY : laL)) ds.push([i, j]); }); });
        if (!ds.length) continue;
        const le = (k) => (/[.,](\d+)$/.exec(p[k]) || ['', ''])[1].length, diem = (c) => (c[0] - c[1] === uu ? 1000 : 0) + (Math.abs(c[0] - c[1]) === 1 ? 100 : 0) + (vn ? (g[c[0]].length === 1) + (g[c[1]].length === 1) : le(c[0]) + le(c[1]));
        const so2 = new Set(ds.map((c) => c[0])).size > 1 && new Set(ds.map((c) => c[1])).size > 1, [i, j] = ds.sort((a, b) => diem(b) - diem(a))[0];
        const tr = p.slice(0, Math.min(i, j)), dau = tr.find((x) => /[a-zđ]/i.test(x) && /\d/.test(x) && x.length <= 12) || tr[0] || '';
        return { a: g[i].find(vn ? laX : laB), b: g[j].find(vn ? laY : laL), dao: j < i, lech: i - j, hai: so2, ten: dau.slice(0, 12) };
      }
      return null;
    };
    const vn = dong.filter((d) => cap(d, true)).length, gps = vn >= 3 ? 0 : dong.filter((d) => cap(d, false)).length, laVn = vn >= gps;
    let dao = 0, hai = 0; const dem = {}; dong.forEach((d) => { const c = cap(d, laVn); if (c) { dem[c.lech] = (dem[c.lech] || 0) + 1; if (c.hai) hai++; } });
    const nhieu = Object.keys(dem).sort((a, b) => dem[b] - dem[a])[0], uu = nhieu == null ? null : +nhieu;
    dong.forEach((d) => { const c = cap(d, laVn, uu); if (!c) { bo.push(d); return; } if (c.dao) dao++; const t = goc[goc.length - 1]; if (t && t.a === c.a && t.b === c.b) return; goc.push(c); });
    if (goc.length > 3 && goc[0].a === goc[goc.length - 1].a && goc[0].b === goc[goc.length - 1].b) goc.pop();                    // dòng cuối lặp lại góc đầu
    /* góc thiếu tên hoặc trùng tên: đặt theo thứ tự dòng, tránh số đã có góc khác dùng */
    const lan = {}; goc.forEach((g) => { lan[g.ten] = (lan[g.ten] || 0) + 1; }); const co = new Set(goc.map((g) => g.ten).filter((t) => t && lan[t] === 1));
    goc.forEach((g, i) => { if (g.ten && lan[g.ten] === 1) return; let k = i + 1; while (co.has(String(k))) k++; g.ten = String(k); co.add(g.ten); });
    return { loai: laVn ? 'vn' : 'gps', goc, bo, dao: dao > goc.length / 2, hai: laVn && hai > goc.length / 2 };
  }
  /* mặt phẳng: ds = [[X, Y], …] */
  const dienTich = (ds) => Math.abs(ds.reduce((s, a, i) => { const b = ds[(i + 1) % ds.length]; return s + (a[0] - ds[0][0]) * (b[1] - ds[0][1]) - (b[0] - ds[0][0]) * (a[1] - ds[0][1]); }, 0)) / 2;
  const canh = (ds) => ds.map((a, i) => { const b = ds[(i + 1) % ds.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); });
  function tuCat(ds) {   // hai cạnh cắt nhau → thường do dán sai thứ tự góc; trả [cạnh i, cạnh j]
    const n = ds.length, h = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const a = ds[i], b = ds[(i + 1) % n], c = ds[j], d = ds[(j + 1) % n];
      if (h(a, b, c) * h(a, b, d) < 0 && h(c, d, a) * h(c, d, b) < 0) return [i, j];
    }
    return null;
  }

  /* ---------- 5. Loại đất theo lớp QHC: đọc ô bản đồ mức 15 (mức nhỏ hơn đã gộp hình, sai số lớn) ---------- */
  const Z = 32768, kho = {};
  const oCua = (lat, lng) => { const s = Math.sin(lat * R); return [(lng + 180) / 360 * Z, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * Z]; };
  const nguonTai = (lat, lng) => { const q = (window.__legal && __legal.QHC) || {}; return Object.keys(q).map((k) => Object.assign({ k }, q[k])).find((n) => lat >= n.b[0][0] && lat <= n.b[1][0] && lng >= n.b[0][1] && lng <= n.b[1][1]) || null; };
  /* khung chữ nhật của bản vẽ trùm cả một phần tỉnh bên (Văn Giang, Bắc Ninh, Phúc Yên): chỗ đó không phải "bản vẽ để trống" mà là ngoài phạm vi đồ án */
  const TINH_QHC = { sdd: 'Hà Nội', dn: 'Đà Nẵng' }, ngoaiQHC = (ng, v) => !!(TINH_QHC[ng.k] && v.tinh && !v.tinhB && v.tinh !== TINH_QHC[ng.k]);
  const tb = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  function oDat(ng, x, y) {
    const c = kho[ng.url] || (kho[ng.url] = { src: new protomapsL.PmtilesSource(ng.url, false), o: new Map() }), id = x + '/' + y;
    if (!c.o.has(id)) { if (c.o.size > 200) c.o.clear(); const p = c.src.get({ z: 15, x, y }, 256).then((m) => m.get('sdd') || []); p.catch(() => c.o.delete(id)); c.o.set(id, p); }
    return c.o.get(id);
  }
  function trongO(f, x, y) {
    const b = f.bbox; if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) return false;
    let t = false; f.geom.forEach((r) => { for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i].y > y) !== (r[j].y > y) && x < (r[j].x - r[i].x) * (y - r[i].y) / (r[j].y - r[i].y) + r[i].x) t = !t; });
    return t;
  }
  const trongVong = (rs, x, y) => { let t = false; rs.forEach((r) => { for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) t = !t; }); return t; };
  /* các hình chứa điểm, hình nằm trên cùng đứng đầu; null = ngoài vùng có dữ liệu */
  async function datTai(lat, lng) {
    const ng = nguonTai(lat, lng); if (!ng) return null;
    const o = oCua(lat, lng), X = Math.floor(o[0]), Y = Math.floor(o[1]), fs = await oDat(ng, X, Y);
    return { ng, ds: fs.filter((f) => trongO(f, (o[0] - X) * 256, (o[1] - Y) * 256)).reverse().map((f) => f.props) };
  }
  /* Rải lưới điểm đều trong ranh (rs: các vòng [lng, lat], vòng sau là lỗ), tra từng điểm. ~40.000 điểm; đã so phép giao diện tích chính xác: lệch ≤ 0,05 điểm % */
  function luoi(rs, m2) {
    const v = rs[0], x0 = Math.min(...v.map((p) => p[0])), x1 = Math.max(...v.map((p) => p[0])), y0 = Math.min(...v.map((p) => p[1])), y1 = Math.max(...v.map((p) => p[1]));
    /* quét từng hàng: tìm chỗ hàng cắt ranh rồi rải điểm giữa từng cặp giao điểm, nên ranh vài nghìn đỉnh vẫn nhanh */
    const cat = (y) => { const xs = []; rs.forEach((r) => { for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y)) xs.push((r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]); }); return xs.sort((a, b) => a - b); };
    /* ranh tự cắt (hình số 8): diện tích có dấu có khi gần 0 trong khi vùng quét rất rộng → đo phần thật sự quét (phu) để bước lưới không quá nhỏ.
       Cắt lát thêm tại từng đỉnh, nên ranh không tự cắt thì phu đúng bằng diện tích, kể cả khu hẹp hoặc khu chữ L mỏng */
    const kx = 111320 * Math.cos((y0 + y1) / 2 * R), ky = 110650, ys = Array.from({ length: 301 }, (_, n) => y0 + n * (y1 - y0) / 300); let phu = 0;
    if (rs.reduce((a, r) => a + r.length, 0) <= 2000) rs.forEach((r) => r.forEach((p) => { if (p[1] > y0 && p[1] < y1) ys.push(p[1]); })); ys.sort((a, b) => a - b);
    for (let n = 1; n < ys.length; n++) { const h = ys[n] - ys[n - 1]; if (!(h > 0)) continue; const xs = cat(ys[n - 1] + h / 2); for (let k = 0; k + 1 < xs.length; k += 2) phu += (xs[k + 1] - xs[k]) * kx * h * ky; }
    const buoc = Math.max(0.2, Math.sqrt(Math.max(m2, phu) / 40000)), dy = buoc / ky, dx = buoc / kx, ds = [];
    for (let y = y0 + dy / 2; y < y1; y += dy) {
      const xs = cat(y); for (let k = 0; k + 1 < xs.length; k += 2) for (let n = Math.max(0, Math.ceil((xs[k] - x0) / dx - 0.5)), x; (x = x0 + (n + 0.5) * dx) < xs[k + 1]; n++) ds.push([x, y]);
    }
    return { ds, buoc, phu };
  }
  /* khung [x nhỏ, y nhỏ, x lớn, y lớn] của một hình GeoJSON */
  function khungHinh(g) { const b = [Infinity, Infinity, -Infinity, -Infinity], di = (c) => { if (typeof c[0] === 'number') { b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]); } else c.forEach(di); }; if (g && g.coordinates) di(g.coordinates); return b; }
  async function phanTram(rs, m2) {
    const g = luoi(rs, m2), v = rs[0], ng = nguonTai(v.reduce((s, p) => s + p[1], 0) / v.length, v.reduce((s, p) => s + p[0], 0) / v.length);
    const kq = { ng, buoc: g.buoc, diem: g.ds.length, chong: 0, trong: 0, loai: [], gpkg: [], tuCat: g.phu > m2 * 1.1 }; if (!g.ds.length || kq.tuCat) return kq;
    if (ng) {
      const o = g.ds.map((p) => oCua(p[1], p[0])), can = new Map(); o.forEach((q) => { const X = Math.floor(q[0]), Y = Math.floor(q[1]); can.set(X + '/' + Y, [X, Y]); });
      if (can.size > 120) kq.lon = true;
      else {
        const fs = new Map(); await Promise.all([...can].map(async ([id, q]) => { fs.set(id, await oDat(ng, q[0], q[1])); }));
        const dem = new Map();
        o.forEach((q) => {
          const X = Math.floor(q[0]), Y = Math.floor(q[1]), ds = fs.get(X + '/' + Y), x = (q[0] - X) * 256, y = (q[1] - Y) * 256; let tren = null, n = 0;
          for (let i = ds.length - 1; i >= 0; i--) if (trongO(ds[i], x, y)) { if (!tren) tren = ds[i].props; n++; }
          if (!tren) { kq.trong++; return; } if (n > 1) kq.chong++;
          const id = tren.p + '|' + tren.l, d = dem.get(id) || { l: tren.l, c: tren.c, p: tren.p, n: 0 }; d.n++; dem.set(id, d);
        });
        kq.loai = [...dem.values()].sort((a, b) => b.n - a.n);
        if (!kq.loai.length && ngoaiQHC(ng, khuVuc(tb(v.map((p) => p[1])), tb(v.map((p) => p[0]))))) kq.ng = null;
      }
    }
    /* các bộ GPKG (QHCT, QHPK…) đang bật: tính theo chức năng lô đất */
    const gp = window.GPK && GPK.loDat ? GPK.loDat() : [];
    const kh = khungHinh({ coordinates: [v] });
    gp.forEach((b) => {
      /* chỉ xét lô có khung chạm khu đất (đồ án 1/500 có thể vài nghìn lô); hai lô chồng nhau thì lấy lô vẽ sau, nằm trên */
      const lo = b.lo.filter((f) => { const k = khungHinh(f.geometry); return k[0] <= kh[2] && k[2] >= kh[0] && k[1] <= kh[3] && k[3] >= kh[1]; }).reverse();
      const dem = new Map(); let co = 0;
      g.ds.forEach((p) => { const f = lo.find((l) => GPK.chua(l, p[0], p[1])); if (!f) return; co++; const q = f.properties, l = q.tenHienThi || q.chucNang || q.phanLoai || q.tenDoiTuong || 'Chưa ghi chức năng', d = dem.get(l) || { l, c: GPK.mau(q), n: 0 }; d.n++; dem.set(l, d); });
      if (co) kq.gpkg.push({ bo: b.bo, canCu: b.canCu, loai: [...dem.values()].sort((a, c) => c.n - a.n), trong: g.ds.length - co });
    });
    return kq;
  }
  /* chia tổng thành số nguyên theo tỷ lệ mà cộng lại vẫn đúng tổng: phần dư lớn nhất được cộng thêm */
  function tronTong(ns, tong) {
    const t = ns.reduce((a, b) => a + b, 0); if (!t) return ns.map(() => 0);
    const p = ns.map((n) => n / t * tong), k = p.map(Math.floor); let du = tong - k.reduce((a, b) => a + b, 0);
    p.map((v, i) => [v - k[i], i]).sort((a, b) => b[0] - a[0]).forEach((q) => { if (du > 0) { k[q[1]]++; du--; } });
    return k;
  }

  /* ================= KHUNG GIAO DIỆN ================= */
  const CSS = `
  .tc-bar a { display: flex; align-items: center; justify-content: center; }
  .tc-bar a.on { background: var(--navy); color: #fff; }
  .mp-findwrap.open { z-index: 801; }
  .mp-box.tc-chon #mpLeaf, .mp-box.tc-chon #mpLeaf .leaflet-interactive { cursor: crosshair; }
  .mp-box.tc-chon #mpLeaf .leaflet-interactive:focus { outline: none; }
  .tc-panel { position: absolute; z-index: 802; left: 0; right: 0; bottom: 0; height: 45%; display: flex; flex-direction: column; background: var(--card); color: var(--ink); font-size: 13px; line-height: 1.45; border-radius: 12px 12px 0 0; box-shadow: 0 -3px 14px rgba(0,0,0,.28); }
  .tc-panel[hidden] { display: none; }
  .tc-panel.cao { height: 88%; }
  .mp-box.tc-mo:not(.mp-2p) .leaflet-bottom { bottom: 45%; }
  .mp-box.tc-mo:not(.mp-2p) .mp-tools.mp-tools-in { bottom: calc(45% + 58px); }
  .mp-box.mp-2p .tc-panel { left: auto; top: 0; width: 340px; height: auto; border-left: 1px solid var(--line); border-radius: 0; box-shadow: -2px 0 8px rgba(0,0,0,.15); }
  body.mp-fs-on .mp-box.mp-2p .tc-panel { top: 54px; }
  .mp-box.mp-2p.tc-mo .leaflet-right { right: 348px !important; }
  @media (min-width: 900px) { body.tc-mo .mp-side, body.tc-mo .mp-ptg-r { visibility: hidden; } }
  .tc-h { display: flex; align-items: center; gap: 2px; padding: 6px 6px 6px 12px; border-bottom: 1px solid var(--line); }
  .tc-h b { flex: 1; font-size: 14px; color: var(--navy); }
  .tc-h button { width: 34px; height: 32px; border: 0; border-radius: 6px; background: none; font: inherit; font-size: 20px; line-height: 1; color: var(--muted); cursor: pointer; }
  .tc-h button:hover { background: #eef2f8; color: var(--navy); }
  .mp-box.mp-2p .tc-cao { display: none; }
  .tc-b { flex: 1 1 auto; overflow: auto; padding: 2px 12px calc(14px + var(--sab, 0px)); -webkit-overflow-scrolling: touch; }
  .tc-m { padding: 8px 0 9px; border-bottom: 1px solid var(--line); }
  .tc-m:last-child { border-bottom: 0; }
  .tc-m h4 { margin: 0 0 3px; font-size: 12.5px; font-weight: 700; color: var(--navy-2); }
  .tc-d { display: flex; gap: 8px; padding: 1px 0; }
  .tc-d span { flex: 0 0 96px; color: var(--muted); }
  .tc-d b { flex: 1; min-width: 0; font-weight: 600; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
  .tc-panel i.m { display: inline-block; width: 11px; height: 11px; margin-right: 6px; border-radius: 2px; border: 1px solid rgba(0,0,0,.18); vertical-align: -1px; }
  .tc-n { margin: 3px 0 0; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }
  .tc-n.do { color: #b3261e; }
  .tc-nut { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 7px; }
  .tc-nut button, .tc-nut a { font: inherit; font-size: 12.5px; font-weight: 600; line-height: 1.3; padding: 6px 10px; border: 1px solid #c9d1de; border-radius: 6px; background: #fff; color: var(--navy); cursor: pointer; text-decoration: none; }
  .tc-nut button:hover, .tc-nut a:hover { background: #eef3fa; }
  .tc-nut .ch { background: var(--navy); border-color: var(--navy); color: #fff; }
  .tc-nut .ch:hover { background: var(--navy-2); }
  .tc-nut button:disabled { opacity: .5; cursor: default; }
  .tc-panel select, .tc-panel input[type=text], .tc-panel textarea { font: inherit; font-size: 12.5px; color: inherit; border: 1px solid #c9d1de; border-radius: 6px; background: #fff; padding: 5px 7px; max-width: 100%; box-sizing: border-box; }
  .tc-panel textarea { display: block; width: 100%; height: 118px; resize: vertical; font-family: ui-monospace, Consolas, monospace; white-space: pre; overflow: auto; }
  .tc-panel :is(button, a, select, input, textarea):focus-visible { outline: 2px solid #1a73e8; outline-offset: 1px; }
  @media (hover: none) { .tc-panel select, .tc-panel input[type=text], .tc-panel textarea { font-size: 16px; } }
  .tc-f { display: flex; align-items: center; gap: 8px; margin-top: 6px; }
  .tc-f > span { flex: 0 0 96px; color: var(--muted); }
  .tc-f > select, .tc-f > input { flex: 1; min-width: 0; }
  .tc-tb { width: 100%; margin-top: 4px; border-collapse: collapse; font-size: 12.5px; font-variant-numeric: tabular-nums; }
  .tc-tb th { text-align: left; font-weight: 600; color: var(--muted); padding: 3px 3px; border-bottom: 1px solid var(--line); }
  .tc-tb td { padding: 3px 3px; border-bottom: 1px solid #f0f3f7; vertical-align: top; }
  .tc-tb .s { text-align: right; white-space: nowrap; }
  .tc-tb tr.t td { font-weight: 700; border-bottom: 0; }
  .tc-tb small { display: block; color: var(--muted); font-size: 11.5px; }
  .tc-to { font-size: 19px; font-weight: 700; color: var(--navy); font-variant-numeric: tabular-nums; }
  .tc-tep label { display: flex; align-items: center; gap: 6px; cursor: pointer; }
  .tc-tep label b { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .tc-panel details summary { cursor: pointer; font-size: 12.5px; font-weight: 600; color: var(--navy-2); margin-top: 6px; }
  .tc-bao { position: absolute; z-index: 803; left: 50%; bottom: 14px; transform: translateX(-50%); background: rgba(18,35,63,.95); color: #fff; font-size: 12.5px; padding: 7px 13px; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,.3); pointer-events: none; max-width: calc(100% - 40px); }
  .tc-pp { display: flex; flex-wrap: wrap; gap: 2px 12px; margin-top: 6px; padding-top: 4px; border-top: 1px solid var(--line); }
  .tc-pp button { border: 0; background: none; padding: 3px 0; font: inherit; font-size: 12px; font-weight: 600; color: #1a56b0; cursor: pointer; }
  .tc-pp button:hover { text-decoration: underline; }
  .tc-ghim i { display: block; width: 14px; height: 14px; margin: 3px; box-sizing: border-box; border: 3px solid #d93025; border-radius: 50%; background: #fff; box-shadow: 0 0 0 2px #fff, 0 1px 5px 2px rgba(0,0,0,.45); }
  .tc-goc { font-size: 11px; font-weight: 700; color: #7a0040; text-shadow: 0 0 2px #fff, 0 0 2px #fff, 0 0 3px #fff; white-space: nowrap; }
  .tc-chu { font-size: 11px; color: #12233f; text-shadow: 0 0 2px #fff, 0 0 2px #fff, 0 0 3px #fff; white-space: pre; line-height: 1.2; }
  .tc-doc { display: flex; align-items: center; gap: 6px; background: rgba(255,255,255,.92); border: 1px solid #9aa4b5; border-radius: 4px; padding: 2px 4px 2px 6px; font-size: 11px; line-height: 1.4; color: #1d2b44; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .tc-doc b { display: block; font-weight: 600; } .tc-doc select { font: inherit; font-size: 11px; max-width: 86px; border: 1px solid #c9d1de; border-radius: 4px; background: #fff; color: inherit; padding: 1px; }
  .tc-tha { position: absolute; inset: 0; z-index: 900; display: flex; align-items: center; justify-content: center; background: rgba(18,35,63,.55); color: #fff; font-size: 16px; font-weight: 700; text-align: center; padding: 20px; pointer-events: none; }
  .leaflet-tc-pane > canvas { pointer-events: none; }
  @media print { .tc-panel, .tc-bao, .tc-doc, .tc-bar { display: none !important; } }`;
  const HINH = {
    phieu: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    dat: '<path d="M5 7l11-2.5 3.5 10L10 19.5l-6-4z"/><path d="M5 7h.01M16 4.5h.01M19.5 14.5h.01M10 19.5h.01M4 15.5h.01" stroke-width="4.6"/>',
    tep: '<path d="M13 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V9z"/><path d="M13 3v6h6M12 12v6M9 15h6"/>'
  };
  const TEN = { phieu: 'Phiếu tra cứu tại điểm', dat: 'Kiểm tra khu đất', tep: 'Mở tệp xem tạm' };
  const GOI = { phieu: 'Phiếu tra cứu: bấm nút này rồi bấm một điểm trên bản đồ', dat: 'Kiểm tra khu đất: dán tọa độ góc, xem diện tích và loại đất', tep: 'Mở tệp xem tạm: KML, KMZ, GeoJSON, DXF' };
  const S = { map: null, box: null, el: null, than: null, che: '', ma: '', lan: 0, P: null, mk: null, tep: [], dem: 0, D: { txt: '', ma: '', gt: '' }, gDat: null };
  const LENH = {};                                   // lệnh của các nút trong bảng: data-tc="tên lệnh"

  function bao(t) { const c = S.box.querySelector('.tc-bao'); if (c) c.remove(); const d = L.DomUtil.create('div', 'tc-bao', S.box); d.setAttribute('role', 'status'); d.textContent = t; setTimeout(() => d.remove(), 2600); }
  function chep(t, xong) {
    const cu = () => { const x = document.createElement('textarea'); x.value = t; x.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(x); x.select(); let k = false; try { k = document.execCommand('copy'); } catch (e) { k = false; } x.remove(); return k; };
    const kq = (k) => bao(k ? xong || 'Đã chép.' : 'Trình duyệt không cho chép tự động.');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(() => kq(true), () => kq(cu())); else kq(cu());
  }
  function taiVe(ten, nd, loai) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([nd], { type: loai })); a.download = ten; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
  const tenTep = (t, duoi) => boDau(t).replace(/\.[a-z0-9]+$/i, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) + duoi;
  const hai = (n) => String(n).padStart(2, '0'), luc = () => { const d = new Date(); return hai(d.getDate()) + '/' + hai(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + hai(d.getHours()) + ':' + hai(d.getMinutes()); };

  /* ô chọn kinh tuyến trục. goiY: các kinh tuyến khớp tọa độ, xếp lên đầu */
  const TINH_KTT = {}; Object.keys(KTT).forEach((t) => khuc(t).forEach((x) => { const a = TINH_KTT[x[2]] || (TINH_KTT[x[2]] = []); if (!a.includes(x[1])) a.push(x[1]); }));
  function chonKTT(lenh, ma, tuDong, goiY, utm) {
    const o = (m, t) => '<option value="' + m + '"' + (String(m) === String(ma) ? ' selected' : '') + '>' + E(t) + '</option>', gy = goiY || [];
    return '<select data-tc="' + lenh + '" aria-label="Kinh tuyến trục">' + (tuDong != null ? o('', tuDong) : '') +
      (gy.length ? '<optgroup label="Khớp với tọa độ này">' + gy.map((g) => o(g.k, doPhut(g.k) + ' · ' + noi(g.v))).join('') + '</optgroup>' : '') +
      '<optgroup label="VN-2000 múi 3°">' + DS_KTT.filter((k) => !gy.some((g) => g.k === k)).map((k) => o(k, doPhut(k) + ' · ' + TINH_KTT[k].join(', '))).join('') + '</optgroup>' +
      '<optgroup label="VN-2000 múi 6°">' + o('105u', "105°00' (múi 6°)") + o('111u', "111°00' (múi 6°)") + '</optgroup>' +
      (utm ? '<optgroup label="Hệ khác">' + o('105w', 'WGS84 UTM 48N') + o('111w', 'WGS84 UTM 49N') + '</optgroup>' : '') + '</select>';
  }

  const tamNhin = () => (S.map ? Object.assign({ z: S.map.getZoom() }, S.map.getCenter()) : null);
  /* X, Y không ghi kinh tuyến trục thường khớp vài nơi: bày ra cho người dùng chọn, tránh đặt sai chỗ mà không biết */
  function chonNoi(lenh, goiY, dung, i) {
    const ds = goiY.filter((g) => g.hang < 2 || String(g.k) === String(dung)), g = ds.find((x) => String(x.k) === String(dung));
    if (ds.length < 2) return g ? '<div class="tc-d" style="margin-top:4px"><span>Đang đặt tại</span><b>' + E(noi(g.v)) + '</b></div>' : '';
    return '<p class="tc-n">Tọa độ không ghi kinh tuyến trục nên khớp ' + ds.length + ' nơi. Chọn đúng nơi:</p><div class="tc-nut">' + ds.map((x) => '<button type="button" data-tc="' + lenh + '" data-ma="' + x.k + '"' + (i != null ? ' data-i="' + i + '"' : '') + ' aria-pressed="' + (x === g) + '"' + (x === g ? ' class="ch"' : '') + '>' + E(noi(x.v)) + '</button>').join('') + '</div>';
  }

  function mo(che) {
    if (document.body.classList.contains('mp-list-open')) { const b = document.getElementById('mpFsList'); if (b) b.click(); }   // toàn màn hình trên điện thoại: danh sách dự án đang mở sẽ đè lên bảng này
    S.che = che; S.el.hidden = false; S.el.dataset.che = che;
    S.el.querySelector('.tc-h b').textContent = TEN[che];
    S.box.classList.add('tc-mo'); document.body.classList.add('tc-mo'); S.box.classList.toggle('tc-chon', che === 'phieu');
    S.box.querySelectorAll('.tc-bar a').forEach((a) => a.classList.toggle('on', a.dataset.che === che));
    ({ phieu: vePhieu, dat: veDat, tep: veDsTep })[che]();
    if (window.matchMedia('(max-width: 899px)').matches && S.box.getBoundingClientRect().bottom > window.innerHeight + 2) S.box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });   // điện thoại: cuộn trang để thấy trọn bảng
  }
  function dong() {
    S.che = ''; S.lan++; S.el.hidden = true; S.el.classList.remove('cao');
    S.box.classList.remove('tc-mo', 'tc-chon'); document.body.classList.remove('tc-mo');
    S.box.querySelectorAll('.tc-bar a').forEach((a) => a.classList.remove('on'));
    if (S.mk) { S.map.removeLayer(S.mk); S.mk = null; } S.P = null;
  }
  /* đặt nội dung bảng, giữ nguyên chỗ đang cuộn */
  function dat(html) { const y = S.than.scrollTop; S.than.innerHTML = html; S.than.scrollTop = y; }
  const nho = () => !S.box.classList.contains('mp-2p');
  /* đưa một vùng vào giữa phần bản đồ còn trống (trừ các bảng đang mở) */
  function toi(b, z) { S.map.fitBounds(b, mpPad({ padding: [36, 36], maxZoom: z || 18 })); }
  /* điểm vừa bấm bị bảng che thì mới kéo bản đồ */
  function loRa(ll) {
    const p = S.map.latLngToContainerPoint(ll), k = S.map.getSize(), o = mpPad({ padding: [0, 0] }), a = o.paddingTopLeft || [0, 0], b = o.paddingBottomRight || [0, 0], le = 34;
    const x0 = a[0] + le, x1 = k.x - b[0] - le, y0 = a[1] + le, y1 = k.y - b[1] - le;
    if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) S.map.panBy([p.x < x0 || p.x > x1 ? p.x - (x0 + x1) / 2 : 0, p.y < y0 || p.y > y1 ? p.y - (y0 + y1) / 2 : 0]);
  }

  /* ================= 2. PHIẾU TRA CỨU TẠI ĐIỂM ================= */
  /* Mỗi mục dựng một lần ra cả HTML lẫn chữ để chép, nên hai bản luôn khớp nhau */
  function Muc(t) {
    const o = { t, h: '', x: [] };
    o.dg = (k, v, mau) => { if (v == null || v === '') return o; o.h += '<div class="tc-d"><span>' + E(k) + '</span><b>' + (mau ? '<i class="m" style="background:' + E(mau) + '"></i>' : '') + E(v) + '</b></div>'; o.x.push(k + ': ' + v); return o; };
    o.nt = (s, chiHien) => { if (s) { o.h += '<p class="tc-n">' + E(s) + '</p>'; if (!chiHien) o.x.push(s); } return o; };
    return o;
  }
  const gps = (ll) => ll.lat.toFixed(6) + ', ' + ll.lng.toFixed(6);
  const giaiDoan = (ng, p) => String((ng.ph && ng.ph[p]) || 'Chưa rõ giai đoạn').replace(/ \(.*\)$/, '');
  function dungPhieu() {
    /* điểm tìm từ X, Y mang theo kinh tuyến của chính nó (S.P.ma); trùng với kinh tuyến tự chọn thì coi như tự chọn */
    const ll = S.P.ll, v = khuVuc(ll.lat, ll.lng), chon = S.P.ma ? (String(v.ktt) === S.P.ma ? '' : S.P.ma) : S.ma, ma = chon || (v.ktt != null ? String(v.ktt) : ''), ms = [];
    const vt = Muc('Vị trí');
    if (v.dv) vt.dg('Phường, xã', noi(Object.assign({}, v, { tinh: '' })).replace(/, ngoài Việt Nam$/, '')); else if (S.P.px) vt.dg('Phường, xã', S.P.px);
    vt.dg('Tỉnh, thành', v.tinh ? v.tinh + (v.tinhB ? ' hoặc ' + v.tinhB : v.cu ? ' (tỉnh cũ: ' + v.cu + ')' : '') : 'Ngoài ranh giới Việt Nam trong app');
    if (v.trung) vt.nt('Dữ liệu ranh của hai đơn vị này đang trùng nhau, cần đối chiếu.'); else if (v.dv) vt.nt('Ranh phường, xã đã giản lược; điểm sát ranh cần đối chiếu.', true);
    ms.push(vt);

    const td = Muc('Tọa độ'); let xy = null;
    if (ma) { xy = sangXY(ll.lat, ll.lng, ma); td.dg('X (Bắc)', xy[0].toFixed(2)).dg('Y (Đông)', xy[1].toFixed(2)); td.x.push('Hệ tọa độ: VN-2000, ' + tenMa(ma)); }
    else td.nt(v.trung ? thieuKTT(v) : v.gop ? 'Tỉnh này gộp từ các tỉnh cũ khác kinh tuyến trục: chờ tải ranh phường, xã, hoặc chọn ở dưới.' : 'Chọn kinh tuyến trục để có X, Y.');
    td.dg('GPS (WGS84)', gps(ll));
    td.h += '<div class="tc-f"><span>Kinh tuyến trục</span>' + chonKTT('ma', chon, v.ktt != null ? 'Tự chọn: ' + doPhut(v.ktt) : 'Chưa chọn') + '</div>';
    if (!chon && v.ktt != null) td.nt('Kinh tuyến quen dùng ở ' + (v.cu ? v.cu + ' (tỉnh cũ)' : v.tinh) + '. Hồ sơ lập sau sáp nhập có thể dùng kinh tuyến khác.', true).nt(canhNghi(v));
    td.h += '<div class="tc-nut">' + (xy ? '<button type="button" data-tc="chepXY">Chép X, Y</button><button type="button" data-tc="chepCad" title="Dạng Đông,Bắc để dán vào dòng lệnh AutoCAD">Chép cho CAD</button>' : '') + '<button type="button" data-tc="chepGps">Chép GPS</button></div>';
    S.P.xy = xy; ms.push(td);

    const q = Muc('Quy hoạch chung: sử dụng đất'), d = S.P.dat;
    if (d === undefined) q.nt('Đang đọc loại đất…');
    else if (d === 'loi') q.nt('Chưa đọc được lớp sử dụng đất. Kiểm tra mạng rồi bấm lại điểm.');
    else if (!d) q.nt('Ngoài vùng có dữ liệu: app mới có lớp sử dụng đất của Hà Nội và Đà Nẵng.');
    else {
      if (!d.ds.length && ngoaiQHC(d.ng, v)) q.nt('Điểm này thuộc ' + v.tinh + ', ngoài phạm vi ' + d.ng.ten + '. App mới có lớp sử dụng đất của Hà Nội và Đà Nẵng.');
      else if (!d.ds.length) q.nt('Điểm này không nằm trong ô loại đất nào của ' + d.ng.ten + ' (có thể là đường, mặt nước, chỗ bản vẽ để trống' + (v.tinhB ? ' hoặc phần đất ' + (v.tinh === 'Hà Nội' ? v.tinhB : v.tinh) : '') + ').');
      d.ds.slice(0, 4).forEach((p, i) => q.dg(i ? 'Nằm dưới' : 'Loại đất', p.l + ' · ' + giaiDoan(d.ng, p.p) + (p.ha ? ' · ô ' + String(p.ha).replace('.', ',') + ' ha' : ''), p.c));
      if (d.ds.length > 1) q.nt('Bản vẽ có ' + d.ds.length + ' hình chồng nhau tại đây, dòng đầu là hình nằm trên.');
      if (d.ds.length || !ngoaiQHC(d.ng, v)) q.nt(d.ng.ten + '. ' + canCuDong(d.ng.k));
    }
    ms.push(q);

    const pk = window.QHPK && QHPK.tra ? QHPK.tra(ll) : null;
    if (v.tinh === 'Hà Nội' || (pk && pk.length)) {
      const m = Muc('Phân khu, khu công nghiệp');
      if (!pk) m.nt('Chưa tải được ranh phân khu.'); else if (!pk.length) m.nt('Không nằm trong ranh phân khu hay khu công nghiệp nào đang có trong app.');
      else { pk.forEach((p) => { m.dg(p.nhan, [p.ma, p.ten].filter(Boolean).join(' · '), p.mau).dg('Nhóm', p.nhan === 'KCN' ? '' : p.nhom).dg('Tỷ lệ', p.tyle).dg('Quy mô', p.quymo != null ? so(p.quymo) + ' ha' : '').dg('Ghi chú', p.ghiChu); }); m.nt(canCuDong('pk')); }
      ms.push(m);
    }

    const g = Muc('Đồ án đang bật trên bản đồ'), lo = window.GPK && GPK.taiDiem ? GPK.taiDiem(ll.lng, ll.lat) : [], bat = window.GPK && GPK.dangBat ? GPK.dangBat() : [];
    if (!bat.length) g.nt('Chưa bật đồ án nào. Bật ở mục QHCT, QHTMB trong bảng lớp rồi bấm lại điểm.');
    else if (!lo.length) g.nt('Điểm này nằm ngoài các đồ án đang bật: ' + bat.join(', ') + '.');
    [...new Set(lo.map((o) => o.bo))].forEach((b) => {
      const ds = lo.filter((o) => o.bo === b), l = ds.filter((o) => o.lo), n = (x) => (typeof x === 'number' ? x.toLocaleString('vi-VN') : x);
      g.dg('Đồ án', b);
      l.forEach((o) => { const p = o.p; g.dg('Lô', [p.tenLoDat || p.kyHieu, p.tenHienThi || p.chucNang || p.phanLoai].filter(Boolean).join(' · '), GPK.mau ? GPK.mau(p) : '').dg('Diện tích', p.dienTichQH != null || p.dienTich != null ? n(p.dienTichQH != null ? p.dienTichQH : p.dienTich) + ' m²' : '').dg('Tầng cao', p.tangCao).dg('Mật độ XD', p.matDoXD != null || p.matDoXayDung != null ? n(p.matDoXD != null ? p.matDoXD : p.matDoXayDung) + '%' : '').dg('Hệ số SDĐ', n(p.heSoSDD)); });
      if (!l.length) g.dg('Nằm trong', [...new Set(ds.map((o) => o.lop))].join(', '));
      g.nt(ds[0].canCu);
    });
    ms.push(g);

    const mt = window.METRO && METRO.gan ? METRO.gan(ll) : null;
    if (mt && ((mt.ga && mt.ga.m < 5000) || (mt.tod && mt.tod.m < 5000))) {
      const m = Muc('Đường sắt đô thị');
      if (mt.ga && mt.ga.m < 5000) m.dg('Ga gần nhất', [mt.ga.ten || mt.ga.ma, mt.ga.tuyen].filter(Boolean).join(' · ') + ', cách ' + so(mt.ga.m) + ' m');
      if (mt.tod && mt.tod.m < 5000) m.dg(mt.tod.m <= mt.tod.bk ? 'Trong vùng TOD' : 'TOD gần nhất', [/^TOD-[\d.-]+$/.test(mt.tod.ten) ? '' : mt.tod.ten, mt.tod.cap].filter(Boolean).join(' · ') + ', cách tâm ' + so(mt.tod.m) + ' m (bán kính ' + so(mt.tod.bk) + ' m)');
      m.nt('Khoảng cách đường chim bay. ' + canCuDong('mt')); ms.push(m);
    }
    return { ms, v };
  }
  function vePhieu() {
    if (!S.P) { dat('<div class="tc-m"><p>Bấm vào một điểm trên bản đồ để xem phường, xã, tọa độ VN-2000, loại đất quy hoạch, phân khu, đồ án và ga gần nhất.</p><p class="tc-n">Có sẵn tọa độ thì gõ hoặc dán vào ô tìm kiếm 🔍: X, Y VN-2000, GPS hoặc link Google Maps đều được.</p></div>'); return; }
    const r = dungPhieu(), ll = S.P.ll, a = ll.lat.toFixed(6), b = ll.lng.toFixed(6);
    S.P.txt = 'PHIẾU TRA CỨU TẠI ĐIỂM · ' + luc() + '\n' + r.ms.map((m) => '\n' + m.t.toUpperCase() + '\n' + m.x.join('\n')).join('\n') + '\n\nLink bản đồ: ' + linkDiem(ll) + '\nChỉ để tham khảo, không thay văn bản cung cấp thông tin quy hoạch của cơ quan nhà nước.';
    dat(r.ms.map((m) => '<div class="tc-m"><h4>' + E(m.t) + '</h4>' + m.h + '</div>').join('') +
      '<div class="tc-m"><div class="tc-nut"><button type="button" class="ch" data-tc="chepPhieu">Chép cả phiếu</button><button type="button" data-tc="chepLink">Chép link điểm này</button><a href="https://www.google.com/maps?q=' + a + ',' + b + '" target="_blank" rel="noopener">Google Maps ↗</a></div>' +
      (r.v.tinh === 'Hà Nội' ? '<p class="tc-n">Đối chiếu trên cổng của Hà Nội:</p><div class="tc-nut"><a href="https://qhkhsdd.hanoi.gov.vn/datdai#map=17/' + a + '/' + b + '" target="_blank" rel="noopener">Quy hoạch, kế hoạch SDĐ ↗</a><a href="https://quyhoach.hanoi.gov.vn/map/a68d4f23-137d-4aa6-ad16-7cec8b175e6d?c=' + a + '!' + b + '!16.00!0.0!0.0!r" target="_blank" rel="noopener">Quy hoạch đô thị ↗</a></div>' : '') +
      '<p class="tc-n">Chỉ để tham khảo, không thay văn bản cung cấp thông tin quy hoạch của cơ quan nhà nước.</p></div>');
  }
  /* link nằm sau dấu # nên tọa độ không gửi lên máy chủ web */
  const linkDiem = (ll) => location.origin + location.pathname + '#phaply/map/' + ll.lat.toFixed(6) + ',' + ll.lng.toFixed(6) + ',' + Math.max(14, Math.round(S.map.getZoom()));
  async function phieu(ll, ma) {
    ll = L.latLng(ll.lat, ll.lng); const lan = ++S.lan, con = () => lan === S.lan && S.che === 'phieu' && S.P;
    S.P = { ll, ma: ma ? String(ma) : '', dat: undefined, px: '' }; S.map.closePopup();
    if (S.mk) S.mk.setLatLng(ll); else S.mk = L.marker(ll, { keyboard: false, interactive: false, zIndexOffset: 900, icon: L.divIcon({ className: 'tc-ghim', html: '<i></i>', iconSize: [20, 20], iconAnchor: [10, 10] }) }).addTo(S.map);
    if (window.PXA && PXA.nap && !PXA.coDuLieu()) { S.P.px = 'đang tải ranh giới…'; PXA.nap().then(() => { if (con()) { S.P.px = ''; vePhieu(); } }, () => { if (con()) { S.P.px = 'chưa tải được ranh giới'; vePhieu(); } }); }
    S.than.scrollTop = 0; mo('phieu'); loRa(ll);
    let d; try { d = await datTai(ll.lat, ll.lng); } catch (e) { d = 'loi'; }
    if (con()) { S.P.dat = d; vePhieu(); }
  }
  LENH.ma = (e) => { S.ma = e.value; S.P.ma = ''; const s = S.box.querySelector('.tc-doc select'); if (s) s.value = S.ma; vePhieu(); };
  LENH.chepXY = () => chep('X=' + S.P.xy[0].toFixed(3) + '; Y=' + S.P.xy[1].toFixed(3), 'Đã chép X, Y.');
  LENH.chepCad = () => chep(S.P.xy[1].toFixed(3) + ',' + S.P.xy[0].toFixed(3), 'Đã chép dạng Đông,Bắc. Dán vào dòng lệnh CAD.');
  LENH.chepGps = () => chep(gps(S.P.ll), 'Đã chép tọa độ GPS.');
  LENH.chepPhieu = () => chep(S.P.txt, 'Đã chép cả phiếu.');
  LENH.chepLink = () => chep(linkDiem(S.P.ll), 'Đã chép link. Người nhận cần quyền xem app.');

  /* đi tới một tọa độ (từ ô tìm kiếm hoặc link) rồi mở phiếu */
  T.den = function (lat, lng, ma, z) {
    mo('phieu'); S.map.fitBounds([[lat, lng], [lat, lng]], mpPad({ padding: [30, 30], maxZoom: z || Math.max(17, S.map.getZoom()), animate: false })); phieu({ lat, lng }, ma);
  };
  /* dòng kết quả cho ô tìm kiếm: null = không phải tọa độ; [] = là X, Y nhưng không rơi vào đâu */
  T.timTD = function (q, veLai) {
    const t = docToaDo(q); if (!t) return /https?:\/\/(maps\.app\.)?goo\.gl\//i.test(q) ? Object.assign([], { loi: 'Link rút gọn không ghi sẵn tọa độ. Mở link đó trong trình duyệt, chép địa chỉ đầy đủ trên thanh địa chỉ rồi dán vào đây.' }) : null;
    if (t.loai === 'gps') return [{ lat: t.lat, lng: t.lng, ma: '', ten: 'GPS ' + gps(t), phu: noi(khuVuc(t.lat, t.lng)) }];
    const ds = timKTT(t.X, t.Y, tamNhin());
    if (veLai && ds.some((d) => d.hang === 1) && window.PXA && PXA.nap && !PXA.coDuLieu()) PXA.nap().then(veLai, () => {});
    return ds.slice(0, 7).map((d) => ({ lat: d.lat, lng: d.lng, ma: String(d.k), ten: noi(d.v), phu: 'X ' + t.X + ' · Y ' + t.Y + ' · KTT ' + doPhut(d.k) + (d.hang === 1 ? (d.v.tinhB ? ' (hai xã đang trùng ranh trong app)' : ' (đang xác định tỉnh cũ)') : d.hang === 2 ? ' (khác kinh tuyến của tỉnh cũ)' : '') }));
  };

  /* ================= 3. TỆP XEM TẠM: KML, KMZ, GeoJSON, DXF =================
     Mọi định dạng quy về một danh sách hình:  { k: 'A' vùng | 'L' đường | 'P' điểm | 'T' chữ, c, lop, mau, ten, tt }
     c: A = [vòng ngoài, lỗ…] · L = [[x, y], …] · P, T = [x, y].  Tệp phẳng (DXF, GeoJSON VN-2000) giữ x, y gốc, đổi sang kinh vĩ độ lúc vẽ. */
  const con = (n, t) => [...n.children].filter((x) => x.localName === t), dau = (n, t) => { const x = n.getElementsByTagNameNS('*', t)[0]; return x ? x.textContent.trim() : ''; };
  /* ranh hay được vẽ bằng "đường dẫn" khép kín (Google Earth): điểm đầu trùng điểm cuối thì coi là vùng để tính được diện tích */
  const duongVung = (c) => (c.length > 3 && c[0][0] === c[c.length - 1][0] && c[0][1] === c[c.length - 1][1] ? { k: 'A', c: [c] } : { k: 'L', c });
  /* bỏ hình rỗng hoặc tọa độ không phải số (QGIS hay xuất hình rỗng): một hình hỏng không được làm hỏng cả tệp */
  const diemOk = (p) => (Array.isArray(p) && p.length > 1 && isFinite(p[0]) && isFinite(p[1]) ? [+p[0], +p[1]] : null), vongOk = (r) => (Array.isArray(r) ? r.map(diemOk).filter(Boolean) : []);
  function sachHinh(ds, ghi) {
    const kq = []; ds.forEach((h) => { const c = h.k === 'A' ? (Array.isArray(h.c) ? h.c : []).map(vongOk) : h.k === 'L' ? vongOk(h.c) : diemOk(h.c); if (h.k === 'A' ? c[0] && c[0].length > 2 : h.k === 'L' ? c.length > 1 : c) kq.push(Object.assign({}, h, { c: h.k === 'A' ? c.filter((r) => r.length > 2) : c })); });
    if (kq.length < ds.length) ghi.push('Bỏ qua ' + so(ds.length - kq.length) + ' hình rỗng hoặc hỏng tọa độ.'); return kq;
  }
  function docKml(txt) {
    const d = new DOMParser().parseFromString(txt, 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw new Error('Tệp KML bị hỏng, không đọc được.');
    const hinh = [], ghi = [], kieu = {}, mauKml = (h) => { h = String(h || '').trim(); return /^[0-9a-f]{8}$/i.test(h) ? '#' + h.slice(6, 8) + h.slice(4, 6) + h.slice(2, 4) : ''; };
    const mauCua = (s) => { for (const t of ['LineStyle', 'PolyStyle', 'IconStyle']) { const x = s.getElementsByTagNameNS('*', t)[0], m = x && mauKml(dau(x, 'color')); if (m) return m; } return ''; };
    [...d.getElementsByTagNameNS('*', 'Style')].forEach((s) => { const id = s.getAttribute('id'); if (id) kieu['#' + id] = mauCua(s); });
    [...d.getElementsByTagNameNS('*', 'StyleMap')].forEach((s) => { const id = s.getAttribute('id'), u = dau(s, 'styleUrl'); if (id && kieu[u]) kieu['#' + id] = kieu[u]; });
    const td = (n) => dau(n, 'coordinates').split(/\s+/).map((c) => c.split(',').slice(0, 2).map(Number)).filter((c) => c.length === 2 && isFinite(c[0]) && isFinite(c[1]));
    [...d.getElementsByTagNameNS('*', 'Placemark')].forEach((p) => {
      const st = con(p, 'Style')[0], cha = p.parentNode && con(p.parentNode, 'name')[0], tt = {}, mt = dau(p, 'description').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
      [...p.getElementsByTagNameNS('*', 'Data')].forEach((x) => { tt[x.getAttribute('name')] = dau(x, 'value'); }); [...p.getElementsByTagNameNS('*', 'SimpleData')].forEach((x) => { tt[x.getAttribute('name')] = x.textContent.trim(); });
      if (mt) tt['Mô tả'] = mt.slice(0, 300);
      const g = { ten: (con(p, 'name')[0] || {}).textContent || '', lop: cha ? cha.textContent.trim() : '', mau: (st && mauCua(st)) || kieu[dau(p, 'styleUrl')] || '', tt };
      [...p.getElementsByTagNameNS('*', 'Polygon')].forEach((x) => { const o = x.getElementsByTagNameNS('*', 'outerBoundaryIs')[0], v = [o ? td(o) : []].concat([...x.getElementsByTagNameNS('*', 'innerBoundaryIs')].map(td)).filter((r) => r.length > 2); if (v.length) hinh.push(Object.assign({ k: 'A', c: v }, g)); });
      [...p.getElementsByTagNameNS('*', 'LineString')].forEach((x) => { const c = td(x); if (c.length > 1) hinh.push(Object.assign(duongVung(c), g)); });
      [...p.getElementsByTagNameNS('*', 'Point')].forEach((x) => { const c = td(x); if (c.length) hinh.push(Object.assign({ k: 'P', c: c[0] }, g)); });
    });
    const bo = ['NetworkLink', 'GroundOverlay', 'Model', 'Track'].map((t) => [t, d.getElementsByTagNameNS('*', t).length]).filter((x) => x[1]);
    if (bo.length) ghi.push('Chưa hiện được: ' + bo.map((x) => ({ NetworkLink: 'liên kết tới tệp khác', GroundOverlay: 'ảnh phủ', Model: 'mô hình 3D', Track: 'vệt di chuyển' }[x[0]]) + ' (' + x[1] + ')').join(', ') + '.');
    return { hinh, ghi };
  }
  /* KMZ = tệp nén ZIP: đọc mục lục ở cuối tệp, lấy tệp .kml, bung bằng hàm có sẵn của trình duyệt */
  async function moKmz(buf) {
    const v = new DataView(buf), u = new Uint8Array(buf), loi = new Error('Tệp KMZ bị hỏng, không đọc được.'); let e = u.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw loi;
    let o = v.getUint32(e + 16, true); const ds = [];
    for (let i = 0, n = v.getUint16(e + 10, true); i < n && v.getUint32(o, true) === 0x02014b50; i++) { const a = v.getUint16(o + 28, true), b = v.getUint16(o + 30, true), c = v.getUint16(o + 32, true); ds.push({ ten: new TextDecoder().decode(u.subarray(o + 46, o + 46 + a)), nen: v.getUint16(o + 10, true), dai: v.getUint32(o + 20, true), o: v.getUint32(o + 42, true) }); o += 46 + a + b + c; }
    const kml = ds.filter((x) => /\.kml$/i.test(x.ten)), f = kml.find((x) => /(^|\/)doc\.kml$/i.test(x.ten)) || kml[0]; if (!f) throw new Error('Trong tệp KMZ không có bản đồ KML.');
    const p = f.o + 30 + v.getUint16(f.o + 26, true) + v.getUint16(f.o + 28, true), d = u.subarray(p, p + f.dai);
    if (f.nen === 0) return new TextDecoder().decode(d); if (f.nen !== 8) throw loi;
    if (typeof DecompressionStream === 'undefined') throw new Error('Trình duyệt này cũ, chưa bung được KMZ. Hãy lưu lại thành KML.');
    return new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }
  function docGeoJson(txt) {
    let j; try { j = JSON.parse(txt.replace(/^\uFEFF/, '')); } catch (e) { j = null; } if (!j || typeof j !== 'object') throw new Error('Tệp GeoJSON bị hỏng, không đọc được.');
    let hinh = []; const ghi = [], crs = j.crs && j.crs.properties ? String(j.crs.properties.name || '') : '', m = /EPSG:+(?:[\d.]*:)?(\d+)/i.exec(crs), ep = m ? +m[1] : 0;
    const them = (g, p) => {
      if (!g) return; if (g.type === 'GeometryCollection') { (g.geometries || []).forEach((x) => them(x, p)); return; }
      const c = Array.isArray(g.coordinates) ? g.coordinates : [], q = { ten: String(p.name || p.ten || p.Name || p.tenLoDat || p.kyHieu || ''), lop: '', mau: /^#[0-9a-f]{6}$/i.test(p.mauHienThi || p.stroke || p.color || '') ? p.mauHienThi || p.stroke || p.color : '', tt: p }, d = (k, c) => { if (Array.isArray(c)) hinh.push(Object.assign(k === 'L' && c.length && c.every(Array.isArray) ? duongVung(c) : { k, c }, q)); };
      if (g.type === 'Polygon') d('A', c); else if (g.type === 'MultiPolygon') c.forEach((x) => d('A', x)); else if (g.type === 'LineString') d('L', c); else if (g.type === 'MultiLineString') c.forEach((x) => d('L', x)); else if (g.type === 'Point') d('P', c); else if (g.type === 'MultiPoint') c.forEach((x) => d('P', x));
    };
    (j.type === 'FeatureCollection' ? j.features || [] : j.type === 'Feature' ? [j] : [{ geometry: j }]).forEach((f) => them(f && f.geometry, (f && f.properties) || {}));
    hinh = sachHinh(hinh, ghi); if (!hinh.length) return { hinh, ghi };
    const a = hinh[0].k === 'A' ? hinh[0].c[0][0] : hinh[0].k === 'L' ? hinh[0].c[0] : hinh[0].c, phang = Math.abs(a[0]) > 200 || Math.abs(a[1]) > 200;
    if (ep && ep !== 4326 && ep !== 4979 && !KTT_EPSG[ep]) throw new Error('Tệp ghi hệ tọa độ EPSG:' + ep + ', app chưa nhận ra. Hãy xuất lại bằng WGS84 hoặc VN-2000.');
    if (ep && KTT_EPSG[ep]) return { hinh, ghi, phang: true, ma: String(KTT_EPSG[ep]), dv: 1, dao: false, sauDo: 'EPSG:' + ep };
    return { hinh, ghi, phang };
  }

  /* --- DXF: hai hàm dưới chạy trong luồng riêng (Web Worker) nên KHÔNG dùng biến bên ngoài --- */
  function giaiMaDxf(buf) {
    var u = new Uint8Array(buf), dau = '', i; for (i = 0; i < Math.min(u.length, 60000); i++) dau += String.fromCharCode(u[i]);
    if (/^AutoCAD Binary DXF/.test(dau)) throw new Error('DXF dạng nhị phân, app chưa đọc được. Trong AutoCAD hãy lưu lại thành DXF thường (ASCII).');
    if (/^AC10\d\d/.test(dau)) throw new Error('Đây là tệp DWG. Trong AutoCAD hãy lưu thành DXF rồi mở lại.');
    var v = /\$ACADVER\s+1\s+(AC\d+)/.exec(dau), c = /\$DWGCODEPAGE\s+3\s+(\S+)/.exec(dau), moi = v && v[1] >= 'AC1021';
    if (moi) return new TextDecoder('utf-8').decode(u);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch (e) { return new TextDecoder(c && /1252/.test(c[1]) ? 'windows-1252' : 'windows-1258').decode(u); }
  }
  function docDxf(s) {
    var ln = s.split(/\r\n|\n|\r/), n = ln.length - 1, i = 0, G = Math.PI / 180, lop = {}, hinh = [], bo = {}, dv = 0, tatLop = 0, giay = 0, cat = 0, muc = '', MAX = 80000, pl = null;
    if (!/^\s*(0|999)\s*$/.test(ln[0])) throw new Error('Tệp này không phải DXF dạng chữ (ASCII).');
    function hex(r, g, b) { return '#' + [r, g, b].map(function (x) { return ('0' + Math.round(x).toString(16)).slice(-2); }).join(''); }
    function aci(k) {   // bảng 255 màu AutoCAD; 7 (trắng/đen) trả rỗng để dùng màu của tệp
      if (k < 1 || k > 255 || k === 7) return ''; if (k < 10) return ['', '#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '', '#808080', '#c0c0c0'][k];
      if (k >= 250) { var x = [51, 91, 132, 173, 214, 255][k - 250]; return k === 255 ? '' : hex(x, x, x); }
      var h = Math.floor((k - 10) / 10) * 15 / 60, v = [255, 165, 127, 76, 38][Math.floor((k % 10) / 2)], sa = k % 2 ? 0.5 : 1, q = v * (1 - sa), f = h - Math.floor(h), p = v * (1 - sa * f), t = v * (1 - sa * (1 - f));
      return [hex(v, t, q), hex(p, v, q), hex(q, v, t), hex(q, p, v), hex(t, q, v), hex(v, q, p)][Math.floor(h) % 6];
    }
    function so(v) { return parseFloat(v); }
    function chu(t) {
      return t.replace(/\\U\+([0-9a-f]{4})/gi, function (m, h) { return String.fromCharCode(parseInt(h, 16)); }).replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[uUoO]/g, '');
    }
    function chuM(t) { return chu(t).replace(/\\P/g, '\n').replace(/\\~/g, ' ').replace(/\\S([^;^\/#]*)[\^\/#]([^;]*);/g, '$1/$2').replace(/\\[ACFHQTWacfhqtwp][^;\\{}]*;/g, '').replace(/\\[LlOoKk]/g, '').replace(/[{}]/g, '').replace(/\\\\/g, '\\'); }
    function thucThe() { var e = { t: ln[i + 1].trim(), g: [] }; i += 2; while (i < n) { var c = parseInt(ln[i], 10); if (c === 0) break; e.g.push([c, ln[i + 1]]); i += 2; } return e; }
    function lay(e, c, md) { for (var j = 0; j < e.g.length; j++) if (e.g[j][0] === c) return e.g[j][1]; return md; }
    function mau(e) { var tc = lay(e, 420), k = +lay(e, 62, 256), l = lop[lay(e, 8, '0').trim()]; if (tc != null) { tc = +tc; return hex(tc >> 16 & 255, tc >> 8 & 255, tc & 255); } return k === 256 || k === 0 ? (l ? l.mau : '') : aci(Math.abs(k)); }
    function them(k, c, e, tx) { if (hinh.length >= MAX) { cat++; return; } var o = { k: k, c: c, lop: lay(e, 8, '0').trim(), mau: mau(e) }; if (tx) o.ten = tx; hinh.push(o); }
    /* chỗ đặt chữ. Chữ căn giữa, căn phải có thêm điểm căn (11, 21): dùng khi điểm chèn để trống, hoặc cách điểm căn xa hơn hẳn bề dài chữ (điểm chèn cũ) */
    function choChu(e, tx) {
      var x = so(lay(e, 10, 0)), y = so(lay(e, 20, 0)), a = so(lay(e, 11, NaN)), b = so(lay(e, 21, NaN)), ng = +lay(e, 72, 0), h = Math.abs(so(lay(e, 40, 0)));
      if (!(ng || +lay(e, 73, 0)) || !isFinite(a) || !isFinite(b)) return [x, y];
      return (!x && !y) || (ng !== 3 && ng !== 5 && h > 0 && Math.hypot(a - x, b - y) > 3 * h * (tx.length + 1)) ? [a, b] : [x, y];
    }
    function guong(e, ds) { return +lay(e, 230, 1) < 0 ? ds.map(function (p) { return [-p[0], p[1]]; }) : ds; }
    /* số đoạn chia một cung: mũi cung không quá 5 mm (bản vẽ mm thì 5 đơn vị), mỗi đoạn từ 0,5° tới 4° */
    function soDoan(R, goc, x, y) { var s = Math.max(Math.abs(x), Math.abs(y)) > 2e7 ? 5 : 0.005; return Math.max(2, Math.ceil(Math.abs(goc) / Math.min(4 * G, Math.max(G / 2, R > s ? 2 * Math.acos(1 - s / R) : 1)))); }
    /* đỉnh [x, y, độ cong] → đường gấp khúc */
    function cong(v, kin) {
      var r = [], m = v.length; for (var a = 0; a < m; a++) {
        var p = v[a], q = v[(a + 1) % m], b = p[2] || 0; r.push([p[0], p[1]]); if (!b || (!kin && a === m - 1)) continue;
        var dx = q[0] - p[0], dy = q[1] - p[1], w = (1 - b * b) / (4 * b), cx = (p[0] + q[0]) / 2 - dy * w, cy = (p[1] + q[1]) / 2 + dx * w, R = Math.hypot(p[0] - cx, p[1] - cy), g0 = Math.atan2(p[1] - cy, p[0] - cx), th = 4 * Math.atan(b), k = soDoan(R, th, cx, cy);
        for (var z = 1; z < k; z++) r.push([cx + R * Math.cos(g0 + th * z / k), cy + R * Math.sin(g0 + th * z / k)]);
      } return r;
    }
    function da(v, kin, e) {
      v = v.filter(function (p) { return isFinite(p[0]) && isFinite(p[1]); }); if (v.length < 2) return;
      var a = v[0], z = v[v.length - 1], trung = v.length > 3 && Math.hypot(a[0] - z[0], a[1] - z[1]) < 1e-6 * Math.max(1, Math.abs(a[0])); if (trung) { v.pop(); kin = true; }
      var r = guong(e, cong(v, kin)); if (kin && r.length > 2) them('A', [r], e); else them('L', r, e);
    }
    while (i < n) {
      var c = parseInt(ln[i], 10), v = ln[i + 1].trim();
      if (c === 0 && v === 'SECTION') { muc = (ln[i + 3] || '').trim(); i += 4; continue; }
      if (c === 0 && v === 'ENDSEC') { muc = ''; i += 2; continue; }
      if (c === 0 && v === 'EOF') break;
      if (muc === 'HEADER') { if (c === 9 && v === '$INSUNITS') dv = +(ln[i + 3] || 0); i += 2; continue; }
      if (muc === 'TABLES' && c === 0 && v === 'LAYER') { var L = thucThe(), k = +lay(L, 62, 7), tc = lay(L, 420); lop[lay(L, 2, '').trim()] = { mau: tc != null ? hex(+tc >> 16 & 255, +tc >> 8 & 255, +tc & 255) : aci(Math.abs(k)), tat: k < 0 || (+lay(L, 70, 0) & 1) === 1 }; continue; }
      if (muc !== 'ENTITIES' || c !== 0) { i += 2; continue; }
      var e = thucThe(), t = e.t, lp = lop[lay(e, 8, '0').trim()];
      if (t === 'VERTEX') { if (pl && !(+lay(e, 70, 0) & 16)) pl.v.push([so(lay(e, 10)), so(lay(e, 20)), so(lay(e, 42, 0))]); continue; }
      if (t === 'SEQEND') { if (pl) { if (pl.co & 80) bo['lưới 3D'] = (bo['lưới 3D'] || 0) + 1; else if (!pl.an) da(pl.v, !!(pl.co & 1), pl.e); pl = null; } continue; }
      if (+lay(e, 67, 0) === 1) { giay++; if (t === 'POLYLINE') pl = { v: [], co: 0, e: e, an: 1 }; continue; }
      if (lp && lp.tat) { tatLop++; if (t === 'POLYLINE') pl = { v: [], co: 0, e: e, an: 1 }; continue; }
      if (t === 'LWPOLYLINE') { var d = []; e.g.forEach(function (q) { if (q[0] === 10) d.push([so(q[1]), NaN, 0]); else if (q[0] === 20 && d.length) d[d.length - 1][1] = so(q[1]); else if (q[0] === 42 && d.length) d[d.length - 1][2] = so(q[1]); }); da(d, (+lay(e, 70, 0) & 1) === 1, e); }
      else if (t === 'POLYLINE') pl = { v: [], co: +lay(e, 70, 0), e: e };
      else if (t === 'LINE') them('L', [[so(lay(e, 10)), so(lay(e, 20))], [so(lay(e, 11)), so(lay(e, 21))]], e);
      else if (t === 'CIRCLE' || t === 'ARC') {
        var x = so(lay(e, 10)), y = so(lay(e, 20)), r = so(lay(e, 40)), a0 = t === 'ARC' ? so(lay(e, 50, 0)) : 0, a1 = t === 'ARC' ? so(lay(e, 51, 360)) : 360; if (a1 <= a0) a1 += 360;
        var m = soDoan(r, (a1 - a0) * G, x, y), ds = []; for (var j = 0; j <= m; j++) { var g = (a0 + (a1 - a0) * j / m) * G; ds.push([x + r * Math.cos(g), y + r * Math.sin(g)]); }
        if (t === 'CIRCLE') { ds.pop(); them('A', [guong(e, ds)], e); } else them('L', guong(e, ds), e);
      }
      else if (t === 'POINT') them('P', [so(lay(e, 10)), so(lay(e, 20))], e);
      else if (t === 'TEXT') { var tx = chu(lay(e, 1, '')).trim(); if (tx) { them('T', guong(e, [choChu(e, tx)])[0], e, tx); } }
      else if (t === 'MTEXT') { var mt = ''; e.g.forEach(function (q) { if (q[0] === 3 || q[0] === 1) mt += q[1]; }); mt = chuM(mt).trim(); if (mt) them('T', [so(lay(e, 10)), so(lay(e, 20))], e, mt); }
      else bo[t] = (bo[t] || 0) + 1;
    }
    return { hinh: hinh.filter(function (h) { var p = h.k === 'A' ? h.c[0][0] : h.k === 'L' ? h.c[0] : h.c; return p && isFinite(p[0]) && isFinite(p[1]); }), bo: bo, dv: dv, tatLop: tatLop, giay: giay, cat: cat };
  }
  function chayDxf(buf) {
    return new Promise((ok, hong) => {
      const u = URL.createObjectURL(new Blob(['onmessage=function(e){try{postMessage({ok:(' + docDxf + ')((' + giaiMaDxf + ')(e.data))})}catch(x){postMessage({loi:x&&x.constructor===Error?x.message:""})}}'], { type: 'text/javascript' })), w = new Worker(u);
      const xong = () => { w.terminate(); URL.revokeObjectURL(u); clearTimeout(h); }, h = setTimeout(() => { xong(); hong(new Error('Tệp DXF quá nặng, đọc hơn 60 giây chưa xong.')); }, 60000);
      w.onmessage = (e) => { xong(); if ('loi' in e.data) hong(new Error(e.data.loi || 'Tệp DXF có cấu trúc lạ, app không đọc được.')); else ok(e.data.ok); }; w.onerror = (e) => { xong(); hong(new Error('Không đọc được tệp DXF. ' + (e.message || ''))); }; w.postMessage(buf, [buf]);
    });
  }
  const TEN_BO = { INSERT: 'khối (block)', HATCH: 'nền tô (hatch)', DIMENSION: 'kích thước', SPLINE: 'đường cong spline', ELLIPSE: 'elip', LEADER: 'đường dẫn chú thích', MULTILEADER: 'đường dẫn chú thích', SOLID: 'mảng tô', '3DFACE': 'mặt 3D', ATTDEF: 'thuộc tính khối', ATTRIB: 'thuộc tính khối', VIEWPORT: 'khung nhìn', IMAGE: 'ảnh', OLE2FRAME: 'bảng dán từ Excel', ACAD_TABLE: 'bảng', RAY: 'tia', XLINE: 'đường dựng', WIPEOUT: 'mảng che', REGION: 'vùng region', MLINE: 'đường nhiều nét' };

  const diemDau = (h) => (h.k === 'A' ? h.c[0][0] : h.k === 'L' ? h.c[0] : h.c), giua = (a) => a.slice().sort((p, q) => p - q)[a.length >> 1];
  /* tệp phẳng không ghi hệ: đoán đơn vị và thứ tự trục theo độ lớn của số, rồi tìm kinh tuyến trục khớp với tỉnh */
  function doanHe(t) {
    const x = giua(t.hinh.map((h) => diemDau(h)[0])), y = giua(t.hinh.map((h) => diemDau(h)[1]));
    for (const dv of [1, 0.001, 0.01, 0.1]) for (const dao of [false, true]) { const X = (dao ? x : y) * dv, Y = (dao ? y : x) * dv; if (laX(X) && laY(Y)) return { dv, dao, X, Y }; }
    return null;
  }
  const goiYHe = (t) => (t.he ? timKTT(t.he.X, t.he.Y, t.tam || (t.tam = tamNhin())) : []);   // giữ chỗ đang xem lúc mở tệp: kéo bản đồ đi nơi khác thì gợi ý không nhảy theo
  const MAU_TEP = ['#ff2d95', '#00a3bf', '#ff8b00', '#7c4dff', '#2f9e5f', '#e5484d'];
  async function docTep(f) {
    const duoi = (/\.([a-z0-9]+)$/i.exec(f.name) || [])[1], d = String(duoi || '').toLowerCase(), t = { ten: f.name, bat: true, ghi: [], hinh: [] }, MB = f.size / 1048576;
    if (d === 'dwg') throw new Error('Chưa đọc được DWG. Trong AutoCAD hãy lưu thành DXF (lệnh SAVEAS hoặc DXFOUT) rồi mở lại.');
    if (d === 'gpkg') throw new Error('Tệp GPKG nạp ở bảng lớp quy hoạch (nút + của từng dự án), không mở ở đây.');
    if (!/^(kml|kmz|geojson|json|dxf)$/.test(d)) throw new Error('Chỉ mở được KML, KMZ, GeoJSON và DXF.');
    if (MB > (d === 'dxf' ? 15 : 30)) throw new Error('Tệp nặng ' + so(MB, 1) + ' MB, quá mức ' + (d === 'dxf' ? 15 : 30) + ' MB. Hãy xóa bớt lớp không cần rồi lưu lại.');
    if (d === 'dxf') {
      const r = await chayDxf(await f.arrayBuffer()), bo = Object.entries(r.bo).sort((a, b) => b[1] - a[1]); Object.assign(t, { hinh: sachHinh(r.hinh, t.ghi), phang: true, dxf: true });
      if (bo.length) t.ghi.push('Chưa đọc: ' + bo.slice(0, 6).map((x) => (TEN_BO[x[0]] || x[0]) + ' (' + so(x[1]) + ')').join(', ') + (bo.length > 6 ? ' và ' + (bo.length - 6) + ' loại khác' : '') + '. Cần hình trong khối thì phá khối (EXPLODE) trước khi lưu.');
      if (r.tatLop) t.ghi.push('Bỏ qua ' + so(r.tatLop) + ' nét nằm trên lớp đang tắt hoặc đóng băng.'); if (r.cat) t.ghi.push('Tệp quá nhiều nét: chỉ hiện 80.000 nét đầu, còn ' + so(r.cat) + ' nét chưa hiện.');
    } else Object.assign(t, d === 'kmz' ? docKml(await moKmz(await f.arrayBuffer())) : d === 'kml' ? docKml(await f.text()) : docGeoJson(await f.text()));
    if (!t.hinh.length) throw new Error('Tệp không có hình nào đọc được.' + (t.ghi[0] ? ' ' + t.ghi[0] : ''));
    if (t.phang && !t.ma) {
      t.he = doanHe(t); if (!t.he) throw new Error('Tọa độ trong tệp không phải VN-2000 (bản vẽ có thể đã dời về gốc hoặc xoay), nên không đặt được lên bản đồ.');
      let g = goiYHe(t); if (g.some((x) => x.hang === 1) && window.PXA && PXA.nap && !PXA.coDuLieu()) { try { await PXA.nap(); g = goiYHe(t); } catch (e) { /* không tải được ranh xã: để người dùng chọn kinh tuyến */ } }
      t.dv = t.he.dv; t.dao = t.he.dao; t.goiY = g; t.ma = g.length && g[0].hang === 0 ? String(g[0].k) : '';
    }
    return t;
  }
  T.nhanTep = async function (files) {
    mo('tep'); const cho = [...files]; S.dang = (S.dang || 0) + cho.length;
    for (const f of cho) {
      veDsTep();
      try { const t = await docTep(f); t.mau = MAU_TEP[S.dem++ % MAU_TEP.length]; S.tep.push(t); veTep(t, true); } catch (e) { S.tep.push({ ten: f.name, loi: e && e.constructor === Error ? e.message : e && /^Not(Readable|Found)/.test(e.name) ? 'Không mở được tệp. Hãy lưu tệp về máy rồi chọn lại.' : 'App không đọc được tệp này: tệp bị hỏng hoặc có cấu trúc lạ.' }); }   // lỗi của trình duyệt là câu tiếng Anh, không đưa ra màn hình
      S.dang--;
    }
    veDsTep();
  };
  /* tọa độ gốc của hình → [lng, lat] */
  function doiHinh(t) {
    const doi = !t.phang ? (p) => p : (p) => { const X = (t.dao ? p[0] : p[1]) * (t.dv || 1), Y = (t.dao ? p[1] : p[0]) * (t.dv || 1), q = sangLL(X, Y, t.ma); return [q[1], q[0]]; };
    return t.hinh.map((h) => Object.assign({}, h, { c: h.k === 'A' ? h.c.map((r) => r.map(doi)) : h.k === 'L' ? h.c.map(doi) : doi(h.c) }));
  }
  function veTep(t, phong) {
    if (t.nhom) { S.map.removeLayer(t.nhom); t.nhom = null; } if (t.chu) { S.map.removeLayer(t.chu); t.chu = null; } if (t.loi || (t.phang && !t.ma)) return;
    const ds = doiHinh(t).filter((h) => { const p = diemDau(h); return p[0] > 95 && p[0] < 125 && p[1] > 0 && p[1] < 30; }), x = giua(ds.map((h) => diemDau(h)[0])), y = giua(ds.map((h) => diemDau(h)[1])), g = L.layerGroup(), b = L.latLngBounds([]), tam = { ten: t.ten, mau: t.mau }; let lac = t.hinh.length - ds.length;
    t.xa = !ds.length; if (t.xa) { t.veLL = []; t.cacChu = []; t.lac = 0; veChu(); return; }
    const nhieu = ds.length > 1500, vung = ds.filter((h) => h.k === 'A').length; t.veLL = ds;
    /* nét lạc: cách chỗ giữa hơn 1,4° (~150 km). Quá 1/3 số hình ở xa thì không phải nét lạc mà là tệp có nhiều nơi (vd dự án ở Hà Nội và Đà Nẵng) */
    const cachXa = (h) => { const p = diemDau(h); return Math.hypot(p[0] - x, p[1] - y) > 1.4; }, nhieuNoi = ds.filter(cachXa).length * 3 > ds.length, lacXa = (h) => !nhieuNoi && cachXa(h);
    ds.forEach((h) => {
      const xa = lacXa(h); if (xa) lac++; const m = h.mau || t.mau, tron = (r) => r.map((q) => [q[1], q[0]]); let l;
      if (h.k === 'T') return;
      if (h.k === 'A') { const tuong = !nhieu || vung <= 1500; l = L.polygon(h.c.map(tron), { pane: 'tcPane', renderer: tuong ? S.svg : S.cv, interactive: tuong, bubblingMouseEvents: false, color: m, weight: 2, fillColor: m, fillOpacity: nhieu ? 0.05 : 0.12 }); }
      else if (h.k === 'L') l = L.polyline(tron(h.c), { pane: 'tcPane', renderer: nhieu ? S.cv : S.svg, interactive: !nhieu, bubblingMouseEvents: false, color: m, weight: nhieu ? 1.3 : 2.2 });
      else l = L.circleMarker([h.c[1], h.c[0]], { pane: 'tcPane', renderer: nhieu ? S.cv : S.svg, interactive: !nhieu, bubblingMouseEvents: false, radius: 5, color: '#fff', weight: 1.5, fillColor: m, fillOpacity: 1 });
      l._bvTam = tam; if (l.options.interactive) { l._tcHinh = h; l._tcMa = t.phang ? maMui3(t.ma) : ''; l.bindPopup(() => popTep(t, h), { className: 'mp-sdd-pop', maxWidth: 300 }); if (h.k === 'P' && h.ten && ds.length < 400) l.bindTooltip(E(h.ten), { className: 'mp-tip', direction: 'right', offset: [6, 0] }); }
      g.addLayer(l); if (!xa) { if (h.k === 'A') h.c[0].forEach((q) => b.extend([q[1], q[0]])); else if (h.k === 'L') h.c.forEach((q) => b.extend([q[1], q[0]])); else b.extend([h.c[1], h.c[0]]); }
    });
    t.nhom = g; t.b = b; t.lac = lac; t.cacChu = ds.filter((h) => h.k === 'T' && !lacXa(h)); if (!b.isValid()) t.cacChu.forEach((h) => b.extend([h.c[1], h.c[0]]));
    if (t.bat) g.addTo(S.map); if (phong && b.isValid()) toi(b, 18); veChu();
  }
  /* chữ trong DXF: chỉ hiện khi phóng gần, tối đa 300 chữ trong khung nhìn */
  function veChu() {
    const z = S.map.getZoom(), k = S.map.getBounds();
    S.tep.forEach((t) => {
      if (t.chu) { S.map.removeLayer(t.chu); t.chu = null; } if (!t.bat || !t.cacChu || !t.cacChu.length || z < 17) return;
      t.chu = L.layerGroup(t.cacChu.filter((h) => k.contains([h.c[1], h.c[0]])).slice(0, 300).map((h) => L.marker([h.c[1], h.c[0]], { pane: 'tcPane', interactive: false, keyboard: false, icon: L.divIcon({ className: 'tc-chu', html: E(h.ten), iconSize: null, iconAnchor: [0, 12] }) }))).addTo(S.map);
    });
  }
  function popTep(t, h) {
    const d = [], tt = h.tt || {}, bo = new Set(['name', 'ten', 'Name', 'stroke', 'color', 'fill', 'styleUrl', 'mauHienThi']);
    Object.keys(tt).filter((k) => !bo.has(k) && tt[k] != null && tt[k] !== '' && typeof tt[k] !== 'object').slice(0, 10).forEach((k) => d.push('<div>' + E(k) + ': <b>' + E(typeof tt[k] === 'number' ? tt[k].toLocaleString('vi-VN') : tt[k]) + '</b></div>'));
    if (h.k === 'A') d.push('<div>Diện tích: <b>' + so(dtHinh(h.c, t.phang ? maMui3(t.ma) : '')) + ' m²</b></div>');
    return '<b><i style="background:' + E(h.mau || t.mau) + '"></i>' + E(h.ten || (h.k === 'A' ? 'Hình khép kín' : h.k === 'L' ? 'Đường' : 'Điểm')) + '</b>' + (h.lop ? '<div>Lớp: <b>' + E(h.lop) + '</b></div>' : '') + d.join('') + '<div class="k">Tệp xem tạm: ' + E(t.ten) + '</div>';
  }
  function veDsTep() {
    if (S.che !== 'tep') return;
    dat('<div class="tc-m"><div class="tc-nut"><button type="button" class="ch" data-tc="chonTep">Chọn tệp…</button></div><p class="tc-n">KML, KMZ, GeoJSON, DXF. Trên máy tính có thể kéo thả tệp vào bản đồ. Tệp chỉ mở trong trình duyệt này, không gửi đi đâu; tải lại trang là mất.</p></div>' +
      S.tep.map((t, i) => {
        const nut = (l, c, ti) => '<button type="button" data-tc="' + l + '" data-i="' + i + '"' + (ti ? ' title="' + ti + '"' : '') + '>' + c + '</button>';
        if (t.loi) return '<div class="tc-m tc-tep"><b>' + E(t.ten) + '</b><p class="tc-n do">' + E(t.loi) + '</p><div class="tc-nut">' + nut('boTep', 'Bỏ') + '</div></div>';
        const dem = ['A', 'L', 'P', 'T'].map((k, j) => { const n = t.hinh.filter((h) => h.k === k).length; return n ? so(n) + ' ' + ['vùng', 'đường', 'điểm', 'chữ'][j] : ''; }).filter(Boolean).join(', ');
        const nghi = t.phang && !t.sauDo && t.ma ? canhNghi(((t.goiY || []).find((g) => String(g.k) === String(t.ma)) || {}).v) : '';
        return '<div class="tc-m tc-tep"><label><input type="checkbox" data-tc="batTep" data-i="' + i + '"' + (t.bat ? ' checked' : '') + '><i class="m" style="background:' + t.mau + '"></i><b>' + E(t.ten) + '</b></label><p class="tc-n">' + dem + (t.sauDo ? ' · ' + E(t.sauDo) : '') + '</p>' +
          (t.phang && !t.sauDo ? (t.ma ? '' : '<p class="tc-n do">Chưa đoán được kinh tuyến trục, hãy chọn ở dưới để hiện lên bản đồ.</p>') +
            chonNoi('heKTT', t.goiY || [], t.ma, i) + '<div class="tc-f"><span>Kinh tuyến trục</span>' + chonKTT('heKTT', t.ma, t.ma ? null : 'Chọn…', t.goiY, true).replace('data-tc', 'data-i="' + i + '" data-tc') + '</div>' +
            '<p class="tc-n">Tệp không ghi hệ tọa độ, app đang đoán: đơn vị ' + ({ 1: 'mét', 0.1: 'đề-xi-mét', 0.01: 'xăng-ti-mét', 0.001: 'mi-li-mét' }[t.dv]) + ', ' + (t.dao ? 'trục ngang là X (Bắc)' : 'trục ngang là Y (Đông)') + '.</p>' : '') +
          (t.xa ? '<p class="tc-n do">Không hình nào rơi vào khu vực Việt Nam. ' + (t.phang ? 'Chọn lại kinh tuyến trục, hoặc kiểm tra bản vẽ có bị dời gốc không.' : 'Kiểm tra lại hệ tọa độ khi xuất tệp.') + '</p>' : '') +
          (nghi ? '<p class="tc-n">' + E(nghi) + '</p>' : '') +
          (t.lac ? '<p class="tc-n">' + so(t.lac) + ' hình nằm lạc xa, không tính khi phóng tới.</p>' : '') + t.ghi.map((g) => '<p class="tc-n">' + E(g) + '</p>').join('') +
          '<div class="tc-nut">' + (t.nhom ? nut('toiTep', 'Phóng tới') + nut('xuatKml', 'Xuất KML') + nut('xuatDxf', 'Xuất DXF', 'DXF R12, tọa độ VN-2000') : '') + nut('boTep', 'Bỏ') + '</div></div>';
      }).join('') + (S.dang ? '<div class="tc-m"><p class="tc-n">Đang đọc ' + S.dang + ' tệp…</p></div>' : '') +
      (S.tep.some((t) => t.nhom) ? '<p class="tc-n">Bấm vào một vùng trên bản đồ rồi chọn “Kiểm tra khu đất” để xem diện tích và loại đất.</p>' : ''));
  }
  LENH.chonTep = () => S.chon.click();
  LENH.batTep = (e) => { const t = S.tep[+e.dataset.i]; t.bat = e.checked; if (t.nhom) { if (t.bat) t.nhom.addTo(S.map); else S.map.removeLayer(t.nhom); } veChu(); };
  LENH.toiTep = (e) => { const t = S.tep[+e.dataset.i]; if (t.b && t.b.isValid()) toi(t.b, 18); };
  LENH.boTep = (e) => { const t = S.tep[+e.dataset.i]; [t.nhom, t.chu].forEach((l) => l && S.map.removeLayer(l)); S.tep.splice(+e.dataset.i, 1); S.map.closePopup(); veDsTep(); };
  LENH.heKTT = (e) => { const t = S.tep[+e.dataset.i]; t.ma = e.dataset.ma || e.value; veTep(t, true); veDsTep(); };
  LENH.xuatKml = (e) => { const t = S.tep[+e.dataset.i]; taiVe(tenTep(t.ten, '.kml'), taoKml(t.ten, t.veLL), 'application/vnd.google-earth.kml+xml'); };
  LENH.xuatDxf = async (e) => {
    const t = S.tep[+e.dataset.i], c = t.b.getCenter(); let v = khuVuc(c.lat, c.lng), ma = (t.phang && maMui3(t.ma)) || S.ma;
    if (!ma && canXa(v)) { bao('Đang tải ranh phường, xã để biết kinh tuyến trục…'); try { await PXA.nap(); v = khuVuc(c.lat, c.lng); } catch (x) { /* không tải được: báo ở dòng dưới */ } }
    ma = ma || (v.ktt != null ? String(v.ktt) : ''); if (!ma) { bao('Chưa rõ kinh tuyến trục ở đây. Chọn kinh tuyến trong Phiếu tra cứu trước.'); return; } taiVe(tenTep(t.ten, '_VN2000_' + ma.replace('.', '_') + '.dxf'), taoDxf(t.veLL, ma), 'application/dxf'); bao('Đã xuất DXF theo VN-2000, ' + tenMa(ma) + '.');
  };

  /* ================= 6. XUẤT KML, DXF ================= */
  function taoKml(ten, ds) {
    const td = (r) => r.map((p) => p[0].toFixed(8) + ',' + p[1].toFixed(8) + ',0').join(' '), kin = (r) => (r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r : r.concat([r[0]])), mk = (m) => 'ff' + m.slice(5, 7) + m.slice(3, 5) + m.slice(1, 3);
    return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>' + E(ten) + '</name>\n' + ds.map((h) => {
      const m = /^#[0-9a-f]{6}$/i.test(h.mau || '') ? mk(h.mau) : 'ff952dff', st = '<Style><LineStyle><color>' + m + '</color><width>2</width></LineStyle><PolyStyle><color>' + m.replace(/^ff/, '33') + '</color></PolyStyle></Style>';
      return '<Placemark><name>' + E(h.ten || h.lop || '') + '</name>' + st + (h.k === 'A' ? '<Polygon>' + h.c.map((r, i) => (i ? '<innerBoundaryIs>' : '<outerBoundaryIs>') + '<LinearRing><coordinates>' + td(kin(r)) + '</coordinates></LinearRing>' + (i ? '</innerBoundaryIs>' : '</outerBoundaryIs>')).join('') + '</Polygon>' : h.k === 'L' ? '<LineString><coordinates>' + td(h.c) + '</coordinates></LineString>' : '<Point><coordinates>' + td([h.c]) + '</coordinates></Point>') + '</Placemark>';
    }).join('\n') + '\n</Document></kml>\n';
  }
  /* DXF R12 (mọi phần mềm CAD mở được): x = Đông, y = Bắc, đơn vị mét */
  function taoDxf(ds, ma) {
    const xy = (p) => { const q = sangXY(p[1], p[0], ma); return [q[1].toFixed(4), q[0].toFixed(4)]; }, lop = (h) => boDau(h.lop || (h.k === 'T' ? 'CHU' : 'TEP_TAM')).toUpperCase().replace(/[^A-Z0-9_$-]+/g, '_').slice(0, 31) || '0', chu = (t) => [...String(t).replace(/\s+/g, ' ')].map((c) => (c.charCodeAt(0) > 126 ? '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') : c)).join('');
    const o = [], g = (...a) => { for (let i = 0; i < a.length; i += 2) o.push(a[i], a[i + 1]); }, ls = [...new Set(ds.map(lop))]; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const net = (r, l, kin) => { if (kin && r.length > 3 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) r = r.slice(0, -1); g(0, 'POLYLINE', 8, l, 66, 1, 10, 0, 20, 0, 30, 0, 70, kin ? 1 : 0); r.forEach((p) => { const q = xy(p); x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); g(0, 'VERTEX', 8, l, 10, q[0], 20, q[1], 30, 0); }); g(0, 'SEQEND', 8, l); };
    ds.forEach((h) => { const l = lop(h); if (h.k === 'A') h.c.forEach((r) => net(r, l, true)); else if (h.k === 'L') net(h.c, l, false); else { const q = xy(h.c); if (h.k === 'P') g(0, 'POINT', 8, l, 10, q[0], 20, q[1], 30, 0); if (h.ten) g(0, 'TEXT', 8, l, 10, q[0], 20, q[1], 30, 0, 40, h.cao || 2, 1, chu(h.ten)); } });
    const than = o.splice(0); if (x0 < x1) g(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$EXTMIN', 10, x0, 20, y0, 30, 0, 9, '$EXTMAX', 10, x1, 20, y1, 30, 0, 0, 'ENDSEC'); else g(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 0, 'ENDSEC');
    g(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LTYPE', 70, 1, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, '0.0', 0, 'ENDTAB', 0, 'TABLE', 2, 'LAYER', 70, ls.length); ls.forEach((l, i) => g(0, 'LAYER', 2, l, 70, 0, 62, [6, 4, 2, 3, 1, 5][i % 6], 6, 'CONTINUOUS')); g(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
    return o.concat(than, [0, 'ENDSEC', 0, 'EOF']).join('\r\n') + '\r\n';
  }

  /* ================= 4 và 5. KIỂM TRA KHU ĐẤT: ranh, diện tích, cạnh, % loại đất ================= */
  const KHUYEN = 'Chỉ để tham khảo, không thay văn bản cung cấp thông tin quy hoạch và hồ sơ đo đạc.';
  const MAU_RANH = '#c2006b', trenMat = (rs, ma) => rs.map((r) => r.map((p) => sangXY(p[1], p[0], ma)));
  const boTrung = (r) => (r.length > 3 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r);
  /* diện tích một vùng [lng, lat] trên mặt phẳng VN-2000; ngoài bảng tỉnh thì lấy kinh tuyến gần nhất (sai số tỷ lệ < 0,03%) */
  function dtHinh(rs, ma) {
    const q = rs[0][0]; if (!ma) { const v = khuVuc(q[1], q[0]); ma = String(v.ktt != null ? v.ktt : DS_KTT.slice().sort((a, b) => Math.abs(a - q[0]) - Math.abs(b - q[0]))[0]); }
    const d = trenMat(rs, ma).map(dienTich); return d.slice(1).reduce((a, b) => a - b, d[0]);
  }
  function tinhDat(phong) {
    const D = S.D, lan = D.lan = (D.lan || 0) + 1; Object.assign(D, { loi: '', kq: undefined, rs: null, XY: null, goiY: [], bo: [], noi: '', nghi: '', hai: false, dt: 0, cat: null }); let vt = null;
    const cho = () => window.PXA && PXA.nap && !PXA.coDuLieu() && PXA.nap().then(() => { if (S.D === D && D.lan === lan) tinhDat(phong); }, () => {});
    if (D.nguon === 'hinh') {
      D.rs = D.rsGoc.map(boTrung); D.goc = D.rs[0].map((p, i) => String(i + 1)); const v = vt = khuVuc(tb(D.rs[0].map((p) => p[1])), tb(D.rs[0].map((p) => p[0])));
      D.tuDong = D.maTep || (v.ktt != null ? String(v.ktt) : ''); D.dung = D.ma || D.tuDong; if (!D.maTep) D.nghi = canhNghi(v); if (!D.dung && canXa(v)) cho();
    } else {
      const b = docBang(D.txt); D.hai = b.hai; D.bo = b.bo.filter((x) => (x.match(/\d[\d.,]*/g) || []).length > 1);
      if (b.goc.length < 3) { D.loi = b.goc.length ? 'Mới đọc được ' + b.goc.length + ' góc. Cần ít nhất 3 góc, mỗi dòng một góc gồm X và Y.' : 'Chưa đọc được góc nào. Mỗi dòng cần có X (Bắc) và Y (Đông), ví dụ: 1  2325123.45  588123.40'; D.dung = ''; xoaRanh(); veKq(); return; }
      D.goc = b.goc.map((g) => g.ten);
      if (b.loai === 'vn') {
        D.goiY = timKTT(tb(b.goc.map((g) => g.a)), tb(b.goc.map((g) => g.b)), D.tam || (D.tam = tamNhin())); const g0 = D.goiY[0]; D.tuDong = g0 && g0.hang === 0 ? String(g0.k) : ''; D.dung = D.ma || D.tuDong; const gd = D.goiY.find((g) => String(g.k) === D.dung); if (gd) D.nghi = canhNghi(gd.v);
        D.XY = [b.goc.map((g) => [g.a, g.b])]; if (D.dung) D.rs = D.XY.map((r) => r.map((p) => { const q = sangLL(p[0], p[1], D.dung); return [q[1], q[0]]; }));
        if (D.goiY.some((g) => g.hang === 1)) cho();
      } else { D.rs = [b.goc.map((g) => [g.b, g.a])]; const v = vt = khuVuc(tb(b.goc.map((g) => g.a)), tb(b.goc.map((g) => g.b))); D.tuDong = v.ktt != null ? String(v.ktt) : ''; D.dung = D.ma || D.tuDong; D.nghi = canhNghi(v); if (!D.dung && canXa(v)) cho(); }
    }
    if (D.manh) D.nghi = [D.manh, D.nghi].filter(Boolean).join(' ');
    if (!D.XY && D.rs && D.dung) D.XY = trenMat(D.rs, D.dung);
    if (D.XY) { const d = D.XY.map(dienTich); D.dt = Math.max(0, d.slice(1).reduce((a, b) => a - b, d[0])); D.canh = canh(D.XY[0]); D.cv = D.canh.reduce((a, b) => a + b, 0); D.cat = D.XY[0].length <= 4000 ? tuCat(D.XY[0]) : null; }
    if (!D.dung) D.loi = thieuKTT(vt);
    if (!D.rs) { xoaRanh(); veKq(); return; }
    const ts = [...new Set(D.rs[0].concat([[tb(D.rs[0].map((p) => p[0])), tb(D.rs[0].map((p) => p[1]))]]).filter((p, i, a) => i % Math.ceil(a.length / 60) === 0 || i === a.length - 1).map((p) => khuVuc(p[1], p[0])).filter((v, i, a) => v.tinh && (!v.gan || a.every((q) => q.gan || !q.tinh))).map(noi))]; D.noi = ts.slice(0, 4).join('; ') + (ts.length > 4 ? ' và ' + (ts.length - 4) + ' nơi khác' : '');
    if (window.PXA && PXA.nap && !PXA.coDuLieu()) cho();
    veRanh(); if (phong !== false) toi(S.gDat.getBounds(), 18); veKq();
    if (!D.XY) return; const con = () => S.D === D && D.lan === lan;
    if (!(D.dt > 0.01)) { D.kq = null; D.loi = D.loi || 'Các góc này không tạo thành vùng có diện tích: có thể nằm thẳng hàng, bị lặp hoặc sai thứ tự. Kiểm tra lại bảng.'; veKq(); return; }
    phanTram(D.rs, D.dt).then((k) => { if (con()) { D.kq = k; veKq(); } }, () => { if (con()) { D.kq = 'loi'; veKq(); } });
  }
  function xoaRanh() { ['gDat', 'gGoc'].forEach((k) => { if (S[k]) { S.map.removeLayer(S[k]); S[k] = null; } }); }
  function veRanh() {
    xoaRanh(); const D = S.D, o = { pane: 'tcPane', renderer: S.svg, interactive: false, color: MAU_RANH };
    S.gDat = L.featureGroup(); const v = L.polygon(D.rs.map((r) => r.map((p) => [p[1], p[0]])), Object.assign({ weight: 3, fillColor: MAU_RANH, fillOpacity: 0.1 }, o)); v._bvTam = { ten: 'Ranh khu đất kiểm tra', mau: MAU_RANH }; S.gDat.addLayer(v);
    if (D.rs[0].length <= 80) D.rs[0].forEach((p, i) => { const m = L.circleMarker([p[1], p[0]], Object.assign({ radius: 3.5, weight: 2, fillColor: '#fff', fillOpacity: 1 }, o)); m._bvTam = v._bvTam; S.gDat.addLayer(m); });
    S.gDat.addTo(S.map); soGoc();
  }
  /* số góc: góc nào sát góc đã ghi số dưới 18 điểm ảnh thì để trống, phóng gần sẽ hiện thêm */
  function soGoc() {
    if (S.gGoc) S.map.removeLayer(S.gGoc); S.gGoc = null; const D = S.D; if (!S.gDat || !D.rs || D.rs[0].length > 80) return; const co = [];
    S.gGoc = L.layerGroup(D.rs[0].map((p, i) => { const q = S.map.latLngToLayerPoint([p[1], p[0]]); if (co.some((k) => Math.hypot(k.x - q.x, k.y - q.y) < 18)) return null; co.push(q); return L.marker([p[1], p[0]], { pane: 'tcPane', interactive: false, keyboard: false, icon: L.divIcon({ className: 'tc-goc', html: E(D.goc[i]), iconSize: null, iconAnchor: [-6, 14] }) }); }).filter(Boolean)).addTo(S.map);
  }
  /* các bảng loại đất, dùng chung cho màn hình, bản in và bản chép: [{ ten, dong: [[màu, tên, phụ, m², %]], ghi }] */
  function bangDat() {
    const D = S.D, k = D.kq, ra = []; if (!k || k === 'loi' || k.tuCat || !k.diem) return ra;
    const lap = (ds, trong) => { const n = ds.map((d) => d.n).concat([trong]), p = tronTong(n, 1000).map((v) => v / 10), m = tronTong(n, Math.round(D.dt)); return ds.map((d, i) => [d.c, d.l, d.phu || '', m[i], p[i]]).concat(trong ? [['', 'Chưa có loại đất trong bản vẽ', 'thường là đường, mặt nước hoặc chỗ để trống', m[ds.length], p[ds.length]]] : []); };
    if (k.ng && !k.lon) ra.push({ ten: 'Theo ' + k.ng.ten, dong: lap(k.loai.map((d) => Object.assign({ phu: giaiDoan(k.ng, d.p) }, d)), k.trong), ghi: [k.chong / k.diem > 0.005 ? so(k.chong / k.diem * 100, 1) + '% diện tích có hai hình chồng nhau trong bản vẽ, app tính theo hình nằm trên.' : '', canCuDong(k.ng.k)].filter(Boolean) });
    k.gpkg.forEach((g) => ra.push({ ten: 'Theo đồ án ' + g.bo, dong: lap(g.loai, g.trong), ghi: [g.canCu] }));
    return ra;
  }
  /* diện tích ghi trên giấy tờ: nhận "1.234,5", "1234.5 m2", "2,1 ha"; số đọc được hai cách thì lấy cách gần diện tích ranh hơn */
  const docGiay = (t, dt) => { t = String(t || '').toLowerCase(); const ha = /\d\s*ha/.test(t); return docSo(t.replace(/m\s*[2²]|m|ha/g, ' ').trim()).filter((v) => v > 0).map((v) => (ha ? v * 1e4 : v)).sort((a, b) => Math.abs(a - dt) - Math.abs(b - dt))[0]; };
  const soSanh = () => { const D = S.D, g = docGiay(D.gt, D.dt); if (!D.dt || !String(D.gt || '').trim()) return ''; if (!g) return 'Chưa đọc được diện tích giấy tờ ghi. Nhập dạng 1.234,5 hoặc 2,1 ha.'; const l = D.dt - g; return 'Giấy tờ ghi ' + so(g, g % 1 ? 1 : 0) + ' m², ranh tính ra ' + (Math.abs(l) < 0.05 ? 'khớp.' : (l > 0 ? 'lớn hơn ' : 'nhỏ hơn ') + so(Math.abs(l), 1) + ' m² (' + so(Math.abs(l) / g * 100, 2) + '%).'); };
  function veDat() {
    const D = S.D, co = D.XY || D.rs;
    dat('<div class="tc-m"><details' + (co ? '' : ' open') + '><summary>' + (D.nguon === 'hinh' ? 'Dán bảng tọa độ khác' : 'Bảng tọa độ góc') + '</summary>' +
      '<textarea spellcheck="false" aria-label="Bảng tọa độ góc" placeholder="1   2325123.45   588123.40&#10;2   2325180.10   588190.72&#10;3   2325120.33   588240.05"></textarea>' +
      '<p class="tc-n">Dán từ sổ đỏ, trích lục hoặc Excel, mỗi dòng một góc. Số thứ tự, cột cạnh và dòng tiêu đề app tự bỏ qua. X là Bắc, Y là Đông; nhận cả tọa độ GPS.</p>' +
      '<div class="tc-nut"><button type="button" class="ch" data-tc="tinhDat">Kiểm tra</button></div></details>' +
      '<div class="tc-f"><span>Giấy tờ ghi</span><input type="text" data-tc="gt" placeholder="vd 1.234,5 m² hoặc 2,1 ha" aria-label="Diện tích trên giấy tờ, mét vuông"></div></div><div class="tc-kq"></div>');
    S.than.querySelector('textarea').value = D.txt; S.than.querySelector('input').value = D.gt; veKq();
  }
  const bangHtml = (b) => '<table class="tc-tb"><tr><th>Loại đất</th><th class="s">m²</th><th class="s">%</th></tr>' + b.dong.map((d) => '<tr><td>' + (d[0] ? '<i class="m" style="background:' + E(d[0]) + '"></i>' : '') + E(d[1]) + (d[2] ? '<small>' + E(d[2]) + '</small>' : '') + '</td><td class="s">' + so(d[3]) + '</td><td class="s">' + so(d[4], 1) + '</td></tr>').join('') + '<tr class="t"><td>Cộng</td><td class="s">' + so(S.D.dt) + '</td><td class="s">100,0</td></tr></table>';
  function bangGoc(max) { const D = S.D, r = D.XY[0], n = Math.min(r.length, max); return '<table class="tc-tb"><tr><th>Góc</th><th class="s">X (Bắc)</th><th class="s">Y (Đông)</th><th class="s">Cạnh (m)</th></tr>' + r.slice(0, n).map((p, i) => '<tr><td>' + E(D.goc[i]) + '</td><td class="s">' + p[0].toFixed(2) + '</td><td class="s">' + p[1].toFixed(2) + '</td><td class="s" title="' + E(D.goc[i] + ' đến ' + D.goc[(i + 1) % r.length]) + '">' + so(D.canh[i], 2) + '</td></tr>').join('') + '</table>' + (r.length > n ? '<p class="tc-n">Còn ' + (r.length - n) + ' góc nữa, xem đủ khi chép bảng.</p>' : ''); }
  const canhCat = () => { const D = S.D, n = D.goc.length, t = (i) => D.goc[i] + '–' + D.goc[(i + 1) % n]; return D.cat ? 'Cạnh ' + t(D.cat[0]) + ' cắt cạnh ' + t(D.cat[1]) + ': bảng có thể sai thứ tự góc, diện tích chưa tin được.' : ''; };
  function veKq() {
    const el = S.che === 'dat' && S.than.querySelector('.tc-kq'); if (!el) return; const D = S.D, k = D.kq, do_ = (t) => (t ? '<p class="tc-n do">' + E(t) + '</p>' : ''), nt = (t) => (t ? '<p class="tc-n">' + E(t) + '</p>' : '');
    if (!D.XY && !D.rs) { el.innerHTML = do_(D.loi); return; }
    let h = '<div class="tc-m">' + (D.ten ? '<h4>' + E(D.ten) + '</h4>' : '') + (D.XY ? '<div class="tc-to">' + so(D.dt, 1) + ' m²</div><p class="tc-n">' + so(D.dt / 1e4, 3) + ' ha · chu vi ' + (D.XY.length > 1 ? 'vòng ngoài ' : '') + so(D.cv, 1) + ' m · ' + D.goc.length + ' góc' + (D.XY.length > 1 ? ' · đã trừ ' + (D.XY.length - 1) + ' lỗ bên trong' : '') + '</p>' : '') + nt(soSanh()) + do_(canhCat()) + do_(D.loi) +
      (D.noi ? '<div class="tc-d" style="margin-top:4px"><span>Thuộc</span><b>' + E(D.noi) + '</b></div>' : '') +
      '<div class="tc-f"><span>Kinh tuyến trục</span>' + chonKTT('maDat', D.ma, D.tuDong ? 'Tự chọn: ' + doPhut(parseFloat(D.tuDong)) + (/[uw]$/.test(D.tuDong) ? ' (múi 6°)' : '') : 'Chọn…', D.goiY) + '</div>' +
      (D.goiY.filter((g) => g.hang < 2).length > 1 ? chonNoi('maDat', D.goiY, D.dung) : '') + nt(D.nghi) + nt(D.hai ? 'Mỗi dòng có từ hai cặp X, Y trở lên: app chỉ đọc cặp đầu. Bảng chia hai cột thì chép cột sau xuống dưới rồi kiểm tra lại.' : '') + nt(D.bo.length ? 'Bỏ qua ' + D.bo.length + ' dòng không đủ X, Y: “' + D.bo[0].replace(/\s+/g, ' ').slice(0, 40) + '”' : '') + '</div>';
    if (D.rs && D.XY) {
      const bs = bangDat(); h += k === null ? '' : '<div class="tc-m"><h4>Loại đất trong ranh</h4>' + (k === undefined ? nt('Đang tính…') : k.tuCat ? do_('Ranh tự cắt nên chưa tính được loại đất. Sửa thứ tự góc rồi kiểm tra lại.') : k !== 'loi' && !k.diem ? nt('Khu đất quá hẹp nên chưa tính được loại đất.') : k === 'loi' ? do_('Chưa đọc được lớp sử dụng đất. Kiểm tra mạng rồi tính lại.') + '<div class="tc-nut"><button type="button" data-tc="tinhLai">Tính lại</button></div>' : '') +
        (k && k !== 'loi' && !k.tuCat && k.diem && !k.ng ? nt('Ngoài vùng có dữ liệu: app mới có lớp sử dụng đất của Hà Nội và Đà Nẵng.' + (k.gpkg.length ? '' : ' Bật đồ án ở bảng lớp thì app tính theo đồ án đó.')) : '') + (k && k.lon ? nt('Khu đất quá rộng: app chỉ tính loại đất cho khu dưới khoảng 100 km².') : '') +
        bs.map((b) => '<p class="tc-n"><b>' + E(b.ten) + '</b></p>' + bangHtml(b) + b.ghi.map(nt).join('')).join('') + '</div>';
      h += '<div class="tc-m"><details' + (D.goc.length <= 12 ? ' open' : '') + '><summary>Tọa độ góc và chiều dài cạnh</summary>' + bangGoc(200) + '</details><p class="tc-n">VN-2000, ' + tenMa(D.dung) + '. Cạnh ghi ở dòng nào là từ góc đó tới góc kế tiếp.</p></div>' +
        '<div class="tc-m"><div class="tc-nut"><button type="button" class="ch" data-tc="inDat">In</button><button type="button" data-tc="chepDat">Chép kết quả</button><button type="button" data-tc="toiDat">Phóng tới</button><button type="button" data-tc="kmlDat">Xuất KML</button><button type="button" data-tc="dxfDat" title="DXF R12, tọa độ VN-2000">Xuất DXF</button><button type="button" data-tc="xoaDat">Xóa ranh</button></div><p class="tc-n">' + KHUYEN + '</p></div>';
    }
    el.innerHTML = h;
  }
  /* sơ đồ ranh cho bản in: Bắc ở trên */
  function soDo() {
    const D = S.D, a = [].concat(...D.XY), x0 = Math.min(...a.map((p) => p[1])), x1 = Math.max(...a.map((p) => p[1])), y0 = Math.min(...a.map((p) => p[0])), y1 = Math.max(...a.map((p) => p[0])), k = Math.min(560 / (x1 - x0 || 1), 330 / (y1 - y0 || 1)), W = (x1 - x0) * k + 80, H = (y1 - y0) * k + 60, q = (p) => [(p[1] - x0) * k + 40, (y1 - p[0]) * k + 30].map((v) => v.toFixed(1));
    const it = D.goc.length <= 80, r0 = D.XY[0], n = r0.length, t0 = q([tb(r0.map((p) => p[0])), tb(r0.map((p) => p[1]))]);
    return '<svg viewBox="0 0 ' + W.toFixed(0) + ' ' + H.toFixed(0) + '" width="' + W.toFixed(0) + '" style="max-width:100%"><path d="' + D.XY.map((r) => 'M' + r.map((p) => q(p).join(' ')).join('L') + 'Z').join('') + '" fill="#f6e3ec" fill-rule="evenodd" stroke="' + MAU_RANH + '" stroke-width="2"/>' +
      (it ? r0.map((p, i) => { const c = q(p), dx = c[0] - t0[0], dy = c[1] - t0[1], d = (Math.hypot(dx, dy) || 1) / 13; return '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="2.6" fill="#fff" stroke="' + MAU_RANH + '" stroke-width="1.5"/><text x="' + (+c[0] + dx / d).toFixed(1) + '" y="' + (+c[1] + dy / d + 4).toFixed(1) + '" font-size="12" font-weight="700" text-anchor="middle">' + E(D.goc[i]) + '</text>'; }).join('') : '') +
      (n <= 24 ? r0.map((p, i) => { const a = q(p), b = q(r0[(i + 1) % n]); return Math.hypot(a[0] - b[0], a[1] - b[1]) < 34 ? '' : '<text x="' + ((+a[0] + +b[0]) / 2).toFixed(1) + '" y="' + ((+a[1] + +b[1]) / 2 + 3).toFixed(1) + '" font-size="10" text-anchor="middle" fill="#333" stroke="#fff" stroke-width="3" paint-order="stroke">' + so(D.canh[i], 2) + '</text>'; }).join('') : '') +
      '<path d="M' + (W - 16) + ' 34V10m-5 8l5-9 5 9" fill="none" stroke="#111" stroke-width="1.6"/><text x="' + (W - 16) + '" y="48" font-size="12" font-weight="700" text-anchor="middle">B</text></svg>';
  }
  function trangIn() {
    const D = S.D, bs = bangDat();
    return '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>Kiểm tra khu đất</title><style>@page{size:A4;margin:14mm}body{font:13px/1.5 "Be Vietnam Pro",Arial,sans-serif;color:#16202e;margin:0 auto;max-width:190mm;padding:8px}h1{font-size:19px;margin:0 0 2px}h2{font-size:14px;margin:16px 0 4px;break-after:avoid}p{margin:3px 0}.n{color:#5b6676;font-size:12px}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}th,td{border:1px solid #b9c2d0;padding:3px 7px;text-align:left}.s{text-align:right}tr{break-inside:avoid}tr.t td{font-weight:700}small{display:block;color:#5b6676}i.m{display:inline-block;width:11px;height:11px;border:1px solid #777;margin-right:6px;-webkit-print-color-adjust:exact;print-color-adjust:exact}svg{display:block;margin:8px auto;-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>' +
      '<h1>Kiểm tra khu đất' + (D.ten ? ': ' + E(D.ten) : '') + '</h1><p class="n">Lập lúc ' + luc() + ' trên Stellar Corporate Report</p><p>Thuộc: <b>' + E(D.noi || 'chưa rõ') + '</b></p><p>Diện tích: <b>' + so(D.dt, 1) + ' m²</b> (' + so(D.dt / 1e4, 3) + ' ha) · Chu vi: <b>' + so(D.cv, 1) + ' m</b> · ' + D.goc.length + ' góc</p>' + (soSanh() ? '<p>' + E(soSanh()) + '</p>' : '') + (D.nghi ? '<p>' + E(D.nghi) + '</p>' : '') + (canhCat() ? '<p><b>' + E(canhCat()) + '</b></p>' : '') + soDo() +
      bs.map((b) => '<h2>Loại đất trong ranh. ' + E(b.ten) + '</h2>' + bangHtml(b) + b.ghi.map((g) => '<p class="n">' + E(g) + '</p>').join('')).join('') + '<h2>Tọa độ góc (VN-2000, ' + tenMa(D.dung) + ')</h2>' + bangGoc(400) + '<p class="n">Cạnh ghi ở dòng nào là từ góc đó tới góc kế tiếp. ' + KHUYEN + '</p></body></html>';
  }
  LENH.tinhLai = () => tinhDat(false);
  LENH.tinhDat = () => { const t = S.than.querySelector('textarea').value; Object.assign(S.D, { txt: t, nguon: 'bang', ten: '', manh: '', maTep: '', ma: '', tam: tamNhin() }); tinhDat(); if (S.D.XY) S.than.querySelector('details').open = false; };
  LENH.gt = (e) => { S.D.gt = e.value; veKq(); };
  LENH.maDat = (e) => { S.D.ma = e.dataset.ma || e.value || ''; tinhDat(); };
  LENH.toiDat = () => { if (S.gDat) toi(S.gDat.getBounds(), 18); };
  LENH.xoaDat = () => { xoaRanh(); S.D = { txt: '', ma: '', gt: '' }; veDat(); };
  LENH.chepDat = () => { const D = S.D; chep(['KIỂM TRA KHU ĐẤT' + (D.ten ? ': ' + D.ten : '') + ' · ' + luc(), 'Thuộc: ' + (D.noi || 'chưa rõ'), 'Diện tích: ' + so(D.dt, 1) + ' m² (' + so(D.dt / 1e4, 3) + ' ha)', 'Chu vi: ' + so(D.cv, 1) + ' m', soSanh(), canhCat(), D.nghi].filter(Boolean).concat(...bangDat().map((b) => ['', 'Loại đất. ' + b.ten, 'Loại đất\tm²\t%'].concat(b.dong.map((d) => d[1] + (d[2] && d[0] ? ' (' + d[2] + ')' : '') + '\t' + so(d[3]) + '\t' + so(d[4], 1)), b.ghi)), ['', 'Tọa độ góc, VN-2000, ' + tenMa(D.dung), 'Góc\tX (Bắc)\tY (Đông)\tCạnh (m)'], D.XY[0].map((p, i) => D.goc[i] + '\t' + p[0].toFixed(3) + '\t' + p[1].toFixed(3) + '\t' + D.canh[i].toFixed(2)), ['', KHUYEN]).join('\n'), 'Đã chép kết quả. Dán được vào Word, Excel, Zalo.'); };
  const hinhDat = () => [{ k: 'A', c: S.D.rs, lop: 'RANH_KHU_DAT', ten: S.D.ten || 'Ranh khu đất', mau: MAU_RANH }], tenDat = () => (S.D.ten ? tenTep(S.D.ten, '') : 'ranh_khu_dat');
  LENH.kmlDat = () => taiVe(tenDat() + '.kml', taoKml(S.D.ten || 'Ranh khu đất', hinhDat()), 'application/vnd.google-earth.kml+xml');
  LENH.dxfDat = () => { const D = S.D, cao = Math.max(0.5, Math.min(20, Math.sqrt(D.dt) / 60)); taiVe(tenDat() + '_VN2000_' + D.dung.replace('.', '_') + '.dxf', taoDxf(hinhDat().concat(D.rs[0].map((p, i) => ({ k: 'P', c: p, lop: 'GOC_RANH', ten: D.goc[i], cao }))), D.dung), 'application/dxf'); bao('Đã xuất DXF theo VN-2000, ' + tenMa(D.dung) + '.'); };
  LENH.inDat = () => { const w = window.open('', '_blank'); if (!w) { bao('Trình duyệt đang chặn cửa sổ in. Cho phép cửa sổ bật lên rồi bấm lại.'); return; } w.document.write(trangIn()); w.document.close(); w.focus(); setTimeout(() => w.print(), 400); };
  /* ranh lấy từ một vùng đã có trên bản đồ (lô đất GPKG, tệp xem tạm) */
  function tuHinh(l, ll) {
    if (!l) return null; if (l._tcHinh) return l._tcHinh.k === 'A' ? { rs: l._tcHinh.c, ten: l._tcHinh.ten || l._tcHinh.lop || '', ma: l._tcMa } : null;
    const g = l.feature && l.feature.geometry, p = (l.feature && l.feature.properties) || {}, ps = g && (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : null); if (!ps) return null;
    const dt = p.dienTichQH != null ? p.dienTichQH : p.dienTich, manh = ps.length > 1 ? 'Lô này gồm ' + ps.length + ' mảnh rời nhau, app chỉ tính mảnh vừa bấm' + (dt > 0 ? '; cả lô theo đồ án là ' + so(+dt, 1) + ' m²' : '') + '.' : '';
    return { rs: ps.find((x) => trongVong(x, ll.lng, ll.lat)) || ps[0], manh, ten: [p.tenLoDat || p.kyHieu, p.tenHienThi || p.chucNang || p.ten].filter(Boolean).join(' · '), ma: '' };
  }
  T.kiemTra = function (h) { S.D = { txt: S.D.txt, gt: '', ma: '', nguon: 'hinh', rsGoc: h.rs, ten: h.ten, manh: h.manh || '', maTep: h.ma }; S.map.closePopup(); S.D.rs = h.rs; S.D.goc = []; S.D.goiY = []; S.D.bo = []; mo('dat'); tinhDat(); };

  /* ================= GẮN VÀO BẢN ĐỒ ================= */
  T.mount = function (map) {
    S.map = map; S.box = document.getElementById('mpBox'); const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    map.createPane('tcPane'); map.getPane('tcPane').style.zIndex = 460; S.svg = L.svg({ pane: 'tcPane', padding: 0.3 }); S.cv = L.canvas({ pane: 'tcPane', padding: 0.2 });
    const C = L.control({ position: 'topleft' });
    C.onAdd = () => { const d = L.DomUtil.create('div', 'leaflet-bar tc-bar'); d.innerHTML = ['phieu', 'dat', 'tep'].map((k) => '<a href="#" role="button" data-che="' + k + '" title="' + GOI[k] + '" aria-label="' + GOI[k] + '"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' + HINH[k] + '</svg></a>').join('');
      L.DomEvent.disableClickPropagation(d); d.addEventListener('click', (e) => { const a = e.target.closest('a'); e.preventDefault(); if (!a) return; if (S.che === a.dataset.che) dong(); else { if (S.che) dong(); mo(a.dataset.che); } }); return d; };
    C.addTo(map);

    S.el = L.DomUtil.create('section', 'tc-panel', S.box); S.el.hidden = true; S.el.setAttribute('aria-label', 'Công cụ tra cứu');
    S.el.innerHTML = '<div class="tc-h"><b></b><button type="button" class="tc-cao" title="Kéo cao, thu thấp bảng" aria-label="Kéo cao, thu thấp bảng">↕</button><button type="button" class="tc-x" title="Đóng (Esc)" aria-label="Đóng">×</button></div><div class="tc-b"></div>'; S.than = S.el.lastChild;
    L.DomEvent.disableClickPropagation(S.el); L.DomEvent.disableScrollPropagation(S.el);
    S.chon = document.createElement('input'); S.chon.type = 'file'; S.chon.multiple = true; S.chon.hidden = true; if (window.matchMedia('(hover: hover)').matches) S.chon.accept = '.kml,.kmz,.geojson,.json,.dxf';   // điện thoại: để trống vì iOS làm mờ đuôi tệp lạ
    S.chon.addEventListener('change', () => { const f = [...S.chon.files]; S.chon.value = ''; if (f.length) T.nhanTep(f); }); S.box.appendChild(S.chon);
    S.el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.classList.contains('tc-x')) dong(); else if (b.classList.contains('tc-cao')) S.el.classList.toggle('cao'); else if (LENH[b.dataset.tc]) LENH[b.dataset.tc](b, e); });
    S.el.addEventListener('change', (e) => { const t = e.target; if (t.dataset.tc && LENH[t.dataset.tc]) LENH[t.dataset.tc](t, e); });
    S.el.addEventListener('input', (e) => { if (e.target.dataset.tc === 'gt') LENH.gt(e.target); });   // iPhone: bấm nút In khi chưa rời ô thì không có sự kiện change
    S.el.addEventListener('paste', (e) => { if (e.target.tagName === 'TEXTAREA') setTimeout(() => LENH.tinhDat(), 0); });
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !S.che || map._mpMeasuring || document.body.classList.contains('bv-on') || !S.box.offsetParent && getComputedStyle(S.box).position !== 'fixed') return;
      const md = document.getElementById('indModal'); if ((md && md.classList.contains('open')) || (e.target.closest && e.target.closest('.mp-findbox'))) return;
      e.stopPropagation(); dong();
    }, true);

    /* đang mở phiếu: bấm bản đồ là chọn điểm mới, các lớp bên dưới không bật bảng của mình */
    map.getContainer().addEventListener('click', (e) => {
      if (S.che !== 'phieu' || map._mpMeasuring || document.body.classList.contains('bv-on') || e.target.closest('.leaflet-control, .leaflet-popup, .ms-hint')) return;
      e.stopImmediatePropagation(); if (map.dragging && map.dragging.moved && map.dragging.moved()) return;
      const f = document.activeElement; if (f && f.blur && f.closest && f.closest('.mp-findbox')) f.blur(); phieu(map.mouseEventToLatLng(e));
    }, true);
    map.on('popupopen', (e) => {
      if (document.body.classList.contains('bv-on')) return;   // đang xuất bản vẽ: không thả ghim lên tờ giấy
      const p = e.popup, el = p.getElement(), c = el && /mp-sdd-pop/.test(p.options.className || '') && el.querySelector('.leaflet-popup-content'); if (!c || c.querySelector('.tc-pp')) return;
      const ll = p.getLatLng(), h = tuHinh(p._source, ll), d = L.DomUtil.create('div', 'tc-pp', c); d.innerHTML = '<button type="button">📋 Phiếu tra cứu tại đây</button>' + (h ? '<button type="button">📐 Kiểm tra khu đất</button>' : '');
      d.firstChild.addEventListener('click', () => phieu(ll)); if (h) d.lastChild.addEventListener('click', () => T.kiemTra(h)); if (p._adjustPan) p._adjustPan();
    });
    map.on('moveend', () => { if (S.tep.length) veChu(); }); map.on('zoomend', soGoc);

    /* kéo thả tệp vào bản đồ */
    let phu = null; const co = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files'), bo = () => { if (phu) { phu.remove(); phu = null; } };
    S.box.addEventListener('dragover', (e) => { if (!co(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (!phu) { phu = L.DomUtil.create('div', 'tc-tha', S.box); phu.textContent = 'Thả tệp KML, KMZ, GeoJSON hoặc DXF để xem tạm'; } });
    S.box.addEventListener('dragleave', (e) => { if (!S.box.contains(e.relatedTarget)) bo(); });
    S.box.addEventListener('drop', (e) => { if (!co(e)) return; e.preventDefault(); bo(); if (e.dataTransfer.files.length) T.nhanTep(e.dataTransfer.files); });

    if (window.matchMedia('(hover: hover)').matches) docChuot(map);
    /* link điểm: …#phaply/map/vĩ độ,kinh độ,mức phóng */
    const m = /^#phaply\/map\/(-?[\d.]+),(-?[\d.]+)(?:,([\d.]+))?/.exec(location.hash);
    if (m && gpkTrongVN(+m[2], +m[1])) { if (window.__legal) __legal.LM.needFit = false; setTimeout(() => { map.invalidateSize(); T.den(+m[1], +m[2], '', Math.min(19, +m[3] || 17)); try { history.replaceState(null, '', location.pathname + location.search + '#phaply/map'); } catch (e) { /* bỏ qua */ } }, 400); }
  };
  /* tọa độ tại con trỏ chuột, góc dưới bên trái (chỉ máy có chuột) */
  function docChuot(map) {
    const C = L.control({ position: 'bottomleft' }); let el, ll = null, cho = 0;
    const ghi = () => {
      cho = 0; if (!ll) return; const v = khuVuc(ll.lat, ll.lng), ma = S.ma || (v.ktt != null ? String(v.ktt) : ''), a = el.querySelectorAll('b'), xy = ma ? sangXY(ll.lat, ll.lng, ma) : null;
      a[0].textContent = xy ? 'X ' + xy[0].toFixed(1) + '  Y ' + xy[1].toFixed(1) : v.tinh ? 'X, Y: chọn kinh tuyến trục' : 'Ngoài Việt Nam'; a[1].textContent = ll.lat.toFixed(6) + ', ' + ll.lng.toFixed(6);
      el.querySelector('option').textContent = v.ktt != null ? doPhut(v.ktt) + ' (tự chọn)' : 'Tự chọn'; el.title = v.tinh ? noi(v) + (v.cu ? ' (tỉnh cũ: ' + v.cu + ')' : '') + (ma ? ' · VN-2000, ' + tenMa(ma) : '') : '';
    };
    C.onAdd = () => { el = L.DomUtil.create('div', 'tc-doc'); el.innerHTML = '<span><b>X, Y VN-2000</b><b>Rê chuột trên bản đồ</b></span>' + chonKTT('doc', S.ma, 'Tự chọn'); el.querySelector('select').addEventListener('change', (e) => { S.ma = e.target.value; if (S.P) S.P.ma = ''; ghi(); if (S.che === 'phieu') vePhieu(); }); L.DomEvent.disableClickPropagation(el); return el; };
    C.addTo(map); map.on('mousemove', (e) => { ll = e.latlng; if (!cho) cho = requestAnimationFrame(ghi); });
  }
  /* chọn một dự án: đóng bảng tra cứu để thấy thông tin dự án ở cột phải; ranh khu đất và tệp đang xem vẫn giữ trên bản đồ */
  T.dong = (chiKhiHep) => { if (S.che && (!chiKhiHep || nho())) dong(); };
  T.thu = { wgsToVn, vnToWgs, sangXY, sangLL, tenMa, maMui3, DS_KTT, KTT, KTT_EPSG, khuVuc, timKTT, docSo, docToaDo, docBang, docGiay, dienTich, canh, tuCat, tronTong, luoi, docDxf, giaiMaDxf, taoDxf, taoKml, docKml, docGeoJson, moKmz };
  window.TRACUU = T;
})();
