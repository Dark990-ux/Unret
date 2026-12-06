import { MAX_MONEY_MINOR } from '../../common/money';
import { IsBoolean, IsDateString, IsIn, IsInt, IsLatitude, IsLongitude, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import { PageQuery } from '../../common/pagination';

export class JobsQuery extends PageQuery {
  @IsOptional() @IsIn(['customer', 'professional', 'company']) as?: string;
  @IsOptional() @IsIn(['upcoming', 'active', 'completed', 'cancelled', 'disputed', 'all']) filter?: string;
}

export class ProposeChangeDto {
  @IsOptional() @IsInt() @Min(0) @Max(MAX_MONEY_MINOR) priceMinor?: number;
  @IsOptional() @IsString() @Length(10, 5000) scope?: string;
  @IsOptional() @IsDateString() scheduledStartAt?: string;
  @IsOptional() @IsDateString() scheduledEndAt?: string;
  @IsString() @Length(5, 2000) reason: string;
}

export class RespondChangeDto {
  @IsIn(['accept', 'reject']) decision: 'accept' | 'reject';
}

export class OnMyWayDto {
  /** Minutes until arrival (the professional's estimate) */
  @IsInt() @Min(5) @Max(240) etaMinutes: number;
  /** Current position, only if the professional agreed to share it */
  @IsOptional() @IsLatitude() lat?: number;
  @IsOptional() @IsLongitude() lng?: number;
}
export class LocationDto {
  @IsLatitude() lat: number;
  @IsLongitude() lng: number;
}

export class JobPhotoDto {
  @IsString() @MaxLength(300) fileKey: string;
  @IsIn(['before', 'after']) phase: 'before' | 'after';
}
export class PortfolioRequestDto {
  /** How the photos are titled on the profile, e.g. "New bathroom tiles" (no names or addresses) */
  @IsString() @Length(3, 80) caption: string;
}
export class PortfolioAnswerDto {
  @IsBoolean() allow: boolean;
}

export class DeclineBookingDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class CancelJobDto {
  @IsString() @Length(5, 2000) reason: string;
}

export class DisputeDto {
  @IsString() @Length(5, 200) reason: string;
  @IsOptional() @IsString() @MaxLength(5000) details?: string;
}

export class AssignDto {
  @IsString() userId: string;
}
