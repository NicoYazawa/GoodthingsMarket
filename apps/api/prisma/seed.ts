import '../src/load-env.js';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module.js';
import { CredentialsService } from '../src/auth/credentials.service.js';
import { UsersRepository } from '../src/users/users.repository.js';

const SEEDS = [
  { email: 'admin@goodthings.market', password: 'Admin!2345678', name: 'Admin', role: 'ADMIN' as const },
  { email: 'demo@goodthings.market', password: 'Demo!2345678', name: 'Demo User', role: 'CUSTOMER' as const },
];

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const credentials = app.get(CredentialsService);
  const users = app.get(UsersRepository);
  for (const s of SEEDS) {
    const existing = await users.findByEmail(s.email);
    if (existing) {
      await users.setRole(existing.id, s.role);
      console.log(`[seed] ${s.email} 已存在，已同步角色 ${s.role}`);
      continue;
    }
    const u = await credentials.register({ email: s.email, password: s.password, name: s.name });
    await users.setRole(u.id, s.role);
    console.log(`[seed] 创建 ${s.email} (${s.role})`);
  }
  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
