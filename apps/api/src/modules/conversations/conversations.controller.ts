import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { ConversationsService } from './conversations.service';

class StartDto {
  @IsOptional() @IsString() professionalId?: string;
  @IsOptional() @IsString() requestId?: string;
}
class SendDto {
  @IsOptional() @IsString() @MaxLength(5000) body: string;
  @IsOptional() @IsString() attachmentKey?: string;
  /** A recorded voice message (uploaded with purpose "voice") and its length in seconds */
  @IsOptional() @IsString() voiceKey?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3600) durationSec?: number;
}

@ApiTags('conversations')
@ApiBearerAuth()
@Controller('conversations')
export class ConversationsController {
  constructor(private conversations: ConversationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.conversations.list(user);
  }

  /** Search in all my conversations: ?q=… */
  @Get('search')
  search(@CurrentUser() user: AuthUser, @Query('q') q: string) {
    return this.conversations.search(user, q);
  }

  @Post()
  start(@CurrentUser() user: AuthUser, @Body() dto: StartDto) {
    return this.conversations.start(user, dto);
  }

  @Post(':id/read')
  read(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.conversations.read(id, user);
  }

  @Get(':id/messages')
  messages(@CurrentUser() user: AuthUser, @Param('id') id: string, @Query('before') before?: string, @Query('after') after?: string, @Query('around') around?: string) {
    return this.conversations.messages(id, user, before, { after, around });
  }

  /** Search inside one conversation: ?q=… */
  @Get(':id/search')
  searchIn(@CurrentUser() user: AuthUser, @Param('id') id: string, @Query('q') q: string) {
    return this.conversations.search(user, q, id);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post(':id/messages')
  send(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SendDto) {
    return this.conversations.send(id, user, dto.body, dto.attachmentKey, dto.voiceKey ? { key: dto.voiceKey, durationSec: dto.durationSec } : undefined);
  }
}
