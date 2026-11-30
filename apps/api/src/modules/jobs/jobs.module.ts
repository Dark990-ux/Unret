import { Global, Module } from '@nestjs/common';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';
import { JobPhotosService } from './job-photos';

@Global()
@Module({ controllers: [JobsController], providers: [JobsService, JobPhotosService], exports: [JobsService, JobPhotosService] })
export class JobsModule {}
