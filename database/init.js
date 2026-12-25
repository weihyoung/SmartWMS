import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { database } from '../backend/src/config.js';

const { database: name, ...options } = database;
if (!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(name)) throw new Error('DB_NAME 无效');
const db = await mysql.createConnection({...options,multipleStatements:true});
try {
  await db.query("SET time_zone='+00:00'");
  const schema = await readFile(new URL('./schema.sql',import.meta.url),'utf8');
  await db.query(schema.replace(/\bsmart_wms\b/g,name));
  await db.query('SELECT GET_LOCK(?,15) acquired',[name+'_seed']).then(([[result]]) => {
    if (!result.acquired) throw new Error('有其他初始化任务正在运行');
  });
  const [versions] = await db.query('SELECT version FROM seed_versions WHERE version=1');
  if (!versions.length) {
    const [[{ count }]] = await db.query('SELECT COUNT(*) count FROM users');
    if (count) throw new Error('已有用户的数据库不能覆盖写入演示数据');
    await db.query(await readFile(new URL('./seed.sql',import.meta.url),'utf8'));
    console.log('演示数据已初始化');
  } else console.log('演示数据已存在');
} finally { await db.end(); }
