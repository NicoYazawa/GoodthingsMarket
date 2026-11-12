import { ConflictException, Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { ErrorCodes, type RegisterInput } from '@gm/shared';
import type { User } from '../generated/prisma/client.js';
import { UsersRepository } from '../users/users.repository.js';

@Injectable()
export class CredentialsService {
  constructor(
    private readonly users: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async register(input: RegisterInput): Promise<User> {
    if (await this.users.findByEmail(input.email)) {
      throw this.emailTaken();
    }
    try {
      return await this.users.create({
        email: input.email,
        name: input.name,
        passwordHash: await this.passwordHasher.hash(input.password),
      });
    } catch (e) {
      // 并发注册撞 email 唯一约束（P2002）同样映射为 409 信封
      if ((e as { code?: string }).code === 'P2002') throw this.emailTaken();
      throw e;
    }
  }

  private emailTaken(): ConflictException {
    return new ConflictException({
      code: ErrorCodes.AUTH_EMAIL_TAKEN,
      message: 'Email already registered',
    });
  }

  async verify(email: string, password: string): Promise<User | null> {
    const found = await this.users.findByEmail(email);
    // 无账号时 verify(password, undefined) 与假哈希比对，响应时间不泄露账号是否存在
    const valid = await this.passwordHasher.verify(password, found?.passwordHash);
    if (!valid || !found) return null;
    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      await this.users.updatePasswordHash(found.id, await this.passwordHasher.hash(password));
    }
    return found;
  }
}
