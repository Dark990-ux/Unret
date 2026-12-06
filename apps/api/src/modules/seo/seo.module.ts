import { Controller, Get, Injectable, Module, NotFoundException, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CITIES, seoService, seoSlug } from '@unret/shared';
import { Public } from '../../common/decorators';
import { haversineKm } from '../../common/geo';
import { PrismaService } from '../../common/prisma.service';
import { StorageService } from '../files/storage.service';
import { CategoriesService } from '../categories/categories.service';

const TTL = 10 * 60e3;
const COUNTRY = 'RO';

type Service = { categoryId: string; categorySlug: string; name: string; group: string; groupSlug: string; url: string; title: string; plural: string; description: string | null };
type ProRow = { id: string; name: string; avatarKey: string | null; headline: string | null; city: string | null; baseLat: number | null; baseLng: number | null; radius: number; ratingAvg: number; ratingCount: number; completedJobs: number; price: { minor: number; type: string } | null; instantBook: boolean; identity: boolean; business: boolean };

/**
 * Data for the public search pages ("Electrician în Cluj-Napoca"): which professionals serve the city, prices,
 * ratings and recent reviews — only public information. Cached for 10 minutes; the website pages are rebuilt hourly.
 */
@Injectable()
export class SeoService {
  private cache = new Map<string, { at: number; value: unknown }>();
  constructor(private prisma: PrismaService, private storage: StorageService, private categories: CategoriesService) {}

  private async cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return hit.value as T;
    const value = await fn();
    this.cache.set(key, { at: Date.now(), value });
    return value;
  }

  /** All bookable services with their page address (Romanian). */
  services() {
    return this.cached('services', async () => {
      const rows = await this.prisma.serviceCategory.findMany({ where: { isActive: true, parentId: { not: null }, slug: { notIn: ['other', 'other-services'] } }, include: { translations: true, parent: { include: { translations: true } } }, orderBy: [{ parent: { sortOrder: 'asc' } }, { sortOrder: 'asc' }] });
      const ro = (c: { translations: { locale: string; name: string; description: string | null }[] }) => c.translations.find((t) => t.locale === 'ro') ?? c.translations[0];
      return rows.map((c): Service => {
        const s = seoService(c.slug, ro(c)?.name ?? c.slug);
        return { categoryId: c.id, categorySlug: c.slug, name: ro(c)?.name ?? c.slug, group: c.parent ? ro(c.parent)?.name ?? '' : '', groupSlug: c.parent?.slug ?? '', url: s.url, title: s.title, plural: s.plural, description: ro(c)?.description ?? null };
      });
    });
  }

  private cities() {
    return CITIES.filter((c) => c.countryCode === COUNTRY).map((c) => ({ ...c, slug: seoSlug(c.name) }));
  }

  /** Public professionals offering a service, with where they work. */
  private pros(categoryId: string) {
    return this.cached(`pros:${categoryId}`, async () => {
      const rows = await this.prisma.professionalProfile.findMany({
        where: { visibility: 'PUBLIC', countryCode: COUNTRY, user: { status: 'ACTIVE' }, services: { some: { categoryId } } },
        // Landing pages show the best few per city: the best-rated 5,000 per service are plenty for that.
        orderBy: [{ ratingCount: 'desc' }, { id: 'asc' }],
        take: 5000,
        include: { user: { select: { name: true, avatarKey: true } }, services: { where: { categoryId } }, verifications: { where: { status: 'APPROVED', OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, select: { type: true, categoryId: true } } },
      });
      // Regulated services (e.g. electrical work) list only professionals holding the required verified qualification.
      const { required } = await this.categories.getForCountry(categoryId, COUNTRY);
      const allowed = rows.filter((p) => required.every((type) => p.verifications.some((v) => v.type === type && (type !== 'QUALIFICATION' || v.categoryId === null || v.categoryId === categoryId))));
      return allowed.map((p): ProRow => {
        const s = p.services[0];
        return {
          id: p.id, name: p.businessName ?? p.user.name, avatarKey: p.user.avatarKey, headline: p.headline, city: p.city, baseLat: p.baseLat, baseLng: p.baseLng, radius: p.serviceRadiusKm,
          ratingAvg: p.ratingAvg, ratingCount: p.ratingCount, completedJobs: p.completedJobs,
          price: s?.indicativePriceMinor && s.pricingType !== 'ON_REQUEST' ? { minor: s.indicativePriceMinor, type: s.pricingType } : null,
          instantBook: !!(s?.instantBook && s.pricingType === 'FIXED' && s.indicativePriceMinor && s.durationMinutes && p.acceptingRequests),
          identity: p.verifications.some((v) => v.type === 'IDENTITY'), business: p.verifications.some((v) => v.type === 'BUSINESS'),
        };
      });
    });
  }

  private serves(p: ProRow, city: { lat: number; lng: number }) {
    return p.baseLat != null && p.baseLng != null && haversineKm(city.lat, city.lng, p.baseLat, p.baseLng) <= p.radius + 5;
  }

  /** Best first: rating (with few reviews pulled towards average), then experience. */
  private rank(list: ProRow[]) {
    const score = (p: ProRow) => (4 * 3 + p.ratingAvg * p.ratingCount) / (3 + p.ratingCount) + Math.min(p.completedJobs, 50) / 100;
    return [...list].sort((a, b) => score(b) - score(a));
  }

  private stats(list: ProRow[]) {
    const prices = list.filter((p) => p.price && p.price.type !== 'HOURLY').map((p) => p.price!.minor).sort((a, b) => a - b);
    const hourly = list.filter((p) => p.price?.type === 'HOURLY').map((p) => p.price!.minor).sort((a, b) => a - b);
    const rated = list.filter((p) => p.ratingCount > 0);
    const median = (a: number[]) => (a.length ? a[Math.floor((a.length - 1) / 2)] : null);
    return {
      professionals: list.length,
      priceFromMinor: prices[0] ?? null, priceMedianMinor: median(prices), hourlyFromMinor: hourly[0] ?? null,
      ratingAvg: rated.length ? Math.round((rated.reduce((a, p) => a + p.ratingAvg * p.ratingCount, 0) / rated.reduce((a, p) => a + p.ratingCount, 0)) * 10) / 10 : null,
      reviews: rated.reduce((a, p) => a + p.ratingCount, 0),
      instantBook: list.filter((p) => p.instantBook).length,
    };
  }

  private card(p: ProRow) {
    const { avatarKey, baseLat: _a, baseLng: _b, radius: _r, ...rest } = p;
    return { ...rest, avatarUrl: this.storage.signedUrl(avatarKey) };
  }

  private async reviews(categoryId: string, proIds: string[]) {
    if (!proIds.length) return [];
    const rows = await this.prisma.review.findMany({
      where: { professionalId: { in: proIds }, status: 'PUBLISHED', text: { not: null }, job: { request: { categoryId } } },
      orderBy: { createdAt: 'desc' }, take: 4,
      include: { customer: { select: { name: true } }, professional: { select: { id: true, businessName: true, user: { select: { name: true } } } } },
    });
    return rows.map((r) => ({ overall: r.overall, text: r.text!.slice(0, 280), date: r.createdAt, author: r.customer.name.split(/\s+/)[0], professionalId: r.professional.id, professional: r.professional.businessName ?? r.professional.user.name }));
  }

  async landing(serviceUrl: string, citySlug?: string) {
    const service = (await this.services()).find((s) => s.url === serviceUrl);
    if (!service) throw new NotFoundException('Service not found');
    const all = await this.pros(service.categoryId);
    const cities = this.cities();
    const related = (await this.services()).filter((s) => s.groupSlug === service.groupSlug && s.categoryId !== service.categoryId).slice(0, 8).map(({ url, title }) => ({ url, title }));
    if (!citySlug) {
      // The service in all of Romania: cities with professionals, best first.
      const byCity = cities.map((c) => ({ name: c.name, slug: c.slug, professionals: all.filter((p) => this.serves(p, c)).length })).sort((a, b) => b.professionals - a.professionals || a.name.localeCompare(b.name, 'ro'));
      return { service, city: null, stats: this.stats(all), professionals: this.rank(all).slice(0, 12).map((p) => this.card(p)), reviews: await this.reviews(service.categoryId, all.map((p) => p.id)), cities: byCity, related, nearby: [] };
    }
    const city = cities.find((c) => c.slug === citySlug);
    if (!city) throw new NotFoundException('City not found');
    const here = this.rank(all.filter((p) => this.serves(p, city)));
    const nearby = cities.filter((c) => c.slug !== city.slug).map((c) => ({ name: c.name, slug: c.slug, km: Math.round(haversineKm(city.lat, city.lng, c.lat, c.lng)) })).sort((a, b) => a.km - b.km).slice(0, 6);
    return {
      service, city: { name: city.name, slug: city.slug }, stats: this.stats(here),
      professionals: here.slice(0, 12).map((p) => this.card(p)),
      reviews: await this.reviews(service.categoryId, here.map((p) => p.id)),
      cities: [], related, nearby,
    };
  }

  /** For the sitemap: service pages, and service+city pages that have at least one professional. */
  async sitemap() {
    return this.cached('sitemap', async () => {
      const services = await this.services();
      const cities = this.cities();
      const pages: { path: string; professionals: number }[] = [];
      for (const s of services) {
        const pros = await this.pros(s.categoryId);
        pages.push({ path: `/servicii/${s.url}`, professionals: pros.length });
        for (const c of cities) {
          const n = pros.filter((p) => this.serves(p, c)).length;
          if (n > 0) pages.push({ path: `/servicii/${s.url}/${c.slug}`, professionals: n });
        }
      }
      return pages;
    });
  }
}

@ApiTags('seo')
@Controller('seo')
export class SeoController {
  constructor(private seo: SeoService) {}

  @Public()
  @Get('services')
  services() {
    return this.seo.services();
  }

  @Public()
  @Get('landing')
  landing(@Query('service') service: string, @Query('city') city?: string) {
    return this.seo.landing(String(service ?? ''), city ? String(city) : undefined);
  }

  @Public()
  @Get('sitemap')
  sitemap() {
    return this.seo.sitemap();
  }
}

@Module({ controllers: [SeoController], providers: [SeoService] })
export class SeoModule {}
