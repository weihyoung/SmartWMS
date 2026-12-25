import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';

process.env.DB_NAME=process.env.SMARTWMS_TEST_DB||'smart_wms_test';
assert.match(process.env.DB_NAME,/^smart_wms_test(?:_[a-zA-Z0-9_]+)?$/,'测试账号只能写入 smart_wms_test 系列数据库');
execFileSync(process.execPath,['database/init.js'],{stdio:'inherit'});
const { app }=await import('../backend/src/app.js');
const { pool,one }=await import('../backend/src/config.js');
const server=app.listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port+'/api';
const suffix=randomUUID().slice(0,8).toUpperCase();
let token;
async function request(path,method='GET',body,expected=200,key) {
  const response=await fetch(base+path,{
    method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(key?{'Idempotency-Key':key}:{}),'Content-Type':'application/json'},
    body:body===undefined?undefined:JSON.stringify(body)
  });
  const payload=await response.json();
  if(expected!==null)assert.equal(response.status,expected,path+' '+JSON.stringify(payload));
  return expected===null?payload:payload.data;
}
const get=path=>request(path);
const post=(path,body={},expected=200,key)=>request(path,'POST',body,expected,key);
try {
  await request('/products','GET',undefined,401);
  await post('/auth/login',{username:'admin',password:'incorrect'},401);
  token=(await post('/auth/login',{username:'admin',password:'SmartWMS@2026'})).token;
  assert.equal((await get('/auth/me')).username,'admin');
  const warehouse=(await get('/warehouses'))[0];
  const layout=await get('/warehouses/'+warehouse.id+'/layout');
  const [a,b]=layout.locations.filter(slot=>slot.capacity-Number(slot.quantity)>=14);
  const dashboard=await get('/dashboard/summary');
  const p={sku_code:'IT-A-'+suffix,name:'验收测试商品 A',category_id:1,safety_stock:20,unit:'件'};
  const product=await post('/products',p,201,'product-'+suffix);
  assert.deepEqual(await post('/products',p,201,'product-'+suffix),product);
  await post('/products',{...p,name:'different'},409,'product-'+suffix);
  await post('/products',p,409);
  const second=await post('/products',{...p,sku_code:'IT-B-'+suffix,name:'验收测试商品 B'},201);
  await request('/products/'+second.id,'PUT',{...p,sku_code:'IT-B-'+suffix,name:'更新后的商品 B'});
  assert.equal((await get('/products?q='+suffix)).total,2);
  assert.equal((await get('/products?q=更新后的')).items.some(row=>row.id===second.id),true);
  assert.equal((await get('/products?status=1&category_id=1&limit=3')).items.length,3);
  console.log('PASS 商品唯一性、编辑、模糊查询、分类筛选、分页及创建幂等');

  const input={source_type:'PURCHASE',supplier_name:'验收商',expected_date:'2026-12-25',items:[
    {product_id:product.id,quantity:10,target_location_id:a.id},
    {product_id:second.id,quantity:7,target_location_id:b.id}
  ]};
  const inbound=await post('/inbound-orders',input,201);
  const inPath='/inbound-orders/'+inbound.id;
  await post(inPath+'/submit');
  const receipt=(await get(inPath)).items.map((item,i)=>({id:item.id,received_quantity:i?6:9}));
  await post(inPath+'/receive',{items:receipt});
  assert.equal(Number((await get('/products/'+product.id)).quantity),0);
  const putaway=await Promise.all([post(inPath+'/putaway',{},null),post(inPath+'/putaway',{},null)]);
  assert.deepEqual(putaway.map(result=>result.code).sort(),[200,409]);
  assert.equal(Number((await get('/products/'+product.id)).quantity),9);
  assert.equal(Number((await get('/products/'+second.id)).quantity),6);
  const ledgerIn=await get('/inventory/transactions?q='+inbound.order_no);
  assert.equal(ledgerIn.total,2);
  assert.equal((await get('/dashboard/summary')).today.inbound,dashboard.today.inbound+15);
  console.log('PASS A 两 SKU 验收、未上架零入账、并发上架只执行一次、流水和工作台更新');

  const orderInput={source_type:'SALES',customer_name:'验收客户',items:[
    {product_id:second.id,quantity:2},{product_id:product.id,quantity:4}
  ]};
  const outbound=await post('/outbound-orders',orderInput,201);
  const outPath='/outbound-orders/'+outbound.id;
  const taskId=(await post(outPath+'/submit')).task_id;
  const reserved=await get('/products/'+product.id);
  assert.equal(Number(reserved.quantity),9);
  assert.equal(Number(reserved.reserved_quantity),4);
  assert.equal(Number(reserved.available),5);

  const exception=await post('/outbound-orders',{...orderInput,items:[
    {product_id:second.id,quantity:1},{product_id:product.id,quantity:6}
  ]},201);
  const shortage=await post('/outbound-orders/'+exception.id+'/submit',{},null);
  assert.equal(shortage.code,409);
  assert.equal(shortage.data[0].available,5);
  assert.equal(Number((await get('/products/'+second.id)).reserved_quantity),2);
  await post('/outbound-orders/'+exception.id+'/cancel');
  const picking='/picking/'+taskId;
  const route=await post(picking+'/plan-route');
  assert.equal(route.stops.length,2);
  assert.equal(route.path[0].id,route.path.at(-1).id);
  assert.ok(route.optimizedDistance<=route.baselineDistance);
  const edges=new Set(layout.edges.filter(edge=>edge.is_walkable).map(edge=>[edge.from_node_id,edge.to_node_id].sort((x,y)=>x-y).join(',')));
  assert.ok(route.path.every((node,i)=>!i||edges.has([node.id,route.path[i-1].id].sort((x,y)=>x-y).join(','))));
  assert.deepEqual((await get(picking+'/route')).route,route);
  await post(outPath+'/start-picking');
  await post(outPath+'/cancel',{},409);
  await post(outPath+'/confirm-picking',{},409);
  for(const stop of route.stops)await post(picking+'/complete-location',{location_id:stop.location_id});
  await post(outPath+'/confirm-picking');
  assert.equal(Number((await get('/products/'+product.id)).quantity),9);
  const shipped=await Promise.all([post(outPath+'/ship',{},null),post(outPath+'/ship',{},null)]);
  assert.deepEqual(shipped.map(result=>result.code).sort(),[200,409]);
  assert.equal(Number((await get('/products/'+product.id)).quantity),5);
  assert.equal(Number((await get('/products/'+product.id)).reserved_quantity),0);
  assert.equal((await get('/dashboard/summary')).today.outbound,dashboard.today.outbound+6);
  console.log('PASS B 预占、缺货回滚、真实图路径、逐货位确认、并发发运只扣一次');

  const cancel=await post('/outbound-orders',orderInput,201);
  await post('/outbound-orders/'+cancel.id+'/submit');
  await post('/outbound-orders/'+cancel.id+'/cancel');
  assert.equal(Number((await get('/products/'+product.id)).reserved_quantity),0);
  assert.equal((await get('/inventory/transactions?type=RELEASE&q='+cancel.order_no)).total,2);
  console.log('PASS C 取消待拣货单并释放预占');

  const slot=await get('/locations/'+a.id);
  const slotInventory=await get('/locations/'+a.id+'/inventory');
  assert.equal(slot.id,a.id);
  assert.equal(slotInventory.find(row=>row.product_id===product.id).quantity,5);
  assert.equal((await get('/products/'+product.id)).positions[0].location_id,a.id);
  console.log('PASS D 货位数据与商品详情相互关联');

  const before=await get('/dashboard/summary');
  const adjustment={product_id:product.id,location_id:a.id,change_quantity:2,reason:'联调盘点'};
  const adjusted=await post('/inventory/adjustments',adjustment,201,'adjust-'+suffix);
  assert.deepEqual(await post('/inventory/adjustments',adjustment,201,'adjust-'+suffix),adjusted);
  await post('/inventory/adjustments',{...adjustment,change_quantity:a.capacity},409);
  await post('/inventory/adjustments',{...adjustment,change_quantity:-100},409);
  assert.equal((await get('/dashboard/summary')).quantity,before.quantity+2);
  assert.equal((await get('/inventory/transactions?q='+adjusted.reference_order_no)).total,1);
  assert.equal((await get('/logs?module=inventory&q='+adjusted.reference_order_no)).total,1);
  assert.equal((await get('/inventory/alerts?q='+p.sku_code)).total,1);
  assert.equal(Number((await get('/inventory/summary?q='+p.sku_code)).items[0].available),7);
  await request('/products/'+second.id+'/status','PATCH',{status:0});
  assert.equal((await get('/products/'+second.id)).status,0);
  assert.equal((await request('/products/'+product.id,'DELETE')).deleted,false);
  console.log('PASS E 库存调整、超容量及负库存拦截、幂等、审计、库存预警');

  assert.equal(Number((await one(pool,'SELECT SUM(quantity) qty FROM inventory WHERE product_id=?',[product.id])).qty),7);
  assert.equal((await one(pool,`SELECT COUNT(*) count FROM locations l JOIN
    (SELECT location_id,SUM(quantity) quantity FROM inventory GROUP BY location_id) i ON i.location_id=l.id
    WHERE i.quantity>l.capacity`)).count,0);
  assert.equal((await one(pool,`SELECT COUNT(*) count FROM inventory i LEFT JOIN (
    SELECT p.product_id,p.location_id,SUM(p.required_quantity) quantity
    FROM picking_task_items p JOIN picking_tasks t ON p.picking_task_id=t.id
    JOIN outbound_orders o ON t.outbound_order_id=o.id
    WHERE o.status IN ('PENDING_PICKING','PICKING','PENDING_SHIPMENT')
    GROUP BY p.product_id,p.location_id
  ) outstanding ON outstanding.product_id=i.product_id AND outstanding.location_id=i.location_id
  WHERE i.reserved_quantity<>COALESCE(outstanding.quantity,0)`)).count,0);
  assert.equal((await get('/outbound-orders/'+outbound.id)).status,'COMPLETED');
  assert.equal(Number((await get('/products/'+product.id)).quantity),7);
  for(const path of ['/locations?q=A01&limit=10','/inbound-orders?status=COMPLETED','/outbound-orders?status=COMPLETED',
    '/picking/tasks?status=COMPLETED','/dashboard/inventory-distribution','/dashboard/recent-activities',
    '/analytics/inventory','/analytics/warehouse-utilization','/analytics/operations?days=28'])await get(path);
  await post('/auth/logout');
  await request('/auth/me','GET',undefined,401);
  console.log('PASS F 持久化重读、数据库交叉核对和登出会话撤销');
} finally {
  await new Promise(resolve=>server.close(resolve));
  await pool.end();
}
