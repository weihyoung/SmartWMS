export const session = {
  get token() { return sessionStorage.getItem('smartwms.session'); },
  set token(value) {
    if (value) sessionStorage.setItem('smartwms.session',value);
    else sessionStorage.removeItem('smartwms.session');
  }
};
export async function api(path, { method='GET', body, key, signal } = {}) {
  const headers = { Accept:'application/json' };
  if (session.token) headers.Authorization = 'Bearer ' + session.token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (key) headers['Idempotency-Key'] = key;
  let response;
  try { response = await fetch('/api' + path,{ method,headers,signal,body:body === undefined ? undefined : JSON.stringify(body) }); }
  catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('无法连接服务，请检查网络后重试');
  }
  const result = await response.json().catch(() => ({message:'服务响应异常'}));
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login') {
      session.token = null;
      window.dispatchEvent(new Event('wms:expired'));
    }
    const details = Array.isArray(result.data) ? '\n' + result.data.map(item =>
      item.sku + ' ' + item.name + '，可用 ' + item.available + ' / 需要 ' + item.required).join('\n') : '';
    throw new Error((result.message || '请求失败') + details);
  }
  return result.data;
}
export const post = (path,body={},key) => api(path,{method:'POST',body,key});
export async function all(path, params={}) {
  const items = [];
  for (let page=1;;page++) {
    const result = await api(path + '?' + new URLSearchParams({ ...params, page, limit:100 }));
    items.push(...result.items);
    if (items.length >= result.total || !result.items.length) return items;
  }
}
