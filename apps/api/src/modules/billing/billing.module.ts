import { Body, Controller, Get, Injectable, Module, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { AuditService } from '../../common/audit.service';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { requirePro } from '../../common/guards';
import { PrismaService } from '../../common/prisma.service';

/** The professional's business details, shown on work statements and monthly reports (name, CUI, address). */
class BillingDto {
  @IsString() @Length(2, 200) billingName: string;
  @IsOptional() @IsString() @MaxLength(20) billingVatCode?: string;
  @IsString() @Length(3, 300) billingAddress: string;
  @IsString() @Length(2, 120) billingCity: string;
  @IsString() @Length(2, 60) billingCounty: string;
}

@Injectable()
export class BillingService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async billing(user: AuthUser) {
    const pid = requirePro(user);
    const p = await this.prisma.professionalProfile.findUniqueOrThrow({ where: { id: pid }, select: { billingName: true, billingVatCode: true, billingAddress: true, billingCity: true, billingCounty: true, businessName: true, city: true, user: { select: { name: true } } } });
    return { billingName: p.billingName, billingVatCode: p.billingVatCode, billingAddress: p.billingAddress, billingCity: p.billingCity, billingCounty: p.billingCounty, suggestedName: p.businessName ?? p.user.name, suggestedCity: p.city, complete: !!(p.billingName && p.billingAddress && p.billingCity && p.billingCounty) };
  }

  async setBilling(user: AuthUser, dto: BillingDto) {
    const pid = requirePro(user);
    const vat = dto.billingVatCode?.replace(/\s+/g, '').toUpperCase() || null;
    await this.prisma.professionalProfile.update({ where: { id: pid }, data: { billingName: dto.billingName.trim(), billingVatCode: vat, billingAddress: dto.billingAddress.trim(), billingCity: dto.billingCity.trim(), billingCounty: dto.billingCounty.trim() } });
    await this.audit.log({ actorId: user.id, action: 'billing.update', entityType: 'ProfessionalProfile', entityId: pid });
    return this.billing(user);
  }
}

@ApiTags('professionals')
@ApiBearerAuth()
@Controller('professionals/me/billing')
export class BillingController {
  constructor(private service: BillingService) {}

  @Get()
  billing(@CurrentUser() u: AuthUser) {
    return this.service.billing(u);
  }

  @Put()
  setBilling(@CurrentUser() u: AuthUser, @Body() dto: BillingDto) {
    return this.service.setBilling(u, dto);
  }
}

@Module({ controllers: [BillingController], providers: [BillingService] })
export class BillingModule {}
