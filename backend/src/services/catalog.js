import { pool, one, rows, transaction } from '../config.js';
import { check, required, choice, id, int, str } from '../validation.js';
import { filters, paginate, search } from '../query.js';
import { log, mainWarehouse, number, writeOnce } from './common.js';
import { activeProduct, assertCapacity, changeStock } from './stock.js';

const levels = ['LOW','NORMAL','OUT'];
export function levelFilter(f, level, qty, threshold) {
  if (!level) return;
  choice(level, levels, '库存状态');
  f.add({ OUT: qty + '=0', LOW: qty + '>0 AND ' + qty + '<' + threshold, NORMAL: qty + '>0 AND ' + qty + '>=' + threshold }[level]);
}
export const productSql = `SELECT p.*,c.name category_name,COALESCE(s.quantity,0) quantity,
  COALESCE(s.reserved,0) reserved_quantity,COALESCE(s.quantity-s.reserved,0) available,
  (SELECT l.location_code FROM inventory i JOIN locations l ON l.id=i.location_id
    WHERE i.product_id=p.id AND i.quantity>0 ORDER BY i.quantity DESC,l.location_code LIMIT 1) primary_location
  FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN
  (SELECT product_id,SUM(quantity) quantity,SUM(reserved_quantity) reserved FROM inventory GROUP BY product_id) s ON s.product_id=p.id`;
export function products(query, alert = false) {
  const f = filters();
  search(query.q, f, 'sku_code','name');
  if (query.category_id) f.add('category_id=?', id(query.category_id));
  if (query.status !== undefined && query.status !== '') f.add('status=?', int(query.status, '商品状态', 0, 1));
  levelFilter(f, query.level, 'available', 'safety_stock');
  if (alert) f.add('status=1 AND available<safety_stock');
  return paginate(query, 'SELECT *' + (alert ? ',safety_stock-available shortage' : '') + ' FROM (' + productSql + ') product_view' + f.sql,
    f.params, alert ? 'shortage DESC,id DESC' : 'id DESC');
}
const positionJoins = ' JOIN racks r ON r.id=l.rack_id JOIN zones z ON z.id=r.zone_id';
const stockSql = `SELECT i.*,p.sku_code,p.name product_name,p.safety_stock,c.name category_name,
  l.location_code,z.zone_code,z.name zone_name,z.id zone_id,i.quantity-i.reserved_quantity available
  FROM inventory i JOIN products p ON p.id=i.product_id JOIN categories c ON c.id=p.category_id
  JOIN locations l ON l.id=i.location_id` + positionJoins;
export async function productDetail(productId) {
  const product = required(await one(pool, productSql + ' WHERE p.id=?', [productId]), '商品不存在');
  const positions = await rows(pool, stockSql + ' WHERE i.product_id=? AND i.quantity>0 ORDER BY l.location_code', [productId]);
  const ledger = await rows(pool, `SELECT t.*,l.location_code FROM inventory_transactions t JOIN locations l ON l.id=t.location_id
    WHERE t.product_id=? ORDER BY t.id DESC LIMIT 30`, [productId]);
  const trend = await rows(pool, `SELECT DATE(created_at) day,SUM(change_quantity) net FROM inventory_transactions
    WHERE product_id=? AND change_quantity<>0 GROUP BY DATE(created_at) ORDER BY day DESC LIMIT 30`, [productId]);
  const history = {};
  for (const [key, types] of [['inbound', "'INBOUND','RETURN'"], ['outbound', "'OUTBOUND'"]]) {
    history[key] = await rows(pool, `SELECT reference_order_no,MAX(created_at) created_at,ABS(SUM(change_quantity)) quantity
      FROM inventory_transactions WHERE product_id=? AND transaction_type IN (${types})
      GROUP BY reference_order_no ORDER BY created_at DESC LIMIT 10`, [productId]);
  }
  let running = Number(product.quantity);
  for (const day of trend) {
    day.quantity = running;
    running -= Number(day.net);
  }
  return { ...product, positions, ledger, history, trend: trend.reverse() };
}
export function categories(query) {
  const f = filters();
  search(query.q, f, 'name');
  return paginate(query, `SELECT c.*,(SELECT COUNT(*) FROM products WHERE category_id=c.id) product_count FROM categories c` + f.sql, f.params);
}
export function saveCategory(req, categoryId) {
  const name = str(req.body.name, '分类名称', 100), description = str(req.body.description, '描述', 255, true);
  return transaction(async db => {
    let saved = categoryId;
    if (saved) {
      required(await one(db, 'SELECT id FROM categories WHERE id=? FOR UPDATE', [saved]), '分类不存在');
      await rows(db, 'UPDATE categories SET name=?,description=? WHERE id=?', [name, description, saved]);
    } else saved = (await rows(db, 'INSERT INTO categories(name,description) VALUES (?,?)', [name, description])).insertId;
    await log(db, req.user.id, 'products', categoryId ? 'EDIT_CATEGORY' : 'CREATE_CATEGORY', saved, name);
    return { id: saved };
  });
}
function productFields(body) {
  const picture = str(body.image_url, '图片地址', 500, true);
  if (picture) {
    let parsed;
    try { parsed = new URL(picture); } catch { check(false, '请输入有效的 HTTP 或 HTTPS 图片网址'); }
    check(['http:','https:'].includes(parsed.protocol), '请输入有效的 HTTP 或 HTTPS 图片网址');
  }
  const price = body.cost_price === '' || body.cost_price == null ? null : String(body.cost_price);
  if (price !== null) check(/^\d{1,10}(\.\d{1,2})?$/.test(price), '成本价格式错误，最多两位小数');
  return [str(body.sku_code, 'SKU', 50), str(body.name, '商品名称', 200), id(body.category_id),
    str(body.specification, '规格', 100, true), str(body.unit ?? '件', '单位', 20), picture,
    int(body.safety_stock ?? 0, '安全库存', 0), price, str(body.description, '描述', 2000, true)];
}
export function saveProduct(req, productId) {
  const values = productFields(req.body);
  const run = async db => {
    required(await one(db, 'SELECT id FROM categories WHERE id=?', [values[2]]), '分类不存在');
    let saved = productId;
    const columns = 'sku_code,name,category_id,specification,unit,image_url,safety_stock,cost_price,description'.split(',');
    if (saved) {
      required(await one(db, 'SELECT id FROM products WHERE id=? FOR UPDATE', [saved]), '商品不存在');
      await rows(db, 'UPDATE products SET ' + columns.map(col => col + '=?').join(',') + ' WHERE id=?', [...values, saved]);
    } else saved = (await rows(db, 'INSERT INTO products(' + columns.join(',') + ') VALUES (?,?,?,?,?,?,?,?,?)', values)).insertId;
    await log(db, req.user.id, 'products', productId ? 'EDIT' : 'CREATE', values[0], values[1]);
    return { id: saved };
  };
  return productId ? transaction(run) : writeOnce(req, 'create-product', run);
}
export function productStatus(req, productId, removing = false) {
  const status = removing ? 0 : int(req.body.status, '商品状态', 0, 1);
  return transaction(async db => {
    await mainWarehouse(db, true);
    const product = required(await one(db, 'SELECT * FROM products WHERE id=? FOR UPDATE', [productId]), '商品不存在');
    if (removing) {
      const related = await one(db, `SELECT EXISTS(SELECT 1 FROM inventory WHERE product_id=?)
        OR EXISTS(SELECT 1 FROM inbound_order_items WHERE product_id=?)
        OR EXISTS(SELECT 1 FROM outbound_order_items WHERE product_id=?)
        OR EXISTS(SELECT 1 FROM inventory_transactions WHERE product_id=?) related`,
        [productId,productId,productId,productId]);
      if (!related.related) {
        await rows(db, 'DELETE FROM products WHERE id=?', [productId]);
        await log(db, req.user.id, 'products', 'DELETE', product.sku_code, '删除未发生业务的商品');
        return { deleted: true };
      }
    }
    await rows(db, 'UPDATE products SET status=? WHERE id=?', [status,productId]);
    await log(db, req.user.id, 'products', status ? 'ENABLE' : 'DISABLE', product.sku_code, status ? '启用商品' : '停用商品');
    return { status, deleted: false };
  });
}
export const locationSql = `SELECT l.*,r.name rack_name,r.rack_code,z.zone_code,z.name zone_name,z.id zone_id,z.warehouse_id,
  COALESCE(s.quantity,0) quantity,COALESCE(s.reserved,0) reserved_quantity
  FROM locations l` + positionJoins + ` LEFT JOIN
  (SELECT location_id,SUM(quantity) quantity,SUM(reserved_quantity) reserved FROM inventory GROUP BY location_id) s ON s.location_id=l.id`;
export function locations(query) {
  const f = filters();
  search(query.q, f, 'l.location_code','z.name','r.rack_code');
  if (query.zone_id) f.add('z.id=?', id(query.zone_id));
  if (query.warehouse_id) f.add('z.warehouse_id=?', id(query.warehouse_id));
  return paginate(query, locationSql + f.sql, f.params, 'location_code');
}
export async function location(locationId) {
  return required(await one(pool, locationSql + ' WHERE l.id=?', [locationId]), '货位不存在');
}
export async function locationInventory(locationId) {
  await location(locationId);
  return rows(pool, stockSql + ' WHERE i.location_id=? AND i.quantity>0 ORDER BY p.sku_code', [locationId]);
}
export const warehouses = () => rows(pool, 'SELECT * FROM warehouses WHERE status=1 ORDER BY id');
export async function layout(warehouseId) {
  const warehouse = required(await one(pool, 'SELECT * FROM warehouses WHERE id=? AND status=1', [warehouseId]), '仓库不存在');
  const [zones, racks, locations, nodes, edges] = await Promise.all([
    rows(pool, 'SELECT * FROM zones WHERE warehouse_id=? ORDER BY zone_code', [warehouseId]),
    rows(pool, 'SELECT r.* FROM racks r JOIN zones z ON z.id=r.zone_id WHERE z.warehouse_id=? ORDER BY rack_code', [warehouseId]),
    rows(pool, locationSql + ' WHERE z.warehouse_id=? ORDER BY l.location_code', [warehouseId]),
    rows(pool, 'SELECT * FROM warehouse_nodes WHERE warehouse_id=? ORDER BY id', [warehouseId]),
    rows(pool, 'SELECT * FROM warehouse_edges WHERE warehouse_id=? ORDER BY id', [warehouseId])
  ]);
  return { warehouse, zones, racks, locations, nodes, edges };
}
export function inventory(query) {
  const f = filters();
  search(query.q, f, 'sku_code','product_name','location_code');
  if (query.zone_id) f.add('zone_id=?', id(query.zone_id));
  if (query.location_id) f.add('location_id=?', id(query.location_id));
  levelFilter(f, query.level, 'available','safety_stock');
  return paginate(query, 'SELECT * FROM (' + stockSql + ') stock_view' + f.sql, f.params);
}
export function adjust(req) {
  const productId = id(req.body.product_id), locationId = id(req.body.location_id);
  const actual = int(req.body.change_quantity, '调整量', -100000000, 100000000);
  check(actual !== 0, '调整量不能为零');
  const reason = str(req.body.reason, '调整原因', 350);
  return writeOnce(req, 'inventory-adjustment', async db => {
    const warehouse = await mainWarehouse(db, true);
    const product = await activeProduct(db, productId);
    await assertCapacity(db, warehouse.id, new Map([[locationId, actual]]));
    const reference = number('ADJ');
    const result = await changeStock(db, { productId, locationId, actual, type: 'ADJUSTMENT', actor: req.user.id, reference });
    await log(db, req.user.id, 'inventory', 'ADJUST', reference, product.sku_code + ' ' + (actual > 0 ? '+' : '') + actual + ' · ' + reason);
    return { ...result, reference_order_no: reference };
  });
}
export function ledger(query) {
  const f = filters();
  search(query.q, f, 'p.sku_code','p.name','t.reference_order_no','l.location_code');
  if (query.type) f.add('t.transaction_type=?', choice(query.type, ['INBOUND','RETURN','OUTBOUND','ADJUSTMENT','RESERVE','RELEASE','OPENING'], '流水类型'));
  return paginate(query, `SELECT t.*,p.sku_code,p.name product_name,l.location_code,u.real_name operator
    FROM inventory_transactions t JOIN products p ON p.id=t.product_id JOIN locations l ON l.id=t.location_id
    JOIN users u ON u.id=t.operator_id` + f.sql, f.params);
}
export const logSql = `SELECT o.*,u.real_name operator FROM operation_logs o JOIN users u ON u.id=o.user_id`;
export function logs(query) {
  const f = filters();
  search(query.q, f, 'o.reference_id','o.description','u.real_name');
  if (query.module) f.add('o.module=?', choice(query.module, ['products','inventory','inbound','outbound','picking'], '模块'));
  return paginate(query, logSql + f.sql, f.params, 'created_at DESC,id DESC');
}
