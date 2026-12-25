# SmartWMS 需求分析与技术方案

SmartWMS 面向仓库管理员、拣货人员及运营人员。首版采用一个主仓、统一管理员入口，交付商品档案、仓储可视化、出入库、路径计算、库存及运营分析闭环。P0 和 P1 一并实现。

| 模块 | 页面路由 | API 资源 |
| --- | --- | --- |
| 认证 | #login | auth/login、auth/logout、auth/me |
| 工作台 | #dashboard | dashboard/summary、inbound-outbound-trend、inventory-distribution、recent-activities |
| 商品 | #products、#categories、#product/ID | products、categories |
| 仓储 | #warehouse、#locations | warehouses、warehouses/ID/layout、locations |
| 入库 | #inbound、#inbound/new、#inbound/ID | inbound-orders、submit、receive、putaway、cancel |
| 出库 | #outbound、#outbound/new、#outbound/ID | outbound-orders、submit、cancel、start-picking、confirm-picking、ship |
| 拣货 | #picking、#picking/ID | picking/tasks、picking/ID/route、plan-route、complete-location |
| 库存 | #inventory、#transactions、#alerts | inventory、summary、transactions、alerts、adjustments |
| 分析和审计 | #analytics、#logs | analytics/inventory、warehouse-utilization、operations、logs |

## 架构和 ER 关系

浏览器原生 ES 模块、SVG、ECharts → JSON REST API → Express 认证及业务服务 → mysql2 连接池 → MySQL InnoDB。开发版同源提供静态文件和 API，模块之间通过 HTTP 解耦。

分类一对多商品。仓库一对多库区，库区一对多货架，货架一对多货位。商品和货位通过库存表形成多对多关系。入库和出库单各有明细，出库单最多对应一个拣货任务，拣货明细保存实际预占分配。库存流水关联商品和货位，操作日志关联用户。每个货位关联通道服务节点，通道边连接同仓节点。

## 规则补齐

- 商品汇总由货位库存即时聚合，满足上架后汇总变更要求。
- 验收数量允许短收和零收，上限为计划数量。验收检查容量，上架在同一事务内再检查容量并整单完成。待上架单可取消。
- 出库提交原子预占并生成任务。分配按同 SKU 可用量从大到小，货位编码作为同量排序规则。只能在开始拣货前直接取消。发运才扣实际量。
- 预占和释放也生成流水，实际量变动记为零，独立记录预占前后数量。库存调整不能动用已预占库存。
- 请求写操作锁定相关单据。库存写操作用数据库内的仓库行串行化首版主仓的变更，容量、实际量、预占和日志放在同一事务内。创建和库存调整接受幂等键，状态动作由状态机防止重复记账。
- 出库订单来源、预计到货日、规划结果以及货位通道节点等写入持久字段，补齐界面与 PRD 表定义之间的缺口。
- 容量单位为件数，布局坐标单位为米。默认入口和打包区是同一节点，路线形成闭环。历史任务保存规划快照。

## 路径规划

过滤不可行走节点和边，构建加权图。对入口、出口与唯一服务节点执行 Dijkstra，求最短路径矩阵和节点串。10 个及以下唯一货位用 Held–Karp，超过 10 个用最近邻与 2-opt。基线按单据明细顺序及实际分配顺序首次出现的货位访问，起止点和距离口径与优化路线一致。返回分段距离、完整节点折线、货位顺序和节省率。不可达时阻止生成路线，提示对应点。

## 开发顺序

项目骨架与认证 → 建表与种子 → 库存事务和订单状态机 → 算法与 API → 模块界面 → 算法测试、真实 MySQL 联调与浏览器验收。
