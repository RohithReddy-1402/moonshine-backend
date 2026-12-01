import { Category, Product, ProductVariant } from '@prisma/client';
import { percentOff, toRupees, toRupeesOrNull } from '../../common/utils/money.util';
import { AdminProductDto, CustomizationFieldDto, ProductDto, VariantDto } from './dto/product.dto';

export type ProductWithRelations = Product & { category: Category; variants: ProductVariant[] };

export const productInclude = {
  category: true,
  variants: { orderBy: { sortOrder: 'asc' as const } },
};

export function toVariantDto(v: ProductVariant): VariantDto {
  return {
    id: v.id,
    name: v.name,
    price: toRupees(v.pricePaise),
    salePrice: v.effectivePricePaise < v.pricePaise ? toRupees(v.effectivePricePaise) : null,
    stock: v.stock,
    sku: v.sku,
  };
}

export function toProductDto(p: ProductWithRelations): ProductDto {
  const onSale = p.effectivePricePaise < p.pricePaise;
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    category: p.category.slug,
    categoryId: p.categoryId,
    categoryName: p.category.name,
    subcategory: p.subcategory,
    description: p.description,
    price: toRupees(p.pricePaise),
    salePrice: onSale ? toRupees(p.effectivePricePaise) : null,
    discountPercent: percentOff(p.pricePaise, p.effectivePricePaise),
    isSale: onSale,
    images: p.images,
    stock: p.stock,
    variants: p.variants.map(toVariantDto),
    dimensions: p.dimensions,
    weight: p.weight,
    materials: p.materials,
    fragranceInfo: p.fragranceInfo,
    colorOptions: p.colorOptions,
    customizationFields: (p.customizationFields ?? []) as unknown as CustomizationFieldDto[],
    careInstructions: p.careInstructions,
    shippingInfo: p.shippingInfo,
    tags: p.tags,
    isFeatured: p.isFeatured,
    isBestseller: p.isBestseller,
    isNewArrival: p.isNewArrival,
    status: p.status,
    rating: p.ratingAvg,
    reviewCount: p.reviewCount,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export function toAdminProductDto(p: ProductWithRelations): AdminProductDto {
  return { ...toProductDto(p), manualSalePrice: toRupeesOrNull(p.salePricePaise) };
}
