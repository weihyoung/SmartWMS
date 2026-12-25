import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { one, rows, pool } from './config.js';
import { check, str } from './validation.js';

const ttl = 8 * 60 * 60;
const attempts = new Map();
const dummyHash = '$2b$12$eD8.biCWbDKo9S2Vj37J7.TaUXnTuyy4mxGuzKxNFogb71AI01VkG';
function secret() {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) throw new Error('请设置至少 32 字符的 JWT_SECRET');
  return value;
}
export function verifyConfig() { secret(); }
export async function login(req) {
  const username = str(req.body.username, '用户名', 50);
  const password = req.body.password;
  check(typeof password === 'string' && password.length && Buffer.byteLength(password) <= 72, '密码长度无效');
  const now = Date.now();
  for (const [key, attempt] of attempts) if (attempt.until <= now) attempts.delete(key);
  const key = req.ip;
  const attempt = attempts.get(key) ?? { count:0, until:now+60000 };
  check(attempt.count < 10, '登录尝试过多，请稍后重试', 429);
  attempt.count++;
  attempts.set(key, attempt);
  const user = await one(pool, 'SELECT id,username,real_name,role,status,password_hash FROM users WHERE username=?', [username]);
  const valid = await bcrypt.compare(password, user?.password_hash || dummyHash);
  check(valid && user?.status === 1, '用户名或密码错误', 401);
  attempts.delete(key);
  const session = randomUUID();
  await rows(pool, 'DELETE FROM sessions WHERE expires_at<=UTC_TIMESTAMP()');
  await rows(pool, 'INSERT INTO sessions(id,user_id,expires_at) VALUES (?,?,TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP()))', [session,user.id,ttl]);
  const token = jwt.sign({ sid:session }, secret(), { subject:String(user.id), algorithm:'HS256', issuer:'smart-wms', expiresIn:ttl });
  return { token, user:{ id:user.id, username:user.username, real_name:user.real_name, role:user.role } };
}
export async function authenticate(req, res, next) {
  const value = req.get('Authorization') || '';
  check(value.startsWith('Bearer '), '请先登录', 401);
  let payload;
  try { payload = jwt.verify(value.slice(7), secret(), { algorithms:['HS256'], issuer:'smart-wms' }); }
  catch { check(false, '会话已过期，请重新登录', 401); }
  const user = await one(pool, `SELECT u.id,u.username,u.real_name,u.role FROM users u JOIN sessions s ON s.user_id=u.id
    WHERE s.id=? AND u.id=? AND u.status=1 AND s.expires_at>UTC_TIMESTAMP()`, [payload.sid,payload.sub]);
  check(user, '会话已结束，请重新登录', 401);
  req.user = user;
  req.sessionId = payload.sid;
  next();
}
export async function logout(req) {
  await rows(pool, 'DELETE FROM sessions WHERE id=? AND user_id=?', [req.sessionId, req.user.id]);
  return null;
}
