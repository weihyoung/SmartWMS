import { rows, one, pool } from './config.js';
import { int, str } from './validation.js';
export function filters() {
  const clauses = [], params = [];
  return {
    add(sql, ...values) { clauses.push(sql); params.push(...values); },
    get sql() { return clauses.length ? ' WHERE ' + clauses.join(' AND ') : ''; },
    params
  };
}
export function search(value, target, ...columns) {
  const q = str(value, '搜索词', 100, true);
  if (!q) return;
  const pattern = '%' + q.replace(/[!%_]/g, match => '!' + match) + '%';
  target.add('(' + columns.map(c => c + " LIKE ? ESCAPE '!'").join(' OR ') + ')',
    ...columns.map(() => pattern));
}
export async function paginate(query, sql, params = [], order = 'id DESC') {
  const page = int(query.page ?? 1, '页码', 1, 100000);
  const limit = int(query.limit ?? 20, '每页条数', 1, 100);
  const { total } = await one(pool, 'SELECT COUNT(*) total FROM (' + sql + ') counted', params);
  const items = await rows(pool, sql + ' ORDER BY ' + order + ' LIMIT ? OFFSET ?',
    [...params, limit, (page - 1) * limit]);
  return { items, total, page, limit };
}
