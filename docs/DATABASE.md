# 数据库设计

MySQL 8 InnoDB，字符集 utf8mb4。数据库默认名 `smart_wms`。数量采用 INT，ID 采用 BIGINT，成本采用 DECIMAL。持久时间以 UTC 写入。主键、外键、唯一约束和状态取值由 [schema.sql](../database/schema.sql) 定义。

| 关系 | 设计 |
| --- | --- |
| users → sessions | 一对多，可撤销的 JWT 会话 |
| categories → products | 一对多，分类名称和 SKU 编码各自唯一 |
| warehouses → zones → racks → locations | 三段一对多，货位编码全局唯一 |
| warehouses → warehouse_nodes → warehouse_edges | 仓库通道图，边两端必须属于同仓 |
| locations → warehouse_nodes | 一个货位关联一个服务通道节点，允许多个货位共用同一个节点 |
| products ↔ locations | inventory 作为关联表，商品与货位组合唯一 |
| inbound_orders → inbound_order_items | 一对多，每条明细指定商品和货位，验收数量限制在 0 至计划量 |
| outbound_orders → outbound_order_items | 一对多，明细保存原始 SKU 顺序与需求量 |
| outbound_orders → picking_tasks → picking_task_items | 出库单至多一个任务，拣货行保存实际商品货位、分配量、拣货量和顺序 |
| inventory_transactions | 每笔变动记录 SKU、货位、前后实际和预占、单据与操作员 |
| operation_logs | 审计记录，关联操作员和业务编号 |
| idempotency_keys | 用户、资源、请求键唯一，存储请求摘要与成功响应 |
| seed_versions | 标识演示数据版本，初始化可重复执行 |

## 库存事务

每个主仓的库存写事务先锁仓库行，再按需锁订单、拣货任务或货位库存。首版锁范围适合单仓展示，按同一规则访问减少库存竞争。容量验证按该货位所有 SKU 占用之和，实际与预占约束由应用和数据库共同校验。

- 上架增加验收量，发运同时扣除实际和预占。
- 提交出库增加预占，取消待拣货单减少预占。预占和释放分别留流水。
- 库存调整使用差额和原因，并受容量和预占约束。
- 商品汇总和 Dashboard 直接聚合库存或已确认实际库存流水。
- 删除检查库存及历史关系。有业务关联的商品执行停用。

## 初始化数据

初始化脚本创建 1 个仓库、3 个库区、12 个货架、72 个货位、6 个分类、40 个 SKU、91 条库存记录、15 张入库单、20 张出库单、191 条库存流水及 104 条操作日志。部分订单处于草稿、待验收、待上架、待拣货、拣货中或待出库确认，可直接体验相应操作。

演示 SKU 的库存量由期初、实际入库、出库、预占和释放流水共同构成，容量约束可用测试库交叉核查。通道尺寸是用于演示的仓库几何。
