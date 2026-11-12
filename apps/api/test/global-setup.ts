import { execSync } from 'node:child_process';
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

export default async function globalSetup(): Promise<void> {
  const url = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://gm:gm@localhost:5432/goodthings_test');
  const dbName = url.pathname.slice(1);
  const admin = new Client({
    host: url.hostname,
    port: Number(url.port || 5432),
    user: url.username,
    password: url.password,
    database: 'postgres',
  });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${dbName}"`).catch((e: { code?: string }) => {
    if (e.code !== '42P04') throw e; // duplicate_database 已存在则跳过
  });
  await admin.end();
  execSync('pnpm exec prisma migrate deploy', {
    cwd: fileURLToPath(new URL('..', import.meta.url)), // apps/api
    env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL ?? url.toString() },
    stdio: 'inherit',
  });
}
