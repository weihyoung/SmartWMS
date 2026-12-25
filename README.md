# SmartWMS 智能仓储作业管理系统

SmartWMS 提供商品档案、交互式仓库布局、入库验收与上架、出库预占与发运、智能拣货、库存流水与预警、运营分析及操作日志。前端采用原生 HTML、CSS、JavaScript、SVG 和 ECharts。后端采用 Express 与 MySQL InnoDB。

## 启动

需要 Node.js 22 或更新版本、npm 和 MySQL 8.0.16 或更新的 8.0/8.4 版本。本次验收使用 Node.js 26.15.0 和 MySQL 8.4.8。

1. 启动 MySQL，在项目根目录执行 `npm ci`。
2. 将 `.env.example` 复制为 `.env`。填入 MySQL 主机、端口、用户、密码和数据库名。初始化账号需要对目标库有建库、建表和写入权限。
3. 运行 `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`，把结果填写到 `JWT_SECRET`。服务端默认监听 `127.0.0.1:3000`。统计日默认按 `Asia/Shanghai`。
4. 执行 `npm run db:init`。初始化命令应用 [建表 SQL](database/schema.sql) 和 [演示数据 SQL](database/seed.sql)，重复运行不会覆盖数据。手工导入时先选择目标库，按 UTF-8 顺序执行两个脚本。建表脚本的默认数据库名为 `smart_wms`。
5. 执行 `npm start`，打开 [本地登录页](http://127.0.0.1:3000/)。Express 同时提供前端静态文件和同源 REST API，ECharts 随 npm 安装。开发可使用 `npm run dev` 自动重启服务端。

| 演示登录 | 值 |
| --- | --- |
| 用户名 | `admin` |
| 密码 | `SmartWMS@2026` |

演示账号用于本机体验。接入生产数据前应建立独立数据库和账号，替换演示凭据，并配置 HTTPS。浏览器仅在当前标签页保存登录令牌。业务数据保存在 MySQL。

本交付包提供可独立启动的演示配置和数据库初始化账号。首次安装请优先阅读 [交付与使用指南](交付与使用指南.md)。

## 体验路径

- 打开工作台，查看真实库存、本日出入库量、待办和分类分布。
- 打开仓库布局，选择货位，再通过 SKU 链接打开商品详情。
- 从入库或出库菜单建单。可用预置单据体验各阶段。
- 在智能拣货页选择 `OUT-DEMO-015`，规划路线并查看基线、推荐顺序和分段距离。
- 调整库存后，在库存流水和操作日志中查询对应编号。

## 测试

`npm test` 运行算法单测。`npm run test:integration` 创建或复用独立的 `smart_wms_test` 数据库，并通过真实 HTTP API 执行业务验收。测试会在测试库保留运行记录，可通过 `SMARTWMS_TEST_DB=smart_wms_test_<后缀>` 指定另一个库。测试账号需要该库的初始化权限。

## 常见问题

| 表现 | 处理方式 |
| --- | --- |
| `ECONNREFUSED` | 确认 MySQL 已启动并核对 DB_HOST、DB_PORT |
| `ER_ACCESS_DENIED_ERROR` | 检查数据库账号和密码，以及连接来源授权 |
| `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` | 配置 MySQL TLS，并将 `DB_SSL_CA` 指向受信任的 CA 文件。生产实例需要与 DB_HOST 匹配的服务器证书 |
| `ER_BAD_DB_ERROR` 或 `ER_NO_SUCH_TABLE` | 先执行 `npm run db:init` 并核对 DB_NAME |
| `EADDRINUSE` | 用 .env 中的 PORT 选择空闲端口，打开相应地址 |
| JWT 配置无效 | 为 JWT_SECRET 设置至少 32 个字符，并重启服务 |
| 路径不可达 | 确认货位服务节点、通道可通行状态与合法边。规划失败会保留已有结果 |

## 文档

[需求与技术方案](docs/DESIGN.md) · [API](docs/API.md) · [数据库](docs/DATABASE.md) · [路径算法](docs/ALGORITHM.md) · [测试记录](docs/TEST.md)

首版按主仓和统一管理员交付。多仓运营、角色权限、批次效期和条码等 P2 项留作后续扩展。
