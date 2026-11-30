import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SavedAddress } from '@prisma/client';
import { citiesFor } from '@unret/shared';
import { IsBoolean, IsIn, IsLatitude, IsLongitude, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { AuditService } from '../../common/audit.service';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { PrismaService } from '../../common/prisma.service';

export const MAX_ADDRESSES = 10;
const KINDS = ['home', 'work', 'family', 'other'] as const;

class AddressDto {
  @IsOptional() @IsIn(KINDS) kind?: (typeof KINDS)[number];
  @IsOptional() @IsString() @MaxLength(40) label?: string;
  @IsString() @Length(2, 120) city: string;
  @IsOptional() @IsLatitude() lat?: number;
  @IsOptional() @IsLongitude() lng?: number;
  @IsOptional() @IsString() @MaxLength(300) addressText?: string;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}
class UpdateAddressDto {
  @IsOptional() @IsIn(KINDS) kind?: (typeof KINDS)[number];
  @IsOptional() @IsString() @MaxLength(40) label?: string;
  @IsOptional() @IsString() @Length(2, 120) city?: string;
  @IsOptional() @IsLatitude() lat?: number;
  @IsOptional() @IsLongitude() lng?: number;
  @IsOptional() @IsString() @MaxLength(300) addressText?: string;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}

/**
 * The customer's address book: "🏠 Home", "🏢 Office", "👪 Parents"… picked in one tap when posting a request
 * or booking. One address is the default (pre-selected). Deleted with the account, included in "Download my data".
 */
@Injectable()
export class AddressesService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  /** Coordinates: as given, else the centre of the city (enough for matching by distance). */
  private async coords(userId: string, city: string, lat?: number | null, lng?: number | null) {
    if (lat != null && lng != null) return { lat, lng };
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { countryCode: true } });
    const c = citiesFor(u.countryCode).find((x) => x.name.toLowerCase() === city.trim().toLowerCase());
    if (!c) throw new BadRequestException('Please choose a city from the list');
    return { lat: c.lat, lng: c.lng };
  }

  private view = (a: SavedAddress, countryCode: string) => {
    // Older entries (copied from the profile) may lack coordinates: use the city's.
    const c = a.lat == null || a.lng == null ? citiesFor(countryCode).find((x) => x.name === a.city) : null;
    return { id: a.id, kind: a.kind, label: a.label, city: a.city, lat: a.lat ?? c?.lat ?? null, lng: a.lng ?? c?.lng ?? null, addressText: a.addressText, isDefault: a.isDefault };
  };

  async list(userId: string) {
    const [u, rows] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { countryCode: true } }),
      this.prisma.savedAddress.findMany({ where: { userId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }),
    ]);
    return rows.map((a) => this.view(a, u.countryCode));
  }

  async create(userId: string, dto: AddressDto) {
    const count = await this.prisma.savedAddress.count({ where: { userId } });
    if (count >= MAX_ADDRESSES) throw new BadRequestException('You can save up to 10 addresses. Delete one you no longer use.');
    const { lat, lng } = await this.coords(userId, dto.city, dto.lat, dto.lng);
    const isDefault = count === 0 || !!dto.isDefault;
    const a = await this.prisma.$transaction(async (tx) => {
      if (isDefault) await tx.savedAddress.updateMany({ where: { userId }, data: { isDefault: false } });
      return tx.savedAddress.create({ data: { userId, kind: dto.kind ?? 'other', label: dto.label?.trim() || null, city: dto.city.trim(), lat, lng, addressText: dto.addressText?.trim() || null, isDefault } });
    });
    await this.audit.log({ actorId: userId, action: 'address.create', entityType: 'SavedAddress', entityId: a.id });
    return this.list(userId);
  }

  async update(userId: string, id: string, dto: UpdateAddressDto) {
    const a = await this.own(userId, id);
    const city = dto.city ?? a.city;
    const moved = dto.city !== undefined || dto.lat !== undefined || dto.lng !== undefined;
    const pos = moved ? await this.coords(userId, city, dto.lat, dto.lng) : {};
    await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) await tx.savedAddress.updateMany({ where: { userId, id: { not: id } }, data: { isDefault: false } });
      await tx.savedAddress.update({
        where: { id },
        data: {
          kind: dto.kind, label: dto.label !== undefined ? dto.label.trim() || null : undefined, city: dto.city?.trim(), ...pos,
          addressText: dto.addressText !== undefined ? dto.addressText.trim() || null : undefined,
          // The default can be moved to another address, not just switched off.
          isDefault: dto.isDefault ? true : undefined,
        },
      });
    });
    return this.list(userId);
  }

  async remove(userId: string, id: string) {
    const a = await this.own(userId, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.savedAddress.delete({ where: { id } });
      if (a.isDefault) {
        const next = await tx.savedAddress.findFirst({ where: { userId }, orderBy: { createdAt: 'asc' } });
        if (next) await tx.savedAddress.update({ where: { id: next.id }, data: { isDefault: true } });
      }
    });
    await this.audit.log({ actorId: userId, action: 'address.delete', entityType: 'SavedAddress', entityId: id });
    return this.list(userId);
  }

  private async own(userId: string, id: string) {
    const a = await this.prisma.savedAddress.findUnique({ where: { id } });
    if (!a || a.userId !== userId) throw new NotFoundException('Address not found');
    return a;
  }
}

@ApiTags('users')
@ApiBearerAuth()
@Controller('users/me/addresses')
export class AddressesController {
  constructor(private addresses: AddressesService) {}

  @Get()
  list(@CurrentUser() u: AuthUser) {
    return this.addresses.list(u.id);
  }

  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: AddressDto) {
    return this.addresses.create(u.id, dto);
  }

  @Patch(':id')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAddressDto) {
    return this.addresses.update(u.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(200)
  remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.addresses.remove(u.id, id);
  }
}

@Module({ controllers: [AddressesController], providers: [AddressesService] })
export class AddressesModule {}
