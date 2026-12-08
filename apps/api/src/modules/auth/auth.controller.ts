import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Headers, HttpCode, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthUser, ClientIp, CurrentUser, Public } from '../../common/decorators';
import { ChangePasswordDto, ForgotPasswordDto, ResetPasswordDto, LoginDto, MfaCodeDto, RefreshDto, RegisterDto, VerifyEmailDto, ChangeEmailDto, MfaDisableDto, PasskeyLoginDto, PasskeyOptionsDto, PasskeyRegisterDto, PasskeyRenameDto } from './auth.dto';
import { AuthService } from './auth.service';
import { MfaService } from './mfa.service';
import { PasskeysService } from './passkeys.service';
import { clearCookie, cookieKey, deliver } from './session-cookie';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService, private mfa: MfaService, private passkeyService: PasskeysService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('register')
  async register(@Body() dto: RegisterDto, @ClientIp() ip: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return deliver(req, res, await this.auth.register(dto, ip));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login')
  async login(@Body() dto: LoginDto, @ClientIp() ip: string, @Headers('user-agent') ua: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return deliver(req, res, await this.auth.login(dto, ip, ua));
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(200)
  @Post('refresh')
  async refresh(@Body() dto: RefreshDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    // The website sends the key in its cookie (or, once, the key it kept in older versions).
    const key = dto.refreshToken || cookieKey(req);
    if (!key) throw new UnauthorizedException('Not signed in');
    try {
      return deliver(req, res, await this.auth.refresh(key));
    } catch (e) {
      // Only an ended session removes the cookie; a server problem keeps it, to try again.
      if (e instanceof UnauthorizedException) clearCookie(res);
      throw e;
    }
  }

  @Public()
  @HttpCode(200)
  @Post('logout')
  async logout(@Body() dto: RefreshDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const key = dto.refreshToken || cookieKey(req);
    clearCookie(res);
    return key ? this.auth.logout(key) : { ok: true };
  }

  @ApiBearerAuth()
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  /** Sends (again) the link that confirms the account's email address. */
  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 600_000 } })
  @HttpCode(200)
  @Post('email/send')
  sendEmailVerification(@CurrentUser() user: AuthUser) {
    return this.auth.sendEmailVerification(user.id);
  }

  /** Change (or add) the email address: a link goes to the new address, which replaces the old one once opened. */
  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 600_000 } })
  @HttpCode(200)
  @Post('email/change')
  changeEmail(@CurrentUser() user: AuthUser, @Body() dto: ChangeEmailDto) {
    return this.auth.changeEmail(user.id, dto.email, dto.password);
  }

  @ApiBearerAuth()
  @Delete('email/change')
  cancelEmailChange(@CurrentUser() user: AuthUser) {
    return this.auth.cancelEmailChange(user.id);
  }

  /** The link from the confirmation email (works without signing in). */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200)
  @Post('email/verify')
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.auth.verifyEmail(dto.token);
  }

  // ── Two-step sign-in (authenticator app) ──

  @ApiBearerAuth()
  @Get('mfa')
  mfaStatus(@CurrentUser() user: AuthUser) {
    return this.mfa.status(user.id);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 600_000 } })
  @Post('mfa/setup')
  mfaSetup(@CurrentUser() user: AuthUser) {
    return this.mfa.setup(user.id);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 600_000 } })
  @Post('mfa/enable')
  mfaEnable(@CurrentUser() user: AuthUser, @Body() dto: MfaCodeDto) {
    return this.mfa.enable(user.id, dto.code);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 600_000 } })
  @HttpCode(200)
  @Post('mfa/disable')
  mfaDisable(@CurrentUser() user: AuthUser, @Body() dto: MfaDisableDto) {
    return this.mfa.disable(user.id, dto.password, dto.code);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 600_000 } })
  @HttpCode(200)
  @Post('mfa/recovery-codes')
  mfaRecoveryCodes(@CurrentUser() user: AuthUser, @Body() dto: MfaCodeDto) {
    return this.mfa.regenerate(user.id, dto.code);
  }

  // ── Passkeys ──

  @ApiBearerAuth()
  @Get('passkeys')
  listPasskeys(@CurrentUser() user: AuthUser) {
    return this.passkeyService.list(user.id);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 600_000 } })
  @HttpCode(200)
  @Post('passkeys/options')
  passkeyOptions(@CurrentUser() user: AuthUser, @Body() dto: PasskeyOptionsDto) {
    return this.passkeyService.registrationOptions(user.id, dto.password, dto.code);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 600_000 } })
  @Post('passkeys')
  passkeyRegister(@CurrentUser() user: AuthUser, @Body() dto: PasskeyRegisterDto) {
    return this.passkeyService.register(user.id, dto.ticket, dto.response as any, dto.name);
  }

  @ApiBearerAuth()
  @Patch('passkeys/:id')
  passkeyRename(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PasskeyRenameDto) {
    return this.passkeyService.rename(user.id, id, dto.name);
  }

  @ApiBearerAuth()
  @Delete('passkeys/:id')
  passkeyRemove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.passkeyService.remove(user.id, id);
  }

  /** Signing in with a passkey: step 1 (no account name needed). */
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(200)
  @Post('passkeys/login/options')
  passkeyLoginOptions() {
    return this.passkeyService.loginOptions();
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200)
  @Post('passkeys/login')
  async passkeyLogin(@Body() dto: PasskeyLoginDto, @ClientIp() ip: string, @Headers('user-agent') ua: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return deliver(req, res, await this.auth.loginWithPasskey(dto.ticket, dto.response, ip, ua, dto.remember ?? true));
  }

  /** "Forgot password?": emails a one-time link (same answer whether or not the email has an account). */
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('password/forgot')
  forgot(@Body() dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto.email);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('password/reset')
  reset(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto.token, dto.password);
  }

  @ApiBearerAuth()
  @Post('password')
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(user.id, dto.currentPassword, dto.newPassword);
  }
}
