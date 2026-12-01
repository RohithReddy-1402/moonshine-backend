import { Injectable } from '@nestjs/common';
import { Category } from '@prisma/client';
import { AppException } from '../../common/exceptions/app.exception';
import { slugify } from '../../common/utils/text.util';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CategoryDto, CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async listPublic(): Promise<CategoryDto[]> {
    const rows = await this.prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { products: { where: { deletedAt: null, status: { not: 'hidden' } } } } } },
    });
    return rows.map((c) => ({ ...toDto(c), productCount: c._count.products }));
  }

  async listAdmin(): Promise<CategoryDto[]> {
    const rows = await this.prisma.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { products: { where: { deletedAt: null } } } } },
    });
    return rows.map((c) => ({ ...toDto(c), productCount: c._count.products }));
  }

  async resolve(idOrSlug: string): Promise<Category> {
    const c = await this.prisma.category.findFirst({ where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] } });
    if (!c) throw AppException.notFound('Category', idOrSlug);
    return c;
  }

  async create(dto: CreateCategoryDto): Promise<CategoryDto> {
    const slug = dto.slug ?? slugify(dto.name);
    const clash = await this.prisma.category.findFirst({ where: { OR: [{ slug }, { name: { equals: dto.name, mode: 'insensitive' } }] } });
    if (clash) throw AppException.conflict(`Category "${dto.name}" already exists.`);
    return toDto(await this.prisma.category.create({ data: { ...dto, slug } }));
  }

  async update(idOrSlug: string, dto: UpdateCategoryDto): Promise<CategoryDto> {
    const c = await this.resolve(idOrSlug);
    return toDto(await this.prisma.category.update({ where: { id: c.id }, data: dto }));
  }

  async remove(idOrSlug: string): Promise<Category> {
    const c = await this.resolve(idOrSlug);
    const inUse = await this.prisma.product.count({ where: { categoryId: c.id, deletedAt: null } });
    if (inUse) throw AppException.conflict(`Move or delete the ${inUse} product(s) in "${c.name}" first.`);
    await this.prisma.product.deleteMany({ where: { categoryId: c.id, deletedAt: { not: null } } });
    return this.prisma.category.delete({ where: { id: c.id } });
  }
}

function toDto(c: Category): CategoryDto {
  return { id: c.id, name: c.name, slug: c.slug, description: c.description, image: c.image, sortOrder: c.sortOrder, isActive: c.isActive };
}
