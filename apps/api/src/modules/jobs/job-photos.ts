import { BadRequestException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, forwardRef } from '@nestjs/common';
import { AuditService } from '../../common/audit.service';
import { AuthUser } from '../../common/decorators';
import { PrismaService } from '../../common/prisma.service';
import { StorageService } from '../files/storage.service';
import { NotificationsService } from '../notifications/notifications.service';
import { JobsService } from './jobs.service';

export const MAX_PHOTOS_PER_PHASE = 10;
const OPEN = ['ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED'];

/**
 * Before/after photos of a job. The professional takes them during the job; both parties see them on the job
 * (also useful if there is a disagreement). They appear on the professional's public profile only if the customer
 * allows it — never with the customer's name or address — and the customer can take that back at any time.
 */
@Injectable()
export class JobPhotosService {
  private log = new Logger('JobPhotos');
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private notifications: NotificationsService,
    private audit: AuditService,
    @Inject(forwardRef(() => JobsService)) private jobs: JobsService,
  ) {}

  /** For the job page. */
  async view(jobId: string) {
    const photos = await this.prisma.jobPhoto.findMany({ where: { jobId }, orderBy: { createdAt: 'asc' } });
    const published = await this.prisma.portfolioItem.count({ where: { jobId } });
    return { photos: photos.map((p) => ({ id: p.id, phase: p.phase, url: this.storage.signedUrl(p.fileKey), createdAt: p.createdAt })), published: published > 0 };
  }

  async add(user: AuthUser, jobId: string, dto: { fileKey: string; phase: 'before' | 'after' }) {
    const { job, role } = await this.jobs.access(user, jobId);
    if (role !== 'professional') throw new ForbiddenException('Only the professional can add photos');
    if (!OPEN.includes(job.status)) throw new BadRequestException('Photos can no longer be added to this job');
    this.storage.assertOwned(dto.fileKey, user.id, 'job');
    if ((await this.prisma.jobPhoto.count({ where: { jobId, phase: dto.phase } })) >= MAX_PHOTOS_PER_PHASE) throw new BadRequestException('Up to 10 photos before and 10 after');
    await this.prisma.jobPhoto.create({ data: { jobId, uploadedById: user.id, phase: dto.phase, fileKey: dto.fileKey } });
    return this.jobs.detail(user, jobId);
  }

  async remove(user: AuthUser, jobId: string, photoId: string) {
    const { role } = await this.jobs.access(user, jobId);
    const p = await this.prisma.jobPhoto.findUnique({ where: { id: photoId } });
    if (!p || p.jobId !== jobId) throw new NotFoundException('Photo not found');
    if (role !== 'professional' || p.uploadedById !== user.id) throw new ForbiddenException('Only the person who added it can remove it');
    await this.prisma.jobPhoto.delete({ where: { id: photoId } });
    await this.storage.remove(p.fileKey);
    return this.jobs.detail(user, jobId);
  }

  /** The professional asks the customer whether the photos may go on their profile. Asked once per job. */
  async request(user: AuthUser, jobId: string, caption: string) {
    const { job, role } = await this.jobs.access(user, jobId);
    if (role !== 'professional') throw new ForbiddenException('Only the professional can ask');
    if (!['IN_PROGRESS', 'COMPLETED'].includes(job.status)) throw new BadRequestException('You can ask once the work has started');
    if (job.portfolioConsent) throw new BadRequestException(job.portfolioConsent === 'refused' ? 'The customer prefers to keep these photos private' : 'You already asked');
    if (!(await this.prisma.jobPhoto.count({ where: { jobId, phase: 'after' } }))) throw new BadRequestException('Add at least one "after" photo first');
    await this.prisma.job.update({ where: { id: jobId }, data: { portfolioConsent: 'requested', portfolioCaption: caption.trim() } });
    const pro = await this.prisma.professionalProfile.findUniqueOrThrow({ where: { id: job.professionalId }, select: { businessName: true, user: { select: { name: true } } } });
    await this.notifications.notify({
      userId: job.customerId, type: 'JOB_STATUS_CHANGED', title: `${pro.businessName ?? pro.user.name} would like to show photos of your job`,
      body: `Only the before/after photos, as "${caption.trim()}". Never your name or address. You decide.`,
      data: { jobId, url: `/jobs/${jobId}` },
    });
    return this.jobs.detail(user, jobId);
  }

  /** The customer allows or refuses. Allowing publishes right away for finished jobs, otherwise when the job is completed. */
  async answer(user: AuthUser, jobId: string, allow: boolean) {
    const { job, role } = await this.jobs.access(user, jobId);
    if (role !== 'customer') throw new ForbiddenException('Only the customer can decide');
    if (job.portfolioConsent !== 'requested' && !(job.portfolioConsent === 'granted' && !allow)) throw new BadRequestException('Nothing to answer');
    await this.prisma.job.update({ where: { id: jobId }, data: { portfolioConsent: allow ? 'granted' : 'refused', portfolioDecidedAt: new Date() } });
    await this.audit.log({ actorId: user.id, action: allow ? 'portfolio.consent' : 'portfolio.refuse', entityType: 'Job', entityId: jobId });
    if (allow) await this.publish(jobId);
    else await this.unpublish(jobId);
    const pro = await this.prisma.professionalProfile.findUniqueOrThrow({ where: { id: job.professionalId }, select: { userId: true } });
    await this.notifications.notify({
      userId: pro.userId, type: 'JOB_STATUS_CHANGED',
      title: allow ? 'The customer allowed the photos ✓' : 'The customer prefers to keep the photos private',
      body: allow ? `"${job.request.title}": the before/after photos are on your profile${job.status === 'COMPLETED' ? '' : ' once the job is completed'}.` : `"${job.request.title}": the photos stay only on the job.`,
      data: { jobId, url: `/jobs/${jobId}` },
    });
    return this.jobs.detail(user, jobId);
  }

  /** Copies the first "after" photo (and the first "before" one) to the professional's public portfolio. */
  async publish(jobId: string) {
    const job = await this.prisma.job.findUniqueOrThrow({ where: { id: jobId }, include: { professional: { select: { id: true, userId: true } }, request: { select: { categoryId: true } } } });
    if (job.status !== 'COMPLETED' || job.portfolioConsent !== 'granted') return false;
    if (await this.prisma.portfolioItem.count({ where: { jobId } })) return true;
    const [after, before] = await Promise.all([
      this.prisma.jobPhoto.findFirst({ where: { jobId, phase: 'after' }, orderBy: { createdAt: 'asc' } }),
      this.prisma.jobPhoto.findFirst({ where: { jobId, phase: 'before' }, orderBy: { createdAt: 'asc' } }),
    ]);
    if (!after) return false;
    if ((await this.prisma.portfolioItem.count({ where: { professionalId: job.professionalId } })) >= 50) { this.log.warn(`Portfolio full for ${job.professionalId}`); return false; }
    const owner = job.professional.userId;
    const fileKey = await this.storage.copy(after.fileKey, owner, 'portfolio');
    const beforeFileKey = before ? await this.storage.copy(before.fileKey, owner, 'portfolio') : null;
    await this.prisma.portfolioItem.create({ data: { professionalId: job.professionalId, categoryId: job.request.categoryId, title: job.portfolioCaption || 'Before and after', fileKey, beforeFileKey, jobId } });
    await this.audit.log({ action: 'portfolio.publish_job', entityType: 'Job', entityId: jobId });
    return true;
  }

  async unpublish(jobId: string) {
    const items = await this.prisma.portfolioItem.findMany({ where: { jobId } });
    for (const i of items) {
      await this.prisma.portfolioItem.delete({ where: { id: i.id } });
      await this.storage.remove(i.fileKey);
      if (i.beforeFileKey) await this.storage.remove(i.beforeFileKey);
    }
  }
}
