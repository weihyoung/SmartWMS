import { app } from './app.js';
import { verifyConfig } from './auth.js';
import { one, pool } from './config.js';
try {
  verifyConfig();
  await one(pool,'SELECT id FROM users LIMIT 1');
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const server = app.listen(port,host,() => console.log('SmartWMS http://' + host + ':' + port));
  server.on('error', async error => {
    console.error('启动失败',error.code);
    await pool.end();
    process.exitCode = 1;
  });
} catch (error) {
  console.error('启动失败',error.code || error.message);
  await pool.end();
  process.exitCode = 1;
}
