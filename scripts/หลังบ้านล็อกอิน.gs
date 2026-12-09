/**
 * ============================================================================
 *  Team Command Center · หลังบ้านล็อกอิน (แบบเดียวกับ CTM)
 * ============================================================================
 *  วางไว้ในโปรเจกต์ Apps Script เดียวกับ "ตัวปลุกแจ้งเตือน" (ไฟล์ระบบ Admin) เป็นไฟล์แยก
 *  ทำอะไร   ล็อกอินด้วยอีเมล + รหัสผ่าน · บังคับเปลี่ยนรหัสครั้งแรก · ตัวกลางอ่าน/เขียน Sheets 3 ไฟล์ของทีม
 *  กติกา     ผิด 5 ครั้ง ล็อก 15 นาที · อยู่ในระบบได้ 8 ชม. ("จำฉันไว้" 30 วัน) · รหัสชั่วคราวหมดอายุ 24 ชม.
 *  ที่เก็บ    รายชื่อ/ตำแหน่ง = ชีท Users (เดิม) · รหัสผ่าน (เข้ารหัสทางเดียว) = ชีท _Auth (ซ่อน หน้าเว็บอ่านไม่ได้)
 *            บัตรผ่าน = Script Properties (sess_...)
 *  Deploy   Deploy › New deployment › Web app · Execute as: Me · Who has access: Anyone
 *  ระวัง     ห้ามเก็บหรือ Log รหัสผ่านตัวจริง · ข้อความผิดพลาดไม่บอกว่าผิดช่องไหน
 * ============================================================================
 */

const TCC = {
  FILES: { main: '1tnVRdBpljvghiGTUfnCkf_ufjOCiNDv9qNy08NJwivI', people: '1FAHI2iRnEmFo_hqjKFphRXPnRV_BBJ0pob1ak-WhrdE', sys: '1oA3Abc294S87Aa8YNcR4jtg3IUnnYvnf0pgKfthpyMQ' },
  AUTH: '_Auth',
  SESSION_HOURS: 8, REMEMBER_DAYS: 30, MAX_FAILS: 5, LOCK_MINUTES: 15, TEMP_HOURS: 24, HASH_ROUNDS: 3000
};
const MSG_BAD = 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';

/* ---------------- ทางเข้า ---------------- */
function doGet() { return ContentService.createTextOutput('TCC backend OK'); }

function doPost(e) {
  let out;
  try { out = { ok: true, data: route_(JSON.parse((e && e.postData && e.postData.contents) || '{}')) }; }
  catch (err) { out = { ok: false, error: String((err && err.message) || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function route_(p) {
  switch (p.op) {
    case 'login': return login_(p);
    case 'change': return change_(p);
    case 'logout': return logout_(p);
    case 'me': return { user: actor_(p, true) };
    case 'sheets': return sheets_(p);
    case 'issue': return issue_(p);
    default: throw new Error('ไม่รู้จักคำสั่ง');
  }
}

/* ---------------- เครื่องมือ ---------------- */
function hash_(pw, salt) {
  let h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + pw, Utilities.Charset.UTF_8);
  const sb = Utilities.newBlob(salt).getBytes();
  for (let i = 1; i < TCC.HASH_ROUNDS; i++) h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h.concat(sb));
  return 'v1$' + TCC.HASH_ROUNDS + '$' + Utilities.base64Encode(h);
}
function rnd_(len) { let s = ''; while (s.length < len) s += Utilities.getUuid().replace(/-/g, ''); return s.slice(0, len); }
function tempPw_() {
  const c = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + Date.now());
  let o = ''; for (let i = 0; i < 10; i++) o += c.charAt((b[i] & 0xff) % c.length); return o;
}
function sha_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)); }
const low_ = s => String(s || '').trim().toLowerCase();
const yes_ = v => v === true || /^(true|ใช่|1)$/i.test(String(v));

/* ---------------- ผู้ใช้ (ชีท Users เดิม: อีเมล · ชื่อเล่น · สิทธิ์ · สถานะ) ---------------- */
function users_() {
  const c = CacheService.getScriptCache(), hit = c.get('tcc_users');
  if (hit) return JSON.parse(hit);
  const sh = SpreadsheetApp.openById(TCC.FILES.sys).getSheetByName('Users');
  const m = {};
  if (sh && sh.getLastRow() >= 3) sh.getRange(3, 1, sh.getLastRow() - 2, 4).getValues().forEach(r => {
    const e = low_(r[0]); if (e) m[e] = { email: e, nick: String(r[1] || ''), role: String(r[2] || 'Staff'), active: !/ปิด|non/i.test(String(r[3] || '')) };
  });
  c.put('tcc_users', JSON.stringify(m), 600);
  return m;
}
function user_(email) { const u = users_()[low_(email)]; if (!u || !u.active) return null; return u; }

/* ---------------- ชีท _Auth: อีเมล · salt · hash · ต้องเปลี่ยนรหัส · รหัสชั่วคราวหมดอายุ · ผิดกี่ครั้ง · ล็อกถึง · Note ---------------- */
function authSheet_() {
  const ss = SpreadsheetApp.openById(TCC.FILES.sys);
  let sh = ss.getSheetByName(TCC.AUTH);
  if (!sh) {
    sh = ss.insertSheet(TCC.AUTH, ss.getSheets().length);
    sh.getRange(1, 1, 1, 8).setValues([['อีเมล', 'salt', 'hash', 'ต้องเปลี่ยนรหัส', 'รหัสชั่วคราวหมดอายุ', 'ผิดกี่ครั้ง', 'ล็อกถึง', 'Note']]);
    sh.setFrozenRows(1); sh.hideSheet();
    try { const p = sh.protect().setDescription('ระบบล็อกอิน TCC · ห้ามแก้'); p.removeEditors(p.getEditors()); } catch (e) {}
  }
  return sh;
}
function authRow_(email) {
  const sh = authSheet_(), n = sh.getLastRow();
  if (n < 2) return null;
  const v = sh.getRange(2, 1, n - 1, 8).getValues();
  for (let i = 0; i < v.length; i++) if (low_(v[i][0]) === low_(email))
    return { row: i + 2, email: low_(v[i][0]), salt: v[i][1], hash: v[i][2], must: yes_(v[i][3]), tempExp: Number(v[i][4]) || 0, fails: Number(v[i][5]) || 0, lock: Number(v[i][6]) || 0 };
  return null;
}
function authSet_(a, patch) {
  const sh = authSheet_(), o = Object.assign({}, a || {}, patch);
  const row = [o.email, o.salt || '', o.hash || '', o.must ? 'ใช่' : 'ไม่', o.tempExp || '', o.fails || 0, o.lock || '', ''];
  if (a && a.row) sh.getRange(a.row, 1, 1, 7).setValues([row.slice(0, 7)]); else sh.appendRow(row);
}

/* ---------------- บัตรผ่าน ---------------- */
function newSess_(email, remember, must) {
  const t = rnd_(48), P = PropertiesService.getScriptProperties();
  const exp = Date.now() + (remember ? TCC.REMEMBER_DAYS * 24 : TCC.SESSION_HOURS) * 3600e3;
  P.setProperty('sess_' + sha_(t), JSON.stringify({ e: email, exp: exp, must: !!must }));
  const keys = P.getKeys(); if (keys.length > 300) cleanup_();
  return { token: t, exp: exp };
}
function cleanup_() {
  const P = PropertiesService.getScriptProperties(), all = P.getProperties(), now = Date.now();
  Object.keys(all).forEach(k => { if (k.indexOf('sess_') === 0) { try { if (JSON.parse(all[k]).exp < now) P.deleteProperty(k); } catch (e) { P.deleteProperty(k); } } });
}
function dropSessOf_(email) {
  const P = PropertiesService.getScriptProperties(), all = P.getProperties();
  Object.keys(all).forEach(k => { if (k.indexOf('sess_') === 0) { try { if (JSON.parse(all[k]).e === email) P.deleteProperty(k); } catch (e) {} } });
}

/** ใครเป็นคนเรียก: บัตรผ่าน (ล็อกอินด้วยรหัส) หรือ Google token (ทางสำรองของแอดมิน) */
function actor_(p, allowMust) {
  if (p.token) {
    const k = 'sess_' + sha_(String(p.token)), P = PropertiesService.getScriptProperties(), raw = P.getProperty(k);
    if (!raw) throw new Error('SESSION_EXPIRED');
    const s = JSON.parse(raw);
    if (Date.now() > s.exp) { P.deleteProperty(k); throw new Error('SESSION_EXPIRED'); }
    const u = user_(s.e); if (!u) { P.deleteProperty(k); throw new Error('SESSION_EXPIRED'); }
    if (s.must && !allowMust) throw new Error('MUST_CHANGE');
    return { email: u.email, nick: u.nick, role: u.role, must: !!s.must, exp: s.exp };
  }
  if (p.gtoken) {
    const r = UrlFetchApp.fetch('https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=' + encodeURIComponent(p.gtoken), { muteHttpExceptions: true });
    const j = JSON.parse(r.getContentText() || '{}'); const u = j.email && user_(j.email);
    if (r.getResponseCode() !== 200 || !u) throw new Error('SESSION_EXPIRED');
    return { email: u.email, nick: u.nick, role: u.role, must: false, google: true };
  }
  throw new Error('SESSION_EXPIRED');
}

/* ---------------- ล็อกอิน / เปลี่ยนรหัส / ออก ---------------- */
function login_(p) {
  const email = low_(p.email), pw = String(p.password || '');
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const u = user_(email), a = u && authRow_(email);
    if (!u || !a || !a.hash) { Utilities.sleep(400); throw new Error(MSG_BAD); }
    if (a.lock && Date.now() < a.lock) throw new Error('ใส่รหัสผิดหลายครั้ง บัญชีถูกล็อกชั่วคราว ลองใหม่ใน ' + Math.ceil((a.lock - Date.now()) / 60000) + ' นาที');
    if (hash_(pw, a.salt) !== a.hash) {
      const f = a.fails + 1;
      authSet_(a, f >= TCC.MAX_FAILS ? { fails: 0, lock: Date.now() + TCC.LOCK_MINUTES * 60000 } : { fails: f });
      Utilities.sleep(400); throw new Error(MSG_BAD);
    }
    if (a.must && a.tempExp && Date.now() > a.tempExp) throw new Error('รหัสชั่วคราวหมดอายุแล้ว ขอรหัสใหม่จากแอดมิน');
    if (a.fails || a.lock) authSet_(a, { fails: 0, lock: '' });
    const s = newSess_(email, !!p.remember, a.must);
    return { token: s.token, exp: s.exp, mustChange: a.must, user: { email: u.email, nick: u.nick, role: u.role } };
  } finally { lock.releaseLock(); }
}

function change_(p) {
  const me = actor_(p, true); if (me.google) throw new Error('ล็อกอินด้วยรหัสผ่านก่อน แล้วค่อยเปลี่ยนรหัส');
  const a = authRow_(me.email), oldPw = String(p.oldPassword || ''), nw = String(p.newPassword || '');
  if (!a || hash_(oldPw, a.salt) !== a.hash) throw new Error('รหัสผ่านเดิมไม่ถูกต้อง');
  if (nw.length < 8 || !/[A-Za-z]/.test(nw) || !/[0-9]/.test(nw)) throw new Error('รหัสใหม่ต้องยาวอย่างน้อย 8 ตัว มีทั้งตัวอักษรและตัวเลข');
  if (nw === oldPw) throw new Error('รหัสใหม่ต้องไม่ซ้ำรหัสเดิม');
  const salt = rnd_(24);
  authSet_(a, { salt: salt, hash: hash_(nw, salt), must: false, tempExp: '', fails: 0, lock: '' });
  dropSessOf_(me.email);
  const s = newSess_(me.email, !!p.remember, false);
  return { token: s.token, exp: s.exp, mustChange: false, user: { email: me.email, nick: me.nick, role: me.role } };
}

function logout_(p) { if (p.token) PropertiesService.getScriptProperties().deleteProperty('sess_' + sha_(String(p.token))); return { ok: true }; }

/** แอดมินออกรหัสชั่วคราวให้ผู้ใช้ (โชว์ครั้งเดียว ไม่เก็บตัวจริง) */
function issue_(p) {
  const me = actor_(p, false); if (me.role !== 'Admin') throw new Error('เฉพาะแอดมินเท่านั้น');
  const email = low_(p.email); if (!user_(email)) throw new Error('ไม่พบอีเมลนี้ในรายชื่อผู้ใช้ (หรือสถานะปิดอยู่)');
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const temp = tempPw_(), salt = rnd_(24), exp = Date.now() + TCC.TEMP_HOURS * 3600e3;
    authSet_(authRow_(email) || { email: email }, { email: email, salt: salt, hash: hash_(temp, salt), must: true, tempExp: exp, fails: 0, lock: '' });
    dropSessOf_(email);
    return { email: email, temp: temp, expires: exp };
  } finally { lock.releaseLock(); }
}

/* ---------------- ตัวกลาง Google Sheets (เฉพาะ 3 ไฟล์ของทีม · ห้ามแตะ _Auth) ---------------- */
function sheets_(p) {
  const me = actor_(p, false);
  const path = String(p.path || ''), id = path.split(/[/?:]/)[0], method = String(p.method || 'GET').toUpperCase();
  const ids = Object.keys(TCC.FILES).map(k => TCC.FILES[k]);
  if (ids.indexOf(id) < 0) throw new Error('ไม่อนุญาตไฟล์นี้');
  const body = p.body == null ? '' : JSON.stringify(p.body), all = decodeURIComponent(path) + ' ' + body;
  if (all.indexOf(TCC.AUTH) >= 0) throw new Error('ไม่อนุญาต');
  if (/includeGridData=true|fields=[^&]*data/i.test(path) || /"includeGridData"\s*:\s*true/.test(body)) throw new Error('ไม่อนุญาต');
  if (id === TCC.FILES.sys) {
    if (/"sheetId"/.test(body)) {
      const P = PropertiesService.getScriptProperties(); let sid = P.getProperty('auth_sid');
      if (sid == null) { const sh = SpreadsheetApp.openById(id).getSheetByName(TCC.AUTH); sid = sh ? String(sh.getSheetId()) : ''; P.setProperty('auth_sid', sid); }
      if (sid && new RegExp('"sheetId"\\s*:\\s*' + sid + '\\b').test(body)) throw new Error('ไม่อนุญาต');
    }
    if (method !== 'GET' && /'?Permissions'?!/.test(all) && me.role !== 'Admin') throw new Error('เฉพาะแอดมินเท่านั้น');
  }
  const opt = { method: method.toLowerCase(), muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } };
  if (method !== 'GET') { opt.contentType = 'application/json'; opt.payload = body || '{}'; }
  const r = UrlFetchApp.fetch('https://sheets.googleapis.com/v4/spreadsheets/' + path, opt);
  let j = {}; try { j = JSON.parse(r.getContentText() || '{}'); } catch (e) {}
  return { status: r.getResponseCode(), body: j };
}

/** กด Run ครั้งแรกเพื่อให้ Google ขออนุญาต + สร้างชีท _Auth */
function setupLogin() { authSheet_(); users_(); Logger.log('พร้อมแล้ว · ผู้ใช้ ' + Object.keys(users_()).length + ' คน'); }

/** ทดสอบว่า Sheets API เปิดแล้ว (รันมือ) */
function testSheetsApi() { const r = UrlFetchApp.fetch('https://sheets.googleapis.com/v4/spreadsheets/' + TCC.FILES.main + '?fields=properties.title', { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }); Logger.log(r.getResponseCode() + ' ' + r.getContentText().slice(0, 200)); }
