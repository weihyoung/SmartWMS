import 'dotenv/config';
import { readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';

export const database = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'smart_wms',
  timezone: 'Z',
  dateStrings: true,
  charset: 'utf8mb4',
  supportBigNumbers: true,
  ...(process.env.DB_SSL_CA ? { ssl:{
    ca:readFileSync(process.env.DB_SSL_CA),
    rejectUnauthorized:true,
    verifyIdentity:process.env.DB_SSL_VERIFY_IDENTITY !== '0'
  } } : {})
};
export const pool = mysql.createPool({ ...database, connectionLimit: 10 });
pool.on('connection', connection => {
  connection.query("SET time_zone='+00:00'", error => {
    if (error) connection.destroy();
  });
});
export async function rows(db, sql, params = []) {
  const [result] = await db.execute(sql, params);
  return result;
}
export async function one(db, sql, params = []) {
  return (await rows(db, sql, params))[0];
}
export async function transaction(work) {
  const db = await pool.getConnection();
  try {
    await db.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await db.beginTransaction();
    const data = await work(db);
    await db.commit();
    return data;
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}
