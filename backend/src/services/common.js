import { randomUUID, createHash } from 'node:crypto';
import { one, rows, transaction } from '../config.js';
import { check, required } from '../validation.js';

export const number = prefix => prefix + '-' + randomUUID().toUpperCase();
// MariaDB 将 JSON 列作为字符串返回，MySQL 8 则已自动解析为对象，这里统一兼容两种驱动返回值。
export const jsonValue = value => typeof value === 'string' ? JSON.parse(value) : value;
export function log(db, actor, module, operation, reference, description) {
  return rows(db, 'INSERT INTO operation_logs(user_id,module,operation_type,reference_id,description) VALUES (?,?,?,?,?)',
    [actor, module, operation, String(reference), description]);
}
export async function mainWarehouse(db, lock = false) {
  return required(await one(db, 'SELECT * FROM warehouses WHERE status=1 ORDER BY id LIMIT 1' + (lock ? ' FOR UPDATE' : '')), '主仓未配置');
}
export function writeOnce(req, scope, work) {
  const key = req.get('Idempotency-Key');
  if (key !== undefined) check(/^[\w.-]{1,80}$/.test(key), '幂等键格式无效');
  return transaction(async db => {
    if (!key) return work(db);
    const hash = createHash('sha256').update(JSON.stringify(req.body ?? {})).digest('hex');
    const params = [req.user.id, scope, key];
    await rows(db, 'INSERT INTO idempotency_keys(user_id,scope,request_key,payload_hash) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE request_key=request_key',
      [...params, hash]);
    const entry = await one(db, 'SELECT payload_hash,response_json FROM idempotency_keys WHERE user_id=? AND scope=? AND request_key=? FOR UPDATE', params);
    check(entry.payload_hash === hash, '相同幂等键已用于其他请求', 409);
    if (entry.response_json !== null) return jsonValue(entry.response_json);
    const result = await work(db);
    await rows(db, 'UPDATE idempotency_keys SET response_json=? WHERE user_id=? AND scope=? AND request_key=?',
      [JSON.stringify(result), ...params]);
    return result;
  });
}
