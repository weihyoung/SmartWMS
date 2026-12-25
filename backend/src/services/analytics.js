import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import timezone from 'dayjs/plugin/timezone.js';
import { one, rows, pool } from '../config.js';
import { int } from '../validation.js';
import { productSql, locationSql, logSql } from './catalog.js';

dayjs.extend(utc);
dayjs.extend(timezone);
const zone = process.env.BUSINESS_TIMEZONE || 'Asia/Shanghai';
const utcDate = date => dayjs.tz(date, zone).utc().format('YYYY-MM-DD HH:mm:ss');
function dateSeries(days) {
  const today = dayjs().tz(zone).format('YYYY-MM-DD');
  return Array.from({length:days+1}, (_, index) => dayjs.utc(today).add(index - days + 1, 'day').format('YYYY-MM-DD'));
}
const localDay = value => dayjs.utc(value).tz(zone).format('YYYY-MM-DD');
const trendTypes = "'INBOUND','RETURN','OUTBOUND'";
export async function trend(query = {}) {
  const days = int(query.days ?? 7,'统计天数',1,90);
  const dates = dateSeries(days);
  const bins = new Map(dates.slice(0,-1).map(day => [day, { day, inbound:0, outbound:0 }]));
  const data = await rows(pool, `SELECT transaction_type,change_quantity,created_at FROM inventory_transactions
    WHERE transaction_type IN (${trendTypes}) AND created_at>=? AND created_at<?`, [utcDate(dates[0]),utcDate(dates.at(-1))]);
  for (const item of data) {
    const bin = bins.get(localDay(item.created_at));
    if (item.transaction_type === 'OUTBOUND') bin.outbound -= item.change_quantity;
    else bin.inbound += item.change_quantity;
  }
  return [...bins.values()];
}
export async function utilization() {
  const [capacity, picking] = await Promise.all([
    one(pool, `SELECT COUNT(*) locations,COALESCE(SUM(capacity),0) capacity,COALESCE(SUM(quantity),0) occupied,
      COALESCE(SUM(quantity>0),0) used_count,COALESCE(SUM(quantity=0),0) empty_count,COALESCE(SUM(quantity=capacity),0) full_count
      FROM (${locationSql} WHERE l.status='ACTIVE') locations_view`),
    one(pool, `SELECT COUNT(optimized_distance) plans,ROUND(AVG(optimized_distance),2) average_distance,
      ROUND(SUM(total_distance-optimized_distance),2) distance_saved
      FROM picking_tasks WHERE status<>'CANCELLED'`)
  ]);
  return { ...capacity, ...picking, utilization: capacity.capacity > 0 ? 100*capacity.occupied/capacity.capacity : 0,
    usage_rate: capacity.locations ? 100*capacity.used_count/capacity.locations : 0 };
}
export async function distribution() {
  const [zones, categories] = await Promise.all([
    rows(pool, `SELECT z.name,COALESCE(SUM(i.quantity),0) quantity FROM zones z LEFT JOIN racks r ON r.zone_id=z.id
      LEFT JOIN locations l ON l.rack_id=r.id LEFT JOIN inventory i ON i.location_id=l.id GROUP BY z.id ORDER BY z.zone_code`),
    rows(pool, `SELECT c.name,COALESCE(SUM(i.quantity),0) quantity FROM categories c LEFT JOIN products p ON p.category_id=c.id
      LEFT JOIN inventory i ON i.product_id=p.id GROUP BY c.id ORDER BY quantity DESC,c.name`)
  ]);
  return { zones, categories };
}
export const alertsCount = () => one(pool, `SELECT COUNT(*) count FROM (${productSql}) p WHERE status=1 AND available<safety_stock`);
export async function summary() {
  const [sku, capacity, flows, inbound, outbound, alerts] = await Promise.all([
    one(pool, 'SELECT COUNT(*) total FROM products WHERE status=1'), utilization(), trend({days:2}),
    rows(pool, "SELECT status,COUNT(*) count FROM inbound_orders WHERE status NOT IN ('COMPLETED','CANCELLED') GROUP BY status"),
    rows(pool, "SELECT status,COUNT(*) count FROM outbound_orders WHERE status NOT IN ('COMPLETED','CANCELLED') GROUP BY status"),
    alertsCount()
  ]);
  const counts = data => Object.fromEntries(data.map(({status,count}) => [status,count]));
  return { sku_count: sku.total, quantity: Number(capacity.occupied), capacity, today: flows[1], yesterday: flows[0],
    pending: [...inbound,...outbound].reduce((sum, item) => sum+item.count,0),
    inbound: counts(inbound), outbound: counts(outbound), alerts: alerts.count };
}
export const recent = () => rows(pool, logSql.replace('SELECT o.*', `SELECT o.*,
  COALESCE(ordersOut.status,ordersIn.status) business_status,
  COALESCE(ordersOut.total_quantity,(SELECT SUM(COALESCE(item.received_quantity,item.planned_quantity))
    FROM inbound_order_items item WHERE item.inbound_order_id=ordersIn.id)) business_quantity`) + `
  LEFT JOIN inbound_orders ordersIn ON ordersIn.order_no=o.reference_id AND o.module='inbound'
  LEFT JOIN outbound_orders ordersOut ON ordersOut.order_no=o.reference_id AND o.module IN ('outbound','inventory')
  ORDER BY o.created_at DESC,o.id DESC LIMIT 10`);
export async function inventoryAnalysis() {
  const [distributionData, top, alerts, cost] = await Promise.all([
    distribution(), rows(pool, `SELECT id,sku_code,name,quantity FROM (${productSql}) products_view WHERE quantity>0 ORDER BY quantity DESC,id LIMIT 10`),
    alertsCount(),
    one(pool, `SELECT SUM(CASE WHEN cost_price IS NOT NULL THEN cost_price*quantity END) inventory_value,
      SUM(CASE WHEN cost_price IS NULL THEN quantity ELSE 0 END) unpriced_quantity FROM (${productSql}) value_view WHERE quantity>0`)
  ]);
  return { ...distributionData, top, alerts: alerts.count, ...cost };
}
export async function operations(query) {
  const days = int(query.days ?? 28, '统计天数', 1, 90);
  const dates = dateSeries(days);
  const period = [utcDate(dates[0]),utcDate(dates.at(-1))];
  const [daily, types, orders] = await Promise.all([
    trend({ days }),
    rows(pool, `SELECT transaction_type type,SUM(ABS(change_quantity)) quantity FROM inventory_transactions
      WHERE transaction_type IN (${trendTypes},'ADJUSTMENT') AND created_at>=? AND created_at<?
      GROUP BY transaction_type`, period),
    rows(pool, `SELECT 'inbound' type,COUNT(*) count FROM inbound_orders WHERE completed_at>=? AND completed_at<?
      UNION ALL SELECT 'outbound' type,COUNT(*) count FROM outbound_orders WHERE completed_at>=? AND completed_at<?`, [...period,...period])
  ]);
  const weekly = [];
  for (const day of daily) {
    const date = dayjs.utc(day.day);
    const monday = date.subtract((date.day()+6)%7, 'day').format('YYYY-MM-DD');
    if (weekly.at(-1)?.day !== monday) weekly.push({ day:monday,inbound:0,outbound:0 });
    weekly.at(-1).inbound += day.inbound;
    weekly.at(-1).outbound += day.outbound;
  }
  return { daily, weekly, types, orders };
}
