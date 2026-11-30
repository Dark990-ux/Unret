import Anthropic from '@anthropic-ai/sdk';
import { BadRequestException, Body, Controller, Get, Injectable, Logger, Module, Post, ServiceUnavailableException } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import sharp from 'sharp';
import { AuditService } from '../../common/audit.service';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { PrismaService } from '../../common/prisma.service';
import { CategoriesService } from '../categories/categories.service';
import { ErrorsService } from '../errors/errors.module';
import { StorageService } from '../files/storage.service';
import { CategoryOption, PhotoSuggestion, suggestionSchema, systemPrompt } from './photo-request';

/** Claude model used to read the photos (vision + structured output). */
export const PHOTO_MODEL = process.env.AI_PHOTO_MODEL || 'claude-opus-5-5';
/** How many photo suggestions one person may ask for per hour (each call costs money). */
export const PHOTO_SUGGESTIONS_PER_HOUR = Number(process.env.AI_PHOTO_PER_HOUR ?? 15);

class SuggestDto {
  /** Photos already uploaded with purpose "request" (POST /files). */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(4) @IsString({ each: true }) imageKeys: string[];
  /** Optional words from the customer ("it leaks when I open it"). */
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  @IsOptional() @IsIn(['ro', 'en']) locale?: 'ro' | 'en';
}

/**
 * "Start with a photo": the customer photographs the problem and Claude suggests the service, a title and
 * a description for the request. The customer always sees and edits the suggestion before posting.
 * Switched on when ANTHROPIC_API_KEY is set (and AI_PHOTO_SUGGESTIONS is not "off").
 */
@Injectable()
export class PhotoRequestService {
  private log = new Logger('PhotoRequest');
  private client: Anthropic | null = null;
  private categoriesCache: { at: number; locale: string; list: CategoryOption[] }[] = [];

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private categories: CategoriesService,
    private audit: AuditService,
    private errors: ErrorsService,
  ) {}

  get enabled() {
    return !!process.env.ANTHROPIC_API_KEY && process.env.AI_PHOTO_SUGGESTIONS !== 'off';
  }

  private anthropic() {
    this.client ??= new Anthropic({ timeout: 60_000, maxRetries: 1 });
    return this.client;
  }

  /** All bookable services (leaf categories) with their names in the person's language. */
  private async options(locale: string): Promise<CategoryOption[]> {
    const hit = this.categoriesCache.find((c) => c.locale === locale && Date.now() - c.at < 10 * 60e3);
    if (hit) return hit.list;
    const rows = await this.prisma.serviceCategory.findMany({ where: { isActive: true, parentId: { not: null } }, include: { translations: true, parent: { include: { translations: true } } }, orderBy: { sortOrder: 'asc' } });
    const list = rows.map((c) => ({ slug: c.slug, name: this.categories.pickName(c, locale).name, group: c.parent ? this.categories.pickName(c.parent, locale).name : '' }));
    this.categoriesCache = [...this.categoriesCache.filter((c) => c.locale !== locale), { at: Date.now(), locale, list }];
    return list;
  }

  /** Photos are shrunk to at most 1280 px (JPEG) before sending: enough to see the problem, small and quick. */
  private async image(key: string, userId: string) {
    const f = await this.storage.readOwned(key, userId, 'request');
    if (!f.mime.startsWith('image/')) throw new BadRequestException('Only photos can be analysed');
    const jpeg = await sharp(f.data).rotate().resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
    return { type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: jpeg.toString('base64') } };
  }

  async suggest(user: AuthUser, dto: SuggestDto) {
    if (!this.enabled) throw new ServiceUnavailableException('Photo suggestions are not available right now');
    const recent = await this.prisma.auditLog.count({ where: { actorId: user.id, action: 'ai.photo_suggest', createdAt: { gt: new Date(Date.now() - 3600e3) } } });
    if (recent >= PHOTO_SUGGESTIONS_PER_HOUR) throw new BadRequestException('You asked for many suggestions in the last hour. Please fill in the request yourself or try again later.');

    const locale = dto.locale ?? 'ro';
    const [categories, images] = await Promise.all([this.options(locale), Promise.all(dto.imageKeys.map((k) => this.image(k, user.id)))]);
    const started = Date.now();
    let response: Anthropic.Beta.BetaMessage;
    try {
      response = await this.anthropic().beta.messages.create({
        model: PHOTO_MODEL,
        max_tokens: 4000,
        // A quick, simple judgement: low effort keeps the wait short.
        output_config: { effort: 'low', format: { type: 'json_schema', schema: suggestionSchema(categories) } },
        // If the model declines for safety reasons, the API retries on a fallback model in the same call.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: systemPrompt(categories, locale),
        messages: [{ role: 'user', content: [...images, { type: 'text', text: dto.note?.trim() ? `Customer's note: ${dto.note.trim()}` : 'No note from the customer.' }] }],
      });
    } catch (e) {
      this.log.warn(`Claude request failed: ${(e as Error).message}`);
      if (!(e instanceof Anthropic.RateLimitError) && !(e instanceof Anthropic.BadRequestError)) {
        void this.errors.capture({ source: 'api', name: (e as Error).name, message: `Photo suggestion failed: ${(e as Error).message}`, where: 'POST /api/v1/ai/photo-request', userId: user.id, platform: 'server' });
      }
      throw new ServiceUnavailableException('We could not read the photo right now. Please fill in the request yourself.');
    }

    await this.audit.log({ actorId: user.id, action: 'ai.photo_suggest', entityType: 'User', entityId: user.id, metadata: { photos: images.length, ms: Date.now() - started, model: response.model, inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens, stop: response.stop_reason } });
    if (response.stop_reason === 'refusal') return { understood: false, suggestion: null };
    const text = response.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text;
    let s: PhotoSuggestion;
    try { s = JSON.parse(text ?? ''); } catch { throw new ServiceUnavailableException('We could not read the photo right now. Please fill in the request yourself.'); }
    if (!s.understood) return { understood: false, suggestion: null };

    const cat = await this.prisma.serviceCategory.findUnique({ where: { slug: s.categorySlug }, include: { translations: true } });
    return {
      understood: true,
      suggestion: {
        categoryId: cat?.id ?? null, categorySlug: s.categorySlug, categoryName: cat ? this.categories.pickName(cat, locale).name : null,
        title: s.title.slice(0, 140), description: s.description.slice(0, 5000), urgency: s.urgency, serviceMode: s.serviceMode,
        safetyWarning: s.safetyWarning || null, confidence: s.confidence,
      },
    };
  }
}

@ApiTags('ai')
@ApiBearerAuth()
@Controller('ai')
export class AiController {
  constructor(private photo: PhotoRequestService) {}

  /** Whether "start with a photo" is switched on (the app hides it otherwise). */
  @Get('status')
  status() {
    return { photoRequest: this.photo.enabled };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('photo-request')
  suggest(@CurrentUser() u: AuthUser, @Body() dto: SuggestDto) {
    return this.photo.suggest(u, dto);
  }
}

@Module({ controllers: [AiController], providers: [PhotoRequestService] })
export class AiModule {}
