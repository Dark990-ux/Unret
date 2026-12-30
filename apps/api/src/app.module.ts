import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { SupportModule } from './modules/support/support.module';
import { SiteModule } from './modules/site/site.module';
import { ThrottlerModule } from '@nestjs/throttler';
import { UserThrottlerGuard } from './common/user-throttler.guard';
import { AuditModule } from './common/audit.service';
import { ErrorsModule } from './modules/errors/errors.module';
import { AiModule } from './modules/ai/ai.module';
import { JwtAuthGuard, RolesGuard } from './common/guards';
import { PrismaModule } from './common/prisma.service';
import { HealthController } from './health.controller';
import { CronLeader } from './common/cron-leader';
import { sharedRedis } from './common/redis';
import { RedisThrottlerStorage } from './common/redis-throttler';
import { AdminModule } from './modules/admin/admin.module';
import { AuthModule } from './modules/auth/auth.module';
import { AvailabilityModule } from './modules/availability/availability.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { CompaniesModule } from './modules/companies/companies.module';
import { ConversationsModule } from './modules/conversations/conversations.module';
import { CountriesModule } from './modules/countries/countries.module';
import { FilesModule } from './modules/files/files.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { MatchingModule } from './modules/matching/matching.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OffersModule } from './modules/offers/offers.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { RebookModule } from './modules/rebook/rebook.module';
import { AddressesModule } from './modules/addresses/addresses.module';
import { OfferTemplatesModule } from './modules/offer-templates/offer-templates.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { ReferralsModule } from './modules/referrals/referrals.module';
import { BillingModule } from './modules/billing/billing.module';
import { PhoneModule } from './modules/phone/phone.module';
import { CustomerRatingsModule } from './modules/customer-ratings/customer-ratings.module';
import { ContactsModule } from './modules/contacts/contacts.module';
import { SeoModule } from './modules/seo/seo.module';
import { CouponsModule } from './modules/coupons/coupons.module';
import { EngagementModule } from './modules/engagement/engagement.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ProfessionalsModule } from './modules/professionals/professionals.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { ReportsModule } from './modules/reports/reports.module';
import { RequestsModule } from './modules/requests/requests.module';
import { ReviewsModule } from './modules/reviews/reviews.controller';
import { SchedulerModule } from './modules/scheduler/scheduler.service';
import { UsersModule } from './modules/users/users.module';
import { VerificationsModule } from './modules/verifications/verifications.module';

/**
 * Modular monolith (PRD §16). Each business module owns its controllers and services and
 * talks to others through exported services, so modules can be extracted later if needed.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    JwtModule.register({ global: true }),
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
      // Automated tests sign in many times a minute; the switch only works in test mode.
      skipIf: () => process.env.NODE_ENV === 'test' && process.env.THROTTLE_DISABLED === 'true',
      // With Redis the limits are shared by all API servers (ConfigModule above has loaded .env by now).
      ...(sharedRedis() ? { storage: new RedisThrottlerStorage(sharedRedis()!) } : {}),
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    AuditModule,
    ErrorsModule,
    AiModule,
    // Platform
    FilesModule,
    RealtimeModule,
    NotificationsModule,
    // Identity & users
    AuthModule,
    UsersModule,
    CountriesModule,
    CompaniesModule,
    // Marketplace & jobs
    CategoriesModule,
    AvailabilityModule,
    ProfessionalsModule,
    MatchingModule,
    RequestsModule,
    OffersModule,
    BookingsModule,
    RebookModule,
    AddressesModule,
    OfferTemplatesModule,
    DocumentsModule,
    ReferralsModule,
    BillingModule,
    PhoneModule,
    CustomerRatingsModule,
    ContactsModule,
    SeoModule,
    CouponsModule,
    EngagementModule,
    JobsModule,
    PaymentsModule,
    ReviewsModule,
    // Communication
    ConversationsModule,
    // Trust & safety, administration
    VerificationsModule,
    ReportsModule,
    AdminModule,
    SchedulerModule,
    SupportModule,
    SiteModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: UserThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    CronLeader,
  ],
})
export class AppModule {}
