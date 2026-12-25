import { pool, one, rows, transaction } from '../config.js';
import { check, required, choice, id, int, str, list, date } from '../validation.js';
import { filters, paginate, search } from '../query.js';
import { log, mainWarehouse, number, writeOnce } from './common.js';
import { activeProduct, assertCapacity, changeStock } from './stock.js';

export const orderStatuses = {
  inbound: ['DRAFT','PENDING_RECEIPT','PENDING_PUTAWAY','COMPLETED','CANCELLED'],
  outbound: ['DRAFT','PENDING_PICKING','PICKING','PENDING_SHIPMENT','COMPLETED','CANCELLED']
};
export function orderList(kind, query) {
  const f = filters(), inbound = kind === 'inbound';
  search(query.q, f, 'o.order_no', inbound ? 'o.supplier_name' : 'o.customer_name');
  if (query.status) f.add('o.status=?', choice(query.status, orderStatuses[kind], '单据状态'));
  return paginate(query, `SELECT o.*,u.real_name operator,
    (SELECT COUNT(DISTINCT product_id) FROM ${kind}_order_items WHERE ${kind}_order_id=o.id) sku_count,
    ${inbound ? '(SELECT SUM(planned_quantity) FROM inbound_order_items WHERE inbound_order_id=o.id)' : 'o.total_quantity'} quantity
    FROM ${kind}_orders o JOIN users u ON u.id=o.created_by` + f.sql, f.params);
}
function orderItems(db, kind, orderId) {
  return rows(db, `SELECT i.*,p.sku_code,p.name product_name,p.unit
    ${kind === 'inbound' ? ',l.location_code' : ''}
    FROM ${kind}_order_items i JOIN products p ON p.id=i.product_id
    ${kind === 'inbound' ? 'JOIN locations l ON l.id=i.target_location_id' : ''}
    WHERE i.${kind}_order_id=? ORDER BY i.id`, [orderId]);
}
export async function orderDetail(kind, orderId) {
  const order = required(await one(pool, `SELECT o.*,u.real_name operator FROM ${kind}_orders o
    JOIN users u ON u.id=o.created_by WHERE o.id=?`, [orderId]), '单据不存在');
  const items = await orderItems(pool, kind, orderId);
  const task = kind === 'outbound' ? await one(pool, 'SELECT id,status FROM picking_tasks WHERE outbound_order_id=?', [orderId]) : null;
  return { ...order, items, task };
}
export function createOrder(kind, req) {
  const body = req.body;
  const inbound = kind === 'inbound';
  const items = list(body.items, '商品明细').map(item => ({
    productId: id(item.product_id),
    quantity: int(item.quantity, '商品数量', 1, 10000000),
    locationId: inbound ? id(item.target_location_id) : null
  }));
  const actor = req.user.id;
  return writeOnce(req, 'create-' + kind, async db => {
    const warehouse = await mainWarehouse(db, true);
    const orderNo = number(inbound ? 'IN' : 'OUT');
    for (const { productId } of items) await activeProduct(db, productId);
    const remark = str(body.remark, '备注', 2000, true);
    let result;
    if (inbound) {
      const source = choice(body.source_type, ['PURCHASE','RETURN','OTHER'], '入库来源');
      await assertCapacity(db, warehouse.id, new Map(items.map(item => [item.locationId, 0])));
      result = await rows(db, `INSERT INTO inbound_orders(order_no,source_type,supplier_name,expected_date,remark,created_by)
        VALUES (?,?,?,?,?,?)`, [orderNo, source, str(body.supplier_name, '供应商', 100, true),
        date(body.expected_date, '预计到货日期', true), remark, actor]);
      for (const item of items) await rows(db, `INSERT INTO inbound_order_items
        (inbound_order_id,product_id,planned_quantity,target_location_id) VALUES (?,?,?,?)`,
        [result.insertId, item.productId, item.quantity, item.locationId]);
    } else {
      const source = choice(body.source_type ?? 'MANUAL', ['MANUAL','SALES','OTHER'], '出库来源');
      result = await rows(db, `INSERT INTO outbound_orders(order_no,source_type,customer_name,total_quantity,remark,created_by)
        VALUES (?,?,?,?,?,?)`, [orderNo, source, str(body.customer_name, '客户', 100),
        items.reduce((sum, item) => sum + item.quantity, 0), remark, actor]);
      for (const item of items) await rows(db, `INSERT INTO outbound_order_items
        (outbound_order_id,product_id,required_quantity) VALUES (?,?,?)`, [result.insertId, item.productId, item.quantity]);
    }
    await log(db, actor, kind, 'CREATE', orderNo, inbound ? '创建入库草稿' : '创建出库草稿');
    return { id: result.insertId, order_no: orderNo, status: 'DRAFT' };
  });
}
async function updateOrder(db, kind, order, status, actor, action, description) {
  await rows(db, 'UPDATE ' + kind + '_orders SET status=?, completed_at=' +
    (status === 'COMPLETED' ? 'UTC_TIMESTAMP()' : 'NULL') + ' WHERE id=?', [status, order.id]);
  await log(db, actor, kind, action.toUpperCase(), order.order_no, description);
  return { id: order.id, status };
}
const inboundRules = {
  submit: [['DRAFT'], 'PENDING_RECEIPT', '提交验收'],
  receive: [['PENDING_RECEIPT'], 'PENDING_PUTAWAY', '确认验收'],
  putaway: [['PENDING_PUTAWAY'], 'COMPLETED', '上架入账'],
  cancel: [['DRAFT','PENDING_RECEIPT','PENDING_PUTAWAY'], 'CANCELLED', '取消入库']
};
export function inboundAction(orderId, action, req) {
  const actor = req.user.id;
  return transaction(async db => {
    const warehouse = await mainWarehouse(db, true);
    const order = required(await one(db, 'SELECT * FROM inbound_orders WHERE id=? FOR UPDATE', [orderId]), '入库单不存在');
    const [states, next, description] = required(inboundRules[action]);
    check(states.includes(order.status), '当前入库状态不允许此操作', 409);
    if (action === 'receive' || action === 'putaway') {
      const items = await orderItems(db, 'inbound', orderId);
      if (action === 'receive') {
        const submitted = list(req.body.items, '验收明细');
        const received = new Map(submitted.map(item => [id(item.id), item.received_quantity]));
        check(received.size === items.length && submitted.length === items.length, '请填写全部验收明细');
        for (const item of items) item.received_quantity = int(received.get(item.id), '验收数量', 0, item.planned_quantity);
      }
      const changes = new Map();
      for (const item of items) {
        changes.set(item.target_location_id, (changes.get(item.target_location_id) || 0) + item.received_quantity);
      }
      await assertCapacity(db, warehouse.id, changes);
      for (const item of items) {
        if (action === 'receive') {
          await rows(db, 'UPDATE inbound_order_items SET received_quantity=? WHERE id=?', [item.received_quantity, item.id]);
        } else {
          await changeStock(db, { productId: item.product_id, locationId: item.target_location_id,
            actual: item.received_quantity, type: order.source_type === 'RETURN' ? 'RETURN' : 'INBOUND',
            reference: order.order_no, actor });
        }
      }
    }
    return updateOrder(db, 'inbound', order, next, actor, action, description);
  });
}
const outboundRules = {
  submit: [['DRAFT'], 'PENDING_PICKING', '提交订单并预占库存'],
  cancel: [['DRAFT','PENDING_PICKING'], 'CANCELLED', '取消出库并释放预占'],
  'start-picking': [['PENDING_PICKING'], 'PICKING', '开始拣货'],
  'confirm-picking': [['PICKING'], 'PENDING_SHIPMENT', '确认拣货完成'],
  ship: [['PENDING_SHIPMENT'], 'COMPLETED', '确认发运并扣减库存']
};
async function allocate(db, warehouse, order, actor) {
  const items = await orderItems(db, 'outbound', order.id);
  const demands = new Map();
  for (const item of items) demands.set(item.product_id, (demands.get(item.product_id) || 0) + item.required_quantity);
  const allocations = [], shortages = [];
  for (const [productId, demand] of demands) {
    const product = await activeProduct(db, productId);
    const stock = await rows(db, `SELECT i.location_id,i.quantity-i.reserved_quantity available FROM inventory i
      JOIN locations l ON l.id=i.location_id JOIN racks r ON r.id=l.rack_id JOIN zones z ON z.id=r.zone_id
      WHERE z.warehouse_id=? AND l.status='ACTIVE' AND i.product_id=? AND i.quantity>i.reserved_quantity
      ORDER BY available DESC,l.location_code`, [warehouse.id, productId]);
    const available = stock.reduce((total, item) => total + item.available, 0);
    if (available < demand) {
      shortages.push({ sku: product.sku_code, name: product.name, available, required: demand });
      continue;
    }
    let remaining = demand;
    for (const entry of stock) {
      const count = Math.min(entry.available, remaining);
      allocations.push({ productId, locationId: entry.location_id, count });
      remaining -= count;
      if (!remaining) break;
    }
  }
  check(!shortages.length, '可用库存不足', 409, shortages);
  const station = required(await one(db, "SELECT id FROM warehouse_nodes WHERE warehouse_id=? AND node_type='STATION' AND is_walkable=1 ORDER BY id LIMIT 1", [warehouse.id]), '主仓拣货起点未配置');
  const task = await rows(db, `INSERT INTO picking_tasks(outbound_order_id,warehouse_id,start_node_id,end_node_id)
    VALUES (?,?,?,?)`, [order.id, warehouse.id, station.id, station.id]);
  for (const entry of allocations) {
    await changeStock(db, { ...entry, reserved: entry.count, type: 'RESERVE', reference: order.order_no, actor });
    await rows(db, 'INSERT INTO picking_task_items(picking_task_id,product_id,location_id,required_quantity) VALUES (?,?,?,?)',
      [task.insertId, entry.productId, entry.locationId, entry.count]);
  }
  await log(db, actor, 'inventory', 'RESERVE', order.order_no, '预占 ' + order.total_quantity + ' 件，生成拣货任务');
  return task.insertId;
}
export function outboundAction(orderId, action, req) {
  const actor = req.user.id;
  return transaction(async db => {
    const warehouse = await mainWarehouse(db, true);
    const order = required(await one(db, 'SELECT * FROM outbound_orders WHERE id=? FOR UPDATE', [orderId]), '出库单不存在');
    const [states, next, description] = required(outboundRules[action]);
    check(states.includes(order.status), '当前出库状态不允许此操作', 409);
    const task = await one(db, 'SELECT * FROM picking_tasks WHERE outbound_order_id=? FOR UPDATE', [orderId]);
    let taskId = task?.id;
    if (action === 'submit') taskId = await allocate(db, warehouse, order, actor);
    if (action === 'start-picking') {
      check(task?.route_json, '请先规划拣货路线', 409);
      await rows(db, "UPDATE picking_tasks SET status='IN_PROGRESS' WHERE id=?", [task.id]);
    }
    if (action === 'confirm-picking') {
      const incomplete = await one(db, "SELECT id FROM picking_task_items WHERE picking_task_id=? AND status<>'COMPLETED' LIMIT 1", [task.id]);
      check(!incomplete, '仍有拣货点未完成', 409);
      await rows(db, "UPDATE picking_tasks SET status='COMPLETED',completed_at=UTC_TIMESTAMP() WHERE id=?", [task.id]);
    }
    if (task && (action === 'cancel' || action === 'ship')) {
      const allocations = await rows(db, 'SELECT * FROM picking_task_items WHERE picking_task_id=? ORDER BY id', [task.id]);
      for (const item of allocations) {
        await changeStock(db, { productId: item.product_id, locationId: item.location_id,
          actual: action === 'ship' ? -item.required_quantity : 0, reserved: -item.required_quantity,
          type: action === 'ship' ? 'OUTBOUND' : 'RELEASE', actor, reference: order.order_no });
      }
      if (action === 'cancel') await rows(db, "UPDATE picking_tasks SET status='CANCELLED' WHERE id=?", [task.id]);
    }
    const result = await updateOrder(db, 'outbound', order, next, actor, action, description);
    return { ...result, task_id: taskId ?? null };
  });
}
