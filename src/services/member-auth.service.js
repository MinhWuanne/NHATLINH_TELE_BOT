import {reserveWebDelivery,pauseGuest} from './guest-inbox.js';
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { pool } from '../db/pool.js';

const scrypt = promisify(scryptCallback);
const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 5;
const MAX_LOGIN_TRACKED_USERS = 5000;
function pruneLoginAttempts(now = Date.now()) {
  for (const [id, attempt] of loginAttempts) {
    if (now - attempt.startedAt > LOGIN_WINDOW_MS) loginAttempts.delete(id);
  }
  while (loginAttempts.size > MAX_LOGIN_TRACKED_USERS) {
    loginAttempts.delete(loginAttempts.keys().next().value);
  }
}
const normalizeTelegramUsername = value => String(value ?? '').trim().replace(/^@/, '').toLowerCase();

async function passwordParts(password, salt) {
  const key = await scrypt(String(password), salt, 64);
  return Buffer.from(key).toString('hex');
}

export async function createMemberAccount({ username, password, telegramUsername, createdBy }) {
  const normalizedUsername = String(username ?? '').trim();
  const allowed = normalizeTelegramUsername(telegramUsername);
  if (!/^[a-zA-Z0-9_.-]{3,100}$/.test(normalizedUsername)) throw new Error('Tên đăng nhập phải có 3–32 ký tự gồm chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.');
  if (String(password ?? '').length < 8) throw new Error('Mật khẩu phải có từ 8 đến 128 ký tự.');
  if (!/^[a-z0-9_]{5,32}$/.test(allowed)) throw new Error('Telegram username không hợp lệ; cần nhập username không có dấu @.');
  const salt = randomBytes(16).toString('hex');
  const hash = await passwordParts(password, salt);
  await pool.execute(
    'INSERT INTO member_accounts(username,password_salt,password_hash,allowed_telegram_username,created_by) VALUES(?,?,?,?,?)',
    [normalizedUsername, salt, hash, allowed, String(createdBy)]
  );
}

export async function claimTelegramAccount(telegramId, telegramUsername) {
  const username = normalizeTelegramUsername(telegramUsername);
  if (!username) return null;
  const [rows] = await pool.execute(
    'SELECT id,username FROM member_accounts WHERE is_active=1 AND allowed_telegram_username=? AND telegram_user_id IS NULL',
    [username]
  );
  if (rows.length !== 1) return null;
  const [result] = await pool.execute(
    'UPDATE member_accounts SET pending_telegram_user_id=? WHERE id=? AND telegram_user_id IS NULL AND (pending_telegram_user_id IS NULL OR pending_telegram_user_id=?)',
    [String(telegramId), rows[0].id, String(telegramId)]
  );
  return result.affectedRows ? rows[0].username : null;
}

export async function listMemberAccounts() {
  const [rows] = await pool.execute(
    'SELECT id,username,allowed_telegram_username,telegram_user_id,pending_telegram_user_id,is_active,created_at FROM member_accounts ORDER BY id DESC LIMIT 100'
  );
  return rows;
}

export async function searchMemberAccounts(query, limit = 10) {
  const rawTerm = String(query ?? '').trim().slice(0, 100);
  const term = rawTerm.replace(/^@+/, '');
  if (!term) return [];
  const like = '%' + term.replace(/[\\%_]/g, '\\$&') + '%';
  const [rows] = await pool.execute(
    `SELECT ma.id,ma.username,ma.allowed_telegram_username,ma.telegram_user_id,ma.pending_telegram_user_id,ma.is_active,ma.created_at,
            bu.username AS telegram_username
     FROM member_accounts ma
     LEFT JOIN bot_users bu ON bu.telegram_id = ma.telegram_user_id
     WHERE ma.username LIKE ? OR ma.allowed_telegram_username LIKE ?
       OR bu.username LIKE ?
       OR CAST(ma.telegram_user_id AS CHAR) LIKE ? OR CAST(ma.pending_telegram_user_id AS CHAR) LIKE ?
     ORDER BY CASE
       WHEN ma.username = ? THEN 0
       WHEN ma.allowed_telegram_username = ? OR bu.username = ? THEN 1
       WHEN ma.telegram_user_id = ? THEN 2
       ELSE 3
     END, ma.id DESC
     LIMIT ?`,
    [like, like, like, like, like, term, term, term, /^\\d+$/.test(term) ? term : '0', Math.max(1, Math.min(20, Number(limit) || 10))]
  );
  return rows;
}

export async function approveMemberTelegram(username, adminId) {
  const [rows] = await pool.execute(
    'SELECT id,pending_telegram_user_id FROM member_accounts WHERE username=? AND pending_telegram_user_id IS NOT NULL LIMIT 1',
    [username]
  );
  if (!rows[0]) throw new Error('Không có yêu cầu liên kết đang chờ cho tài khoản này.');
  await pool.execute(
    'UPDATE member_accounts SET telegram_user_id=pending_telegram_user_id,pending_telegram_user_id=NULL WHERE id=?',
    [rows[0].id]
  );
  await pool.execute(
    'INSERT INTO admin_audit_logs(admin_telegram_id,action,entity_type,entity_id,new_data) VALUES(?,?,?,?,?)',
    [String(adminId), 'APPROVE_MEMBER_TELEGRAM', 'member_account', rows[0].id, JSON.stringify({ telegram_user_id: String(rows[0].pending_telegram_user_id) })]
  );
}

export async function setMemberAccountActive(username, active, adminId) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute('SELECT id FROM member_accounts WHERE username=? LIMIT 1 FOR UPDATE', [username]);
    if (!rows[0]) throw new Error('Không tìm thấy tài khoản.');
    await connection.execute('UPDATE member_accounts SET is_active=? WHERE id=?', [active ? 1 : 0, rows[0].id]);
    if(!active)await connection.execute('UPDATE guest_sessions g JOIN member_accounts a ON a.telegram_user_id=g.chat_id SET g.operator_id=NULL,g.live_id=NULL,g.live_until=NULL,g.login_until=NULL WHERE a.id=?',[rows[0].id]);
    if (!active) await connection.execute('DELETE FROM support_sessions WHERE account_id=?',[rows[0].id]);
    if (!active) await connection.execute(
      'UPDATE member_account_sessions SET revoked_at=CURRENT_TIMESTAMP WHERE account_id=? AND revoked_at IS NULL', [rows[0].id]
    );
    await connection.execute(
      'INSERT INTO admin_audit_logs(admin_telegram_id,action,entity_type,entity_id,new_data) VALUES(?,?,?,?,?)',
      [String(adminId), active ? 'ENABLE_MEMBER_ACCOUNT' : 'DISABLE_MEMBER_ACCOUNT', 'member_account', rows[0].id, JSON.stringify({ username })]
    );
    await connection.commit();
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function verifyMemberLogin(username, password, telegramId) {
  const key = String(telegramId);
  const now = Date.now();
  pruneLoginAttempts(now);
  let attempt = loginAttempts.get(key);
  if (!attempt || now - attempt.startedAt > LOGIN_WINDOW_MS) {
    attempt = { startedAt: now, count: 0 };
    loginAttempts.set(key, attempt);
  }
  if (attempt.count >= MAX_LOGIN_ATTEMPTS) return false;
  attempt.count++;
  const [rows] = await pool.execute(
    'SELECT id,username,password_salt,password_hash,telegram_user_id,is_active FROM member_accounts WHERE username=? LIMIT 1',
    [String(username ?? '').trim()]
  );
  const account = rows[0];
  if (!account || !Number(account.is_active) || account.telegram_user_id === null || String(account.telegram_user_id) !== key) return false;
  const candidate = await passwordParts(password, account.password_salt);
  const expected = Buffer.from(account.password_hash, 'hex');
  const actual = Buffer.from(candidate, 'hex');
  const valid = expected.length === actual.length && timingSafeEqual(expected, actual);
  if (valid) loginAttempts.delete(key);
  return valid;
}

export async function establishMemberSession(username, telegramId) {
  const [rows] = await pool.execute(
    'SELECT id FROM member_accounts WHERE username=? AND telegram_user_id=? AND is_active=1 LIMIT 1',
    [String(username ?? '').trim(), String(telegramId)]
  );
  if (!rows[0]) throw new Error('Tài khoản chưa được Admin cấp quyền cho Telegram ID này.');
  await pool.execute(
    'INSERT INTO member_account_sessions(account_id,telegram_user_id,revoked_at) VALUES(?,?,NULL) ON DUPLICATE KEY UPDATE telegram_user_id=VALUES(telegram_user_id),authenticated_at=CURRENT_TIMESTAMP,revoked_at=NULL',
    [rows[0].id, String(telegramId)]
  );
  await pool.execute('INSERT INTO member_account_access_logs(account_id,telegram_user_id,event_type) VALUES(?,?,\'LOGIN\')',[rows[0].id,String(telegramId)]);
}

export async function getMemberAccountForTelegram(telegramId) {
  const [rows] = await pool.execute(
    'SELECT id,username,is_active FROM member_accounts WHERE telegram_user_id=? LIMIT 1',
    [String(telegramId)]
  );
  return rows[0] ?? null;
}

export async function getAuthorizedMember(telegramId) {
  const [rows] = await pool.execute(
    `SELECT a.id,a.username FROM member_accounts a
     JOIN member_account_sessions s ON s.account_id=a.id AND s.telegram_user_id=a.telegram_user_id
     WHERE a.telegram_user_id=? AND a.is_active=1 AND s.revoked_at IS NULL LIMIT 1`,
    [String(telegramId)]
  );
  return rows[0] ?? null;
}

export async function unbindMemberTelegram(username, adminId) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute('SELECT id FROM member_accounts WHERE username=? LIMIT 1 FOR UPDATE', [username]);
    if (!rows[0]) throw new Error('Không tìm thấy tài khoản.');
    await connection.execute(
      'UPDATE member_account_sessions SET revoked_at=CURRENT_TIMESTAMP WHERE account_id=? AND revoked_at IS NULL', [rows[0].id]
    );
    await connection.execute('DELETE FROM support_sessions WHERE account_id=?',[rows[0].id]);
    await connection.execute('DELETE g FROM guest_sessions g JOIN member_accounts a ON a.telegram_user_id=g.chat_id WHERE a.id=?',[rows[0].id]);
    await connection.execute('UPDATE member_accounts SET telegram_user_id=NULL,pending_telegram_user_id=NULL WHERE id=?', [rows[0].id]);
    await connection.execute(
      'INSERT INTO admin_audit_logs(admin_telegram_id,action,entity_type,entity_id,new_data) VALUES(?,?,?,?,?)',
      [String(adminId), 'UNBIND_MEMBER_TELEGRAM', 'member_account', rows[0].id, JSON.stringify({ username })]
    );
    await connection.commit();
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}


export async function registerMemberAccessRequest(user) {
  const telegramId = String(user.id);
  if (!/^\d+$/.test(telegramId) || BigInt(telegramId) <= 0n) throw new Error('Telegram ID không hợp lệ.');
  const [accounts] = await pool.execute(
    `SELECT a.username,a.is_active,(s.account_id IS NOT NULL AND s.revoked_at IS NULL) AS has_active_session
     FROM member_accounts a
     LEFT JOIN member_account_sessions s ON s.account_id=a.id AND s.telegram_user_id=a.telegram_user_id
     WHERE a.telegram_user_id=? LIMIT 1`,
    [telegramId]
  );
  if (accounts[0]) return { status: 'approved', username: accounts[0].username,
    active: Number(accounts[0].is_active) === 1, sessionActive: Number(accounts[0].has_active_session) === 1 };
  await pool.execute(
    `INSERT INTO member_access_requests(telegram_user_id,telegram_username,first_name,last_name,status)
     VALUES(?,?,?,?, 'PENDING')
     ON DUPLICATE KEY UPDATE telegram_username=VALUES(telegram_username),first_name=VALUES(first_name),last_name=VALUES(last_name),
       status=IF(status='APPROVED','APPROVED','PENDING'),updated_at=CURRENT_TIMESTAMP`,
    [telegramId, user.username ?? null, user.first_name ?? null, user.last_name ?? null]
  );
  return { status: 'pending' };
}

export async function listMemberAccessRequests() {
  const [rows] = await pool.execute(
    "SELECT telegram_user_id,telegram_username,first_name,last_name,created_at FROM member_access_requests WHERE status='PENDING' ORDER BY created_at ASC LIMIT 100"
  );
  return rows;
}

export async function approveMemberAccessRequest({ telegramId, createdBy, web=false }) {
  const id = String(telegramId);
  if (!/^\d+$/.test(id) || BigInt(id) <= 0n) throw new Error('Telegram ID không hợp lệ.');
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [requests] = await connection.execute(
      "SELECT telegram_user_id,first_name,last_name FROM member_access_requests WHERE telegram_user_id=? AND status='PENDING' FOR UPDATE",
      [id]
    );
    if (!requests[0]) throw new Error('Yêu cầu này không còn chờ cấp quyền. Hãy tải lại danh sách.');
    const [existing] = await connection.execute('SELECT id FROM member_accounts WHERE telegram_user_id=? LIMIT 1 FOR UPDATE',[id]);
    if (existing[0]) throw new Error('Telegram ID này đã được liên kết với một tài khoản.');
    if(web)await reserveWebDelivery(connection,id,createdBy);
    else await pauseGuest(connection,id);
    const username = 'member_' + randomBytes(5).toString('hex');
    const password = randomBytes(18).toString('base64url');
    const salt = randomBytes(16).toString('hex');
    const hash = await passwordParts(password, salt);
    const [insert] = await connection.execute(
      "INSERT INTO member_accounts(username,password_salt,password_hash,allowed_telegram_username,telegram_user_id,created_by) VALUES(?,?,?,NULL,?,?)",
      [username,salt,hash,id,String(createdBy)]
    );
    await connection.execute(
      "UPDATE member_access_requests SET status='APPROVED',processed_by=?,processed_at=CURRENT_TIMESTAMP WHERE telegram_user_id=? AND status='PENDING'",
      [String(createdBy),id]
    );
    await connection.execute(
      "INSERT INTO admin_audit_logs(admin_telegram_id,action,entity_type,entity_id,new_data) VALUES(?,?,?,?,?)",
      [String(createdBy),'CREATE_AND_AUTHORIZE_MEMBER','member_account',insert.insertId,JSON.stringify({username,telegram_user_id:id})]
    );
    await connection.commit();
    return { username, password, displayName: [requests[0].first_name,requests[0].last_name].filter(Boolean).join(' ') || 'Người dùng' };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}

export async function createMemberAccountForTelegram({ username, password, telegramId, createdBy }) {
  const normalizedUsername = String(username ?? '').trim();
  if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(normalizedUsername)) throw new Error('Tên đăng nhập phải có 3–32 ký tự gồm chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.');
  if (String(password ?? '').length < 8 || String(password ?? '').length > 128) throw new Error('Mật khẩu phải có từ 8 đến 128 ký tự.');
  const id = String(telegramId);
  const salt = randomBytes(16).toString('hex');
  const hash = await passwordParts(password, salt);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [requests] = await connection.execute("SELECT telegram_user_id FROM member_access_requests WHERE telegram_user_id=? AND status='PENDING' FOR UPDATE",[id]);
    if (!requests[0]) throw new Error('Yêu cầu này không còn chờ cấp quyền. Hãy tải lại danh sách.');
    const [insert] = await connection.execute(
      "INSERT INTO member_accounts(username,password_salt,password_hash,allowed_telegram_username,telegram_user_id,created_by) VALUES(?,?,?,NULL,?,?)",
      [normalizedUsername,salt,hash,id,String(createdBy)]
    );
    // Creating a member never establishes a session. Only a successful sign-in does.
    await connection.execute("UPDATE member_access_requests SET status='APPROVED',processed_by=?,processed_at=CURRENT_TIMESTAMP WHERE telegram_user_id=? AND status='PENDING'",[String(createdBy),id]);
    await connection.execute(
      "INSERT INTO admin_audit_logs(admin_telegram_id,action,entity_type,entity_id,new_data) VALUES(?,?,?,?,?)",
      [String(createdBy),'CREATE_AND_AUTHORIZE_MEMBER','member_account',insert.insertId,JSON.stringify({username:normalizedUsername,telegram_user_id:id})]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}

export async function getMemberAccessRequest(telegramId) {
  const [rows] = await pool.execute(
    "SELECT telegram_user_id,telegram_username,first_name,last_name,created_at FROM member_access_requests WHERE telegram_user_id=? AND status='PENDING' LIMIT 1",
    [String(telegramId)]
  );
  return rows[0] ?? null;
}

export async function getMemberProfile(telegramId) {
  const [rows] = await pool.execute(
    `SELECT a.id,a.username,a.is_active,a.created_at,a.updated_at,a.telegram_user_id,
      u.first_name,u.last_name,u.username AS telegram_username
     FROM member_accounts a
     LEFT JOIN bot_users u ON u.telegram_id=a.telegram_user_id
     WHERE a.telegram_user_id=? AND a.is_active=1 LIMIT 1`,
    [String(telegramId)]
  );
  return rows[0] ?? null;
}

export async function listMemberAccessHistory(telegramId, limit=20) {
  const [rows] = await pool.execute(
    `SELECT l.event_type,l.created_at
     FROM member_account_access_logs l
     JOIN member_accounts a ON a.id=l.account_id
     WHERE a.telegram_user_id=? AND l.telegram_user_id=?
     ORDER BY l.id DESC LIMIT ?`,
    [String(telegramId),String(telegramId),Math.min(50,Math.max(1,Number(limit)||20))]
  );
  return rows;
}

export async function endMemberSession(telegramId) {
  const [rows] = await pool.execute('SELECT id FROM member_accounts WHERE telegram_user_id=? AND is_active=1 LIMIT 1',[String(telegramId)]);
  if (!rows[0]) return false;
  await pool.execute('UPDATE member_account_sessions SET revoked_at=CURRENT_TIMESTAMP WHERE account_id=? AND telegram_user_id=? AND revoked_at IS NULL',[rows[0].id,String(telegramId)]);
  await pool.execute('DELETE FROM support_sessions WHERE account_id=? AND chat_id=?',[rows[0].id,String(telegramId)]);
  await pool.execute("INSERT INTO member_account_access_logs(account_id,telegram_user_id,event_type) VALUES(?,?, 'LOGOUT')",[rows[0].id,String(telegramId)]);
  return true;
}

export async function resetMemberPassword(username, adminId, retryChat=null) {
  const password = randomBytes(18).toString('base64url');
  const salt = randomBytes(16).toString('hex');
  const hash = await passwordParts(password,salt);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute('SELECT id,telegram_user_id FROM member_accounts WHERE username=? LIMIT 1 FOR UPDATE',[String(username)]);
    if (!rows[0]) throw new Error('Không tìm thấy tài khoản Member.');
    if (!rows[0].telegram_user_id) throw new Error('Tài khoản chưa liên kết Telegram ID nên không thể gửi mật khẩu mới.');
    if(retryChat!==null){
      if(String(rows[0].telegram_user_id)!==String(retryChat))throw Error('Liên kết Telegram đã thay đổi.');
      await reserveWebDelivery(connection,retryChat,adminId,true);
    }else await pauseGuest(connection,rows[0].telegram_user_id);
    await connection.execute('DELETE FROM support_sessions WHERE account_id=?',[rows[0].id]);
    await connection.execute('UPDATE member_accounts SET password_salt=?,password_hash=? WHERE id=?',[salt,hash,rows[0].id]);
    await connection.execute('UPDATE member_account_sessions SET revoked_at=CURRENT_TIMESTAMP WHERE account_id=? AND revoked_at IS NULL',[rows[0].id]);
    await connection.execute(
      "INSERT INTO admin_audit_logs(admin_telegram_id,action,entity_type,entity_id,new_data) VALUES(?,?,?,?,?)",
      [String(adminId),'RESET_MEMBER_PASSWORD','member_account',rows[0].id,JSON.stringify({username:String(username)})]
    );
    await connection.commit();
    return {password,telegramId:String(rows[0].telegram_user_id)};
  } catch(error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
