import express from 'express';
import { fileURLToPath } from 'node:url';
import { login, logout, authenticate } from './auth.js';
import { HttpError, check, id } from './validation.js';
import * as catalog from './services/catalog.js';
import * as orders from './services/orders.js';
import * as picking from './services/picking.js';
import * as analytics from './services/analytics.js';

export const app = express();
app.disable('x-powered-by');
app.use((req,res,next) => {
  res.set({
    'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'strict-origin-when-cross-origin',
    'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' http: https: data:; frame-ancestors 'none'; object-src 'none'; base-uri 'self'"
  });
  next();
});
app.use(express.json({limit:'256kb'}));
const api = express.Router();
app.use('/api',api);
api.use((req,res,next) => {
  res.set('Cache-Control','no-store');
  req.body ??= {};
  check(typeof req.body === 'object' && !Array.isArray(req.body), '请求正文必须为 JSON 对象');
  next();
});
const handler = (work, status=200) => async (req,res) => {
  const data = await work(req);
  res.status(status).json({ code:status, message:'success', data });
};
const get = (path, work) => api.get(path,handler(work));
const post = (path, work, status) => api.post(path,handler(work,status));
post('/auth/login',login);
api.use(authenticate);
post('/auth/logout',logout);
get('/auth/me',req => req.user);
get('/categories',req => catalog.categories(req.query));
post('/categories',req => catalog.saveCategory(req),201);
api.put('/categories/:id',handler(req => catalog.saveCategory(req,id(req.params.id))));
get('/products',req => catalog.products(req.query));
get('/products/:id',req => catalog.productDetail(id(req.params.id)));
post('/products',req => catalog.saveProduct(req),201);
api.put('/products/:id',handler(req => catalog.saveProduct(req,id(req.params.id))));
api.patch('/products/:id/status',handler(req => catalog.productStatus(req,id(req.params.id))));
api.delete('/products/:id',handler(req => catalog.productStatus(req,id(req.params.id),true)));
get('/warehouses',catalog.warehouses);
get('/warehouses/:id/layout',req => catalog.layout(id(req.params.id)));
get('/locations',req => catalog.locations(req.query));
get('/locations/:id',req => catalog.location(id(req.params.id)));
get('/locations/:id/inventory',req => catalog.locationInventory(id(req.params.id)));
get('/inventory',req => catalog.inventory(req.query));
get('/inventory/summary',req => catalog.products(req.query));
get('/inventory/transactions',req => catalog.ledger(req.query));
get('/inventory/alerts',req => catalog.products(req.query,true));
post('/inventory/adjustments',catalog.adjust,201);
get('/logs',req => catalog.logs(req.query));
for (const kind of ['inbound','outbound']) {
  const resource = '/' + kind + '-orders';
  get(resource,req => orders.orderList(kind,req.query));
  get(resource+'/:id',req => orders.orderDetail(kind,id(req.params.id)));
  post(resource,req => orders.createOrder(kind,req),201);
  const actions = kind === 'inbound' ? ['submit','receive','putaway','cancel'] :
    ['submit','cancel','start-picking','confirm-picking','ship'];
  const act = kind === 'inbound' ? orders.inboundAction : orders.outboundAction;
  for (const action of actions) post(resource+'/:id/'+action,req => act(id(req.params.id),action,req));
}
get('/picking/tasks',req => picking.tasks(req.query));
get('/picking/:taskId/route',req => picking.taskRoute(id(req.params.taskId)));
post('/picking/:taskId/plan-route',req => picking.calculate(id(req.params.taskId),req.user.id));
post('/picking/:taskId/complete-location',req => picking.completeLocation(id(req.params.taskId),id(req.body.location_id),req.user.id));
get('/dashboard/summary',analytics.summary);
get('/dashboard/inbound-outbound-trend',req => analytics.trend(req.query));
get('/dashboard/inventory-distribution',analytics.distribution);
get('/dashboard/recent-activities',analytics.recent);
get('/analytics/inventory',analytics.inventoryAnalysis);
get('/analytics/warehouse-utilization',analytics.utilization);
get('/analytics/operations',req => analytics.operations(req.query));
api.use((req,res,next) => next(new HttpError(404,'接口不存在')));

app.get('/vendor/echarts.min.js',(req,res) =>
  res.sendFile(fileURLToPath(new URL('../../node_modules/echarts/dist/echarts.min.js',import.meta.url))));
app.use(express.static(fileURLToPath(new URL('../../frontend/',import.meta.url))));
app.use((req,res) => res.status(404).json({ code:404, message:'页面不存在', data:null }));
app.use((error,req,res,next) => {
  if (res.headersSent) return next(error);
  let { status, message, details = null } = error;
  if (error.code === 'ER_DUP_ENTRY') [status,message] = [409,'SKU 编码或名称已存在'];
  if (error.type === 'entity.parse.failed') [status,message] = [400,'请求 JSON 格式无效'];
  if (error.type === 'entity.too.large') [status,message] = [413,'请求数据过大'];
  if (['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(error.code)) [status,message] = [503,'资源繁忙，请稍后重试'];
  if (![400,401,403,404,409,413,422,429,503].includes(status)) {
    console.error('Request failed',req.method,req.path,error.code || error.name,
      process.env.NODE_ENV === 'development' ? error.stack : '');
    [status,message,details] = [500,'系统服务异常，请检查后端及数据库状态',null];
  }
  res.status(status).json({code:status,message,data:details});
});
