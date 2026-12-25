# SmartWMS REST API

基础路径为 `/api`。正文为 JSON 对象。登录以外的接口使用 `Authorization: Bearer <token>`。登录令牌有效期为 8 小时，登出即时撤销当前会话。

成功响应形如 `{"code":200,"message":"success","data":{}}`，创建接口返回 201。列表统一返回 `{items,total,page,limit}`，默认第 1 页、20 条，单页上限 100。带选填查询参数的字符串需 URL 编码。数据库时间字段按 UTC 返回，格式为 `YYYY-MM-DD HH:mm:ss`。业务日期 `expected_date` 无时区。

| HTTP | 含义 |
| --- | --- |
| 400 | 参数或 JSON 格式无效 |
| 401 | 凭据无效、令牌过期或会话已撤销 |
| 404 | 资源不存在 |
| 409 | 重复 SKU、状态冲突、库存不足、容量不足或幂等键正文不一致 |
| 413 | JSON 请求体超限 |
| 422 | 通道不可达 |
| 429 | 登录请求频率过高 |
| 500 | 服务或数据库异常 |
| 503 | 数据库锁冲突，可稍后重试 |

可在创建商品、创建出入库单及库存调整请求上发送 `Idempotency-Key`。同一用户、接口和键，在请求正文一致时返回原始成功结果。状态动作由订单状态机防止重复入账。缺货响应的 `data` 含 `[{sku,name,available,required}]`，容量不足响应包含货位编码、剩余容量及本次需求。

## 认证和档案

| 方法与路径 | 输入和响应 |
| --- | --- |
| POST /auth/login | `{username,password}` → `{token,user}` |
| GET /auth/me | `{id,username,real_name,role}` |
| POST /auth/logout | 注销当前会话 |
| GET /categories | 分页、q，返回分类及 SKU 数量 |
| POST /categories | `{name,description?}` → 分类 id |
| PUT /categories/:id | 同上 |
| GET /products | 分页、q、category_id、status、level。返回商品档案、quantity、reserved_quantity、available、primary_location |
| GET /products/:id | 商品及 positions、ledger、history、trend |
| POST /products | `{sku_code,name,category_id,specification?,unit?,image_url?,safety_stock?,cost_price?,description?}` → 商品 id |
| PUT /products/:id | 完整商品字段 |
| PATCH /products/:id/status | `{status:0或1}` |
| DELETE /products/:id | 有库存或业务关联则停用，返回 deleted |

商品状态为 0（停用）或 1（正常）。库存 level 使用 `NORMAL`、`LOW`、`OUT`。

## 仓库和库存

| 方法与路径 | 输入和响应 |
| --- | --- |
| GET /warehouses | 启用的仓库 |
| GET /warehouses/:id/layout | `{warehouse,zones,racks,locations,nodes,edges}` |
| GET /locations | 分页、q、zone_id、warehouse_id |
| GET /locations/:id | 货位、容量、所属库区货架、实际量和预占量 |
| GET /locations/:id/inventory | 货位内有实际库存的 SKU |
| GET /inventory | 分页、q、zone_id、location_id、level。货位级实际、预占、可用库存 |
| GET /inventory/summary | 与商品列表同口径的 SKU 汇总 |
| GET /inventory/transactions | 分页、q、type。返回实际量与预占量的前后值、单据和操作人 |
| GET /inventory/alerts | 分页、q。仅启用且可用量低于安全库存的商品，补充 shortage |
| POST /inventory/adjustments | `{product_id,location_id,change_quantity,reason}`，数量是非零有符号整数，返回更新后库存和流水引用号 |

## 入库

| 方法与路径 | 输入和响应 |
| --- | --- |
| GET /inbound-orders | 分页、q、status |
| GET /inbound-orders/:id | 单据和商品明细 |
| POST /inbound-orders | `{source_type,supplier_name?,expected_date?,remark?,items:[{product_id,quantity,target_location_id}]}` → 草稿 
| POST /inbound-orders/:id/submit | 草稿转待验收 |
| POST /inbound-orders/:id/receive | `{items:[{id,received_quantity}]}`，所有明细均必填，转待上架 |
| POST /inbound-orders/:id/putaway | 按验收记录完成上架，库存增加 |
| POST /inbound-orders/:id/cancel | 取消任何尚未上架的入库单 |

入库来源 `PURCHASE`、`RETURN`、`OTHER`。单据返回 `id,order_no,status` 或详情字段。验收明细的 id 为入库明细记录 ID。

## 出库和拣货

| 方法与路径 | 输入和响应 |
| --- | --- |
| GET /outbound-orders | 分页、q、status |
| GET /outbound-orders/:id | 单据、商品明细及关联 task |
| POST /outbound-orders | `{customer_name,source_type?,remark?,items:[{product_id,quantity}]}` → 草稿 |
| POST /outbound-orders/:id/submit | 预占货位库存、创建任务，返回 task_id |
| POST /outbound-orders/:id/cancel | 草稿或待拣货状态可取消，已分配库存自动释放 |
| POST /outbound-orders/:id/start-picking | 已有路线时开始拣货 |
| POST /outbound-orders/:id/confirm-picking | 全部货位完成后，进入待出库确认 |
| POST /outbound-orders/:id/ship | 扣减实际和预占、完成发运 |
| GET /picking/tasks | 分页、q、status，返回任务及统计。status=OPEN 查询待拣货及拣货中的任务 |
| POST /picking/:taskId/plan-route | 计算并保存路线，返回路线快照 |
| GET /picking/:taskId/route | 返回任务、route 和货位明细 |
| POST /picking/:taskId/complete-location | `{location_id}`，标记货位同行 SKU 全部拣完，重复确认保持原进度 |

出库来源 `MANUAL`、`SALES`、`OTHER`。路线包括 `algorithm,baselineDistance,optimizedDistance,savings,improvement,baselineOrder,stops,start,end,segments,path`。距离单位为米。

## 工作台、分析、日志

| 方法与路径 | 响应 |
| --- | --- |
| GET /dashboard/summary | 有效 SKU、库存、货位容量、今日和昨日变化、业务待办 |
| GET /dashboard/inbound-outbound-trend | days 默认 7、范围 1–90，按日返回 inbound/outbound |
| GET /dashboard/inventory-distribution | zones 和 categories 库存分布 |
| GET /dashboard/recent-activities | 最新 10 条操作 |
| GET /analytics/inventory | 分类和库区、库存排名、成本估值、未录成本数量、预警 |
| GET /analytics/warehouse-utilization | 容量、货位使用率、拣货距离及节省量 |
| GET /analytics/operations | days 默认 28、范围 1–90，返回 daily、weekly、types、orders |
| GET /logs | 分页、q、module，返回系统操作和操作人 |
