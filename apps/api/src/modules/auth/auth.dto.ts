import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Equals, IsBoolean, IsEmail, IsObject, IsOptional, IsString, Length, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';

export class RegisterDto {
  @ApiProperty() @IsString() @Length(2, 120) name: string;
  @ApiProperty({ required: false }) @ValidateIf((o) => !o.phone) @IsEmail() email?: string;
  @ApiProperty({ required: false, description: 'E.164 format, e.g. +40712345678' })
  @ValidateIf((o) => !o.email) @Matches(/^\+[1-9]\d{6,14}$/, { message: 'phone must be in international format, e.g. +40712345678' })
  phone?: string;
  @ApiProperty() @IsString() @MinLength(10) @MaxLength(128) password: string;
  @ApiProperty({ example: 'RO' }) @IsString() @Length(2, 2) countryCode: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @Length(2, 5) preferredLanguage?: string;
  @ApiProperty({ description: 'Must be true: acceptance of terms and privacy policy' }) @IsBoolean() @Equals(true) acceptTerms: boolean;
  @ApiProperty({ required: false, description: 'Invitation code from another professional ("Invite a colleague")' }) @IsOptional() @IsString() @MaxLength(20) referralCode?: string;
}

export class LoginDto {
  @ApiProperty({ description: 'Email or phone number' }) @IsString() identifier: string;
  @ApiProperty() @IsString() password: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @Length(6, 20) mfaCode?: string;
  /** "Keep me signed in" (default): a long session. false: ends when the browser closes, or after 12 hours. */
  @ApiPropertyOptional() @IsOptional() @IsBoolean() remember?: boolean;
}

export class RefreshDto {
  /** Not needed by the website, which sends the key in its session cookie. */
  @ApiPropertyOptional() @IsOptional() @IsString() refreshToken?: string;
}

/** A 6-digit code from the authenticator app, or a backup code (XXXXX-XXXXX). */
export class MfaCodeDto {
  @ApiProperty() @IsString() @Length(6, 20) code: string;
}

export class MfaDisableDto {
  @IsString() @MaxLength(200) password: string;
  @IsString() @Length(6, 20) code: string;
}

export class PasskeyOptionsDto {
  @IsString() @MaxLength(200) password: string;
  @IsOptional() @IsString() @Length(6, 20) code?: string;
}

export class PasskeyRegisterDto {
  @IsString() @MaxLength(2000) ticket: string;
  @IsObject() response: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(60) name?: string;
}

export class PasskeyLoginDto {
  @IsString() @MaxLength(2000) ticket: string;
  @IsObject() response: Record<string, unknown>;
  @IsOptional() @IsBoolean() remember?: boolean;
}

export class PasskeyRenameDto {
  @IsString() @MaxLength(60) name: string;
}

export class ForgotPasswordDto {
  @IsString() @MaxLength(200) email: string;
}
export class ResetPasswordDto {
  @IsString() @MaxLength(200) token: string;
  @IsString() @MinLength(10) @MaxLength(128) password: string;
}
export class ChangePasswordDto {
  @IsString() currentPassword: string;
  @IsString() @MinLength(10) @MaxLength(128) newPassword: string;
}
export class VerifyEmailDto {
  @IsString() @MaxLength(200) token: string;
}

export class ChangeEmailDto {
  @IsEmail() @MaxLength(254) email: string;
  @IsString() @MaxLength(200) password: string;
}
