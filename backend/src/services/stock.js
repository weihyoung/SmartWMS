import { one, rows } from '../config.js';
import { check, required } from '../validation.js';
import { number } from './common.js';

export async function activeProduct(db, productId) {
  const product = required(await one(db, 'SELECT id,sku_code,name,status FROM products WHERE id=?', [productId]), '商品不存在');
  check(product.status === 1, product.sku_code + ' 已停用', 409);
  return product;
}
export async function assertCapacity(db, warehouseId, changes) {
  for (const [locationId, increase] of changes) {
    const location = required(await one(db, `SELECT l.location_code,l.status,l.capacity,
      (SELECT COALESCE(SUM(quantity),0) FROM inventory WHERE location_id=l.id) used
      FROM locations l JOIN racks r ON r.id=l.rack_id JOIN zones z ON z.id=r.zone_id
      WHERE l.id=? AND z.warehouse_id=?`, [locationId, warehouseId]), '货位不存在或不属于主仓');
    check(location.status === 'ACTIVE', location.location_code + ' 已停用', 409);
    check(Number(location.used) + increase <= location.capacity,
      location.location_code + ' 剩余容量不足', 409, {
        location: location.location_code, remaining: location.capacity - Number(location.used), requested: increase
      });
  }
}
// Callers hold the warehouse row lock until stock, ledger and business state all commit.
export async function changeStock(db, { productId, locationId, actual = 0, reserved = 0, type, reference, actor }) {
  const current = await one(db, 'SELECT quantity,reserved_quantity FROM inventory WHERE product_id=? AND location_id=? FOR UPDATE', [productId, locationId]);
  const before = current?.quantity ?? 0, beforeReserved = current?.reserved_quantity ?? 0;
  const after = before + actual, afterReserved = beforeReserved + reserved;
  check(after >= 0 && afterReserved >= 0 && afterReserved <= after, '库存不足或本次调整会占用已预占库存', 409);
  if (!actual && !reserved) return { quantity: after, reserved_quantity: afterReserved };
  await rows(db, `INSERT INTO inventory(product_id,location_id,quantity,reserved_quantity) VALUES (?,?,?,?)
    ON DUPLICATE KEY UPDATE quantity=?,reserved_quantity=?`,
    [productId, locationId, after, afterReserved, after, afterReserved]);
  await rows(db, `INSERT INTO inventory_transactions
    (transaction_no,product_id,location_id,transaction_type,reference_order_no,before_quantity,
     change_quantity,after_quantity,before_reserved,after_reserved,operator_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [number('TX'), productId, locationId, type, reference, before, actual, after, beforeReserved, afterReserved, actor]);
  return { quantity: after, reserved_quantity: afterReserved };
}
