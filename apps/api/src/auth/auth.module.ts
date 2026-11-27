import { Module } from '@nestjs/common';
import { AuthenticationModule, AuthenticationStorage, PasswordHasher } from '@nestjs/authentication';
import { env } from '../env.js';
import { requireJwtSecret } from '../config/jwt-secret.js';
import { UsersModule } from '../users/users.module.js';
import { AUTH_FACADE } from './auth.facade.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { CredentialsService } from './credentials.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { PrismaRefreshTokenStore } from './refresh-token.store.js';

@Module({
  imports: [
    UsersModule,
    AuthenticationModule.forRoot({
      accessToken: {
        key: requireJwtSecret(),
        issuer: env('JWT_ISSUER'),
        audience: env('JWT_AUDIENCE'),
        ttl: '15m',
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    PasswordHasher,
    CredentialsService,
    PrismaRefreshTokenStore,
    JwtAuth,
    AuthService,
    {
      provide: AUTH_FACADE,
      useFactory: (storage: AuthenticationStorage, store: PrismaRefreshTokenStore, auth: AuthService) => {
        storage.registerSource({ refreshTokens: store });
        return auth;
      },
      inject: [AuthenticationStorage, PrismaRefreshTokenStore, AuthService],
    },
  ],
  exports: [AUTH_FACADE, UsersModule],
})
export class AuthModule {}
