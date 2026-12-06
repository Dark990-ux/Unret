import { MAX_MONEY_MINOR } from '../../common/money';
import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OfferPriceType, OfferTemplate } from '@prisma/client';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';
import { AuditService } from '../../common/audit.service';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { requirePro } from '../../common/guards';
import { PrismaService } from '../../common/prisma.service';
import { CategoriesService } from '../categories/categories.service';

export const MAX_TEMPLATES = 30;

class TemplateDto {
  @IsString() @Length(2, 60) name: string;
  @IsOptional() @IsUUID() categoryId?: string | null;
  @IsInt() @Min(0) @Max(MAX_MONEY_MINOR) priceMinor: number;
  @IsEnum(OfferPriceType) priceType: OfferPriceType;
  @IsString() @Length(10, 5000) description: string;
  @IsBoolean() materialsIncluded: boolean;
  @IsOptional() @IsString() @MaxLength(1000) materialsNote?: string;
  @IsOptional() @IsString() @MaxLength(1000) additionalExpenses?: string;
  @IsOptional() @IsInt() @Min(10) @Max(50) depositPercent?: number | null;
  @IsOptional() @IsString() @MaxLength(200) depositNote?: string;
  @IsOptional() @IsInt() @Min(15) @Max(24 * 60) durationMinutes?: number | null;
  @IsOptional() @IsString() @MaxLength(2000) message?: string;
}
class TemplatesQuery {
  /** Show the templates for this request's service first */
  @IsOptional() @IsUUID() requestId?: string;
}

/**
 * Offer templates: a professional saves the offers they send again and again and fills the offer form with one tap.
 * For a request, templates for its service come first, then the most used.
 */
@Injectable()
export class OfferTemplatesService {
  constructor(private prisma: PrismaService, private categories: CategoriesService, private audit: AuditService) {}

  private async view(rows: (OfferTemplate & { category: any })[], userId: string) {
    const locale = (await this.prisma.user.findUnique({ where: { id: userId }, select: { preferredLanguage: true } }))?.preferredLanguage ?? 'ro';
    return rows.map(({ category, professionalId: _p, ...t }) => ({ ...t, categoryName: category ? this.categories.pickName(category, locale).name : null }));
  }

  async list(user: AuthUser, q: TemplatesQuery) {
    const pid = requirePro(user);
    const rows = await this.prisma.offerTemplate.findMany({
      where: { professionalId: pid },
      include: { category: { include: { translations: true } } },
      orderBy: [{ useCount: 'desc' }, { lastUsedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
    });
    if (q.requestId) {
      const req = await this.prisma.serviceRequest.findUnique({ where: { id: q.requestId }, select: { categoryId: true } });
      if (req) rows.sort((a, b) => Number(b.categoryId === req.categoryId) - Number(a.categoryId === req.categoryId));
    }
    return this.view(rows, user.id);
  }

  private data(dto: TemplateDto) {
    return {
      name: dto.name.trim(), categoryId: dto.categoryId || null, priceMinor: dto.priceMinor, priceType: dto.priceType, description: dto.description.trim(),
      materialsIncluded: dto.materialsIncluded, materialsNote: dto.materialsNote?.trim() || null, additionalExpenses: dto.additionalExpenses?.trim() || null,
      depositPercent: dto.depositPercent ?? null, depositNote: dto.depositPercent ? dto.depositNote?.trim() || null : null,
      durationMinutes: dto.durationMinutes ?? null, message: dto.message?.trim() || null,
    };
  }

  private async checkCategory(pid: string, categoryId?: string | null) {
    if (!categoryId) return;
    const s = await this.prisma.professionalService.findUnique({ where: { professionalId_categoryId: { professionalId: pid, categoryId } } });
    if (!s) throw new BadRequestException('Choose one of the services you offer');
  }

  async create(user: AuthUser, dto: TemplateDto) {
    const pid = requirePro(user);
    if ((await this.prisma.offerTemplate.count({ where: { professionalId: pid } })) >= MAX_TEMPLATES)
      throw new BadRequestException('You can keep up to 30 templates. Delete one you no longer use.');
    await this.checkCategory(pid, dto.categoryId);
    const t = await this.prisma.offerTemplate.create({ data: { professionalId: pid, ...this.data(dto) } });
    await this.audit.log({ actorId: user.id, action: 'offer_template.create', entityType: 'OfferTemplate', entityId: t.id });
    return this.list(user, {});
  }

  async update(user: AuthUser, id: string, dto: TemplateDto) {
    const pid = requirePro(user);
    await this.own(pid, id);
    await this.checkCategory(pid, dto.categoryId);
    await this.prisma.offerTemplate.update({ where: { id }, data: this.data(dto) });
    return this.list(user, {});
  }

  async remove(user: AuthUser, id: string) {
    const pid = requirePro(user);
    await this.own(pid, id);
    await this.prisma.offerTemplate.delete({ where: { id } });
    return this.list(user, {});
  }

  private async own(pid: string, id: string) {
    const t = await this.prisma.offerTemplate.findUnique({ where: { id } });
    if (!t || t.professionalId !== pid) throw new NotFoundException('Template not found');
    return t;
  }
}

@ApiTags('offers')
@ApiBearerAuth()
@Controller('offer-templates')
export class OfferTemplatesController {
  constructor(private templates: OfferTemplatesService) {}

  @Get()
  list(@CurrentUser() u: AuthUser, @Query() q: TemplatesQuery) {
    return this.templates.list(u, q);
  }

  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: TemplateDto) {
    return this.templates.create(u, dto);
  }

  @Patch(':id')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TemplateDto) {
    return this.templates.update(u, id, dto);
  }

  @Delete(':id')
  @HttpCode(200)
  remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.templates.remove(u, id);
  }
}

@Module({ controllers: [OfferTemplatesController], providers: [OfferTemplatesService] })
export class OfferTemplatesModule {}
