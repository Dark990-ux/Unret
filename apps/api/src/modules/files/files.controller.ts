import { BadRequestException, Controller, Get, Headers, Param, Post, Query, Res, UploadedFile, UseInterceptors, Body } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { AuthUser, CurrentUser, Public } from '../../common/decorators';
import { FilePurpose, StorageService } from './storage.service';

@ApiTags('files')
@Controller('files')
export class FilesController {
  constructor(private storage: StorageService) {}

  @Post()
  @ApiBearerAuth()
  // Uploads use disk space: at most 60 files in 10 minutes (photos, documents and voice messages together).
  @Throttle({ default: { limit: 60, ttl: 600_000 } })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  async upload(@CurrentUser() user: AuthUser, @UploadedFile() file: Express.Multer.File, @Body('purpose') purpose: FilePurpose) {
    if (!file) throw new BadRequestException('No file uploaded');
    const stored = await this.storage.put(user.id, purpose, file);
    return { ...stored, url: this.storage.signedUrl(stored.key) };
  }

  @Public()
  @Get('*')
  async download(@Param('0') key: string, @Query('exp') exp: string, @Query('sig') sig: string, @Res() res: Response, @Headers('range') range?: string) {
    const file = await this.storage.read(decodeURIComponent(key), Number(exp), sig);
    res.setHeader('Content-Type', file.mime);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.name)}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=600');
    if (file.mime === 'image/svg+xml') res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    res.setHeader('Accept-Ranges', 'bytes');
    // Audio players (Safari and iPhones above all) ask for byte ranges and won't play a voice message without them.
    const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
    if (m && (m[1] || m[2])) {
      const size = file.data.length;
      let start = m[1] ? Number(m[1]) : size - Number(m[2]);
      let end = m[1] && m[2] ? Number(m[2]) : size - 1;
      start = Math.max(0, start);
      end = Math.min(end, size - 1);
      if (start > end || start >= size) {
        res.status(416).setHeader('Content-Range', `bytes */${size}`);
        return res.end();
      }
      res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
      return res.send(file.data.subarray(start, end + 1));
    }
    res.send(file.data);
  }
}
