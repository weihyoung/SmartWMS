export class HttpError extends Error {
  constructor(status, message, details = null) {
    super(message);
    Object.assign(this, { status, details });
  }
}
export function check(condition, message, status = 400, details = null) {
  if (!condition) throw new HttpError(status, message, details);
}
export function required(value, message = '记录不存在') {
  check(value, message, 404);
  return value;
}
export function str(value, label, max, optional = false) {
  check(value == null || typeof value === 'string', label + '格式无效');
  const result = (value || '').trim();
  check((optional || result.length) && result.length <= max, label + '长度无效');
  return result;
}
export function int(value, label, min = 1, max = 1000000000) {
  check(typeof value === 'number' || typeof value === 'string' && /^-?\d+$/.test(value),
    label + '必须为整数');
  const result = Number(value);
  check(Number.isSafeInteger(result) && result >= min && result <= max,
    label + '必须在 ' + min + ' 至 ' + max + ' 之间');
  return result;
}
export const id = value => int(value, 'ID', 1, Number.MAX_SAFE_INTEGER);
export function choice(value, values, label) {
  check(values.includes(value), label + '无效');
  return value;
}
export function list(value, label) {
  check(Array.isArray(value) && value.length && value.length <= 100 &&
    value.every(item => item && typeof item === 'object' && !Array.isArray(item)),
    label + '需要 1–100 条有效明细');
  return value;
}
export function date(value, label, optional = false) {
  if (!value && optional) return null;
  check(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), label + '格式无效');
  const parsed = new Date(value);
  check(value >= '1000-01-01' && Number.isFinite(parsed.valueOf()) &&
    parsed.toISOString().slice(0,10) === value, label + '无效');
  return value;
}
