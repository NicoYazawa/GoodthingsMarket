import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, Req, Res } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import type { LoginInput, RegisterInput, UserPublic } from '@gm/shared';
import { loginSchema, registerSchema } from '@gm/shared';
import type { Request, Response } from 'express';
import { AUTH_FACADE, type AuthFacade } from './auth.facade.js';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from './cookies.js';

@Controller('auth')
export class AuthController {
  constructor(@Inject(AUTH_FACADE) private readonly auth: AuthFacade) {}

  @Public()
  @Post('sign-up')
  async signUp(
    @Body({ schema: registerSchema }) body: RegisterInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { user, tokens } = await this.auth.register(body);
    setRefreshCookie(res, tokens.refreshToken);
    return { user, accessToken: tokens.accessToken, expiresIn: tokens.expiresIn };
  }

  @Public()
  @Post('sign-in')
  @HttpCode(HttpStatus.OK)
  async signIn(
    @Body({ schema: loginSchema }) body: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { user, tokens } = await this.auth.login(body);
    setRefreshCookie(res, tokens.refreshToken);
    return { user, accessToken: tokens.accessToken, expiresIn: tokens.expiresIn };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const tokens = await this.auth.refresh(readRefreshCookie(req));
    setRefreshCookie(res, tokens.refreshToken);
    return { accessToken: tokens.accessToken, expiresIn: tokens.expiresIn };
  }

  @Public()
  @Post('sign-out')
  @HttpCode(HttpStatus.NO_CONTENT)
  async signOut(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(readRefreshCookie(req));
    clearRefreshCookie(res);
  }

  @Get('me')
  me(@CurrentUser('id') userId: string): Promise<UserPublic> {
    return this.auth.getUser(userId);
  }
}
