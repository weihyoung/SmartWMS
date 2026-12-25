import { pool, rows, one, transaction } from '../config.js';
import { check, required, choice } from '../validation.js';
import { paginate, filters, search } from '../query.js';
import { log, jsonValue } from './common.js';
import { planRoute } from '../algorithms/routePlanner.js';

const statuses = ['PENDING','IN_PROGRESS','COMPLETED','CANCELLED'];
const taskSql = `SELECT t.*,o.order_no,o.total_quantity,o.customer_name,o.status order_status,
  (SELECT COUNT(DISTINCT product_id) FROM outbound_order_items WHERE outbound_order_id=o.id) sku_count,
  (SELECT COUNT(DISTINCT location_id) FROM picking_task_items WHERE picking_task_id=t.id) stop_count,
  (SELECT COALESCE(SUM(picked_quantity),0) FROM picking_task_items WHERE picking_task_id=t.id) picked
  FROM picking_tasks t JOIN outbound_orders o ON o.id=t.outbound_order_id`;
export function tasks(query) {
  const f = filters();
  search(query.q, f, 'o.order_no','o.customer_name');
  if (query.status === 'OPEN') f.add("t.status IN ('PENDING','IN_PROGRESS')");
  else if (query.status) f.add('t.status=?', choice(query.status, statuses, '任务状态'));
  return paginate(query, taskSql.replace('t.*,', `t.id,t.outbound_order_id,t.status,t.created_at,t.completed_at,t.warehouse_id,
    t.total_distance,t.optimized_distance,`) + f.sql, f.params);
}
async function items(db, taskId) {
  return rows(db, `SELECT i.*,l.node_id,l.location_code,l.x,l.y,p.sku_code,p.name product_name
    FROM picking_task_items i JOIN locations l ON l.id=i.location_id JOIN products p ON p.id=i.product_id
    WHERE i.picking_task_id=? ORDER BY i.id`, [taskId]);
}
export async function taskRoute(taskId) {
  const task = required(await one(pool, taskSql + ' WHERE t.id=?', [taskId]), '拣货任务不存在');
  const { route_json: route, ...info } = task;
  return { ...info, route: jsonValue(route), items: await items(pool, taskId) };
}
export function calculate(taskId, actor) {
  return transaction(async db => {
    const task = required(await one(db, 'SELECT * FROM picking_tasks WHERE id=? FOR UPDATE', [taskId]), '拣货任务不存在');
    check(['PENDING','IN_PROGRESS'].includes(task.status), '当前任务不可规划路线', 409);
    const stops = await items(db, taskId);
    const nodes = await rows(db, 'SELECT * FROM warehouse_nodes WHERE warehouse_id=?', [task.warehouse_id]);
    const edges = await rows(db, 'SELECT * FROM warehouse_edges WHERE warehouse_id=?', [task.warehouse_id]);
    const route = planRoute({ nodes, edges, startNode: task.start_node_id, endNode: task.end_node_id,
      stops: stops.map(({location_id,location_code,node_id,x,y}) => ({location_id,location_code,node_id,x,y})) });
    await rows(db, 'UPDATE picking_tasks SET total_distance=?,optimized_distance=?,route_json=? WHERE id=?',
      [route.baselineDistance, route.optimizedDistance, JSON.stringify(route), taskId]);
    for (const stop of route.stops) {
      await rows(db, 'UPDATE picking_task_items SET sequence_number=? WHERE picking_task_id=? AND location_id=?',
        [stop.sequence, taskId, stop.location_id]);
    }
    await log(db, actor, 'picking', 'PLAN_ROUTE', taskId, '规划 ' + route.stops.length + ' 个货位，路径距离 ' + route.optimizedDistance + ' 米');
    return route;
  });
}
export function completeLocation(taskId, locationId, actor) {
  return transaction(async db => {
    const task = required(await one(db, 'SELECT * FROM picking_tasks WHERE id=? FOR UPDATE', [taskId]), '拣货任务不存在');
    check(task.status === 'IN_PROGRESS', '请先开始拣货', 409);
    const item = required(await one(db, 'SELECT status FROM picking_task_items WHERE picking_task_id=? AND location_id=? LIMIT 1',
      [taskId, locationId]), '该货位不在任务中');
    if (item.status !== 'COMPLETED') {
      await rows(db, "UPDATE picking_task_items SET picked_quantity=required_quantity,status='COMPLETED' WHERE picking_task_id=? AND location_id=?", [taskId, locationId]);
      await log(db, actor, 'picking', 'COMPLETE_LOCATION', taskId, '完成货位 ' + locationId + ' 的拣货');
    }
    return { location_id: locationId, status: 'COMPLETED' };
  });
}
