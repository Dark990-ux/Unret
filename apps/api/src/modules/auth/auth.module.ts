import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { MfaService } from './mfa.service';
import { PasskeysService } from './passkeys.service';
import { SecurityNotices } from './security-notice';

@Module({ controllers: [AuthController], providers: [AuthService, MfaService, PasskeysService, SecurityNotices], exports: [AuthService, MfaService] })
export class AuthModule {}
