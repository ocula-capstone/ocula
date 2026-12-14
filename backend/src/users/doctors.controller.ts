import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface PublicDoctor {
  id: string;
  fullName: string;
  branches: { id: string; code: string; name: string }[];
}

/** The public website's Doctors page. Names and branches only: no phone, email or login details. */
@ApiTags('catalog')
@Public()
@Controller('catalog/optometrists')
export class DoctorsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({
    summary: 'Active optometrists and the branches they work at.',
  })
  @ApiOkResponse()
  async list(): Promise<PublicDoctor[]> {
    const rows = (await this.prisma.user.findMany({
      where: { role: 'optometrist', isActive: true },
      select: {
        id: true,
        fullName: true,
        branches: {
          select: { branch: { select: { id: true, code: true, name: true } } },
        },
      },
      orderBy: { fullName: 'asc' },
    })) as {
      id: string;
      fullName: string;
      branches: { branch: { id: string; code: string; name: string } }[];
    }[];
    return rows.map((d) => ({
      id: d.id,
      fullName: d.fullName,
      branches: d.branches
        .map(({ branch: b }) => ({ id: b.id, code: b.code, name: b.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }));
  }
}
