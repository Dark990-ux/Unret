import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { AssignDto, CancelJobDto, DeclineBookingDto, DisputeDto, JobPhotoDto, LocationDto, OnMyWayDto, PortfolioAnswerDto, PortfolioRequestDto, JobsQuery, ProposeChangeDto, RespondChangeDto } from './jobs.dto';
import { JobsService } from './jobs.service';
import { JobPhotosService } from './job-photos';

@ApiTags('jobs')
@ApiBearerAuth()
@Controller('jobs')
export class JobsController {
  constructor(private jobs: JobsService, private photos: JobPhotosService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: JobsQuery) {
    return this.jobs.list(user, q);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobs.detail(user, id);
  }

  @Post(':id/start')
  start(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobs.start(user, id);
  }

  @Post(':id/on-my-way')
  onMyWay(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: OnMyWayDto) {
    return this.jobs.onMyWay(user, id, dto);
  }

  @Post(':id/location')
  location(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: LocationDto) {
    return this.jobs.location(user, id, dto);
  }

  @Post(':id/stop-sharing')
  stopSharing(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobs.stopSharing(user, id);
  }

  @Post(':id/decline-booking')
  declineBooking(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: DeclineBookingDto) {
    return this.jobs.declineBooking(user, id, dto.reason);
  }

  @Post(':id/photos')
  addPhoto(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: JobPhotoDto) {
    return this.photos.add(user, id, dto);
  }

  @Delete(':id/photos/:photoId')
  removePhoto(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('photoId') photoId: string) {
    return this.photos.remove(user, id, photoId);
  }

  @Post(':id/portfolio/request')
  portfolioRequest(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: PortfolioRequestDto) {
    return this.photos.request(user, id, dto.caption);
  }

  @Post(':id/portfolio/answer')
  portfolioAnswer(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: PortfolioAnswerDto) {
    return this.photos.answer(user, id, dto.allow);
  }

  @Post(':id/arrived')
  arrived(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobs.arrived(user, id);
  }

  @Post(':id/confirm-completion')
  confirm(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobs.confirmCompletion(user, id);
  }

  @Post(':id/cancel')
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CancelJobDto) {
    return this.jobs.cancel(user, id, dto.reason);
  }

  @Post(':id/changes')
  propose(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ProposeChangeDto) {
    return this.jobs.proposeChange(user, id, dto);
  }

  @Post(':id/changes/:changeId/respond')
  respond(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('changeId') changeId: string, @Body() dto: RespondChangeDto) {
    return this.jobs.respondChange(user, id, changeId, dto.decision);
  }

  @Post(':id/changes/:changeId/withdraw')
  withdrawChange(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('changeId') changeId: string) {
    return this.jobs.withdrawChange(user, id, changeId);
  }

  @Post(':id/disputes')
  dispute(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: DisputeDto) {
    return this.jobs.openDispute(user, id, dto);
  }

  @Post(':id/assign')
  assign(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AssignDto) {
    return this.jobs.assign(user, id, dto.userId);
  }
}
