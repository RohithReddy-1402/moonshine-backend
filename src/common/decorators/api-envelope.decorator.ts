import { applyDecorators, HttpStatus, Type } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import { ReferenceObject, SchemaObject } from '@nestjs/swagger/dist/interfaces/open-api-spec.interface';
import { ErrorResponseDto, PageMetaDto } from '../dto/envelope.dto';

interface EnvelopeOptions {
  status?: HttpStatus;
  isArray?: boolean;
  paginated?: boolean;
  description?: string;
}

export function ApiEnvelope<T extends Type<unknown>>(model: T | null, options: EnvelopeOptions = {}) {
  const { status = HttpStatus.OK, isArray = false, paginated = false, description } = options;
  const data: SchemaObject | ReferenceObject = model
    ? isArray || paginated
      ? { type: 'array', items: { $ref: getSchemaPath(model) } }
      : { $ref: getSchemaPath(model) }
    : { type: 'object', nullable: true };
  const properties: Record<string, SchemaObject | ReferenceObject> = {
    success: { type: 'boolean', example: true },
    data,
  };
  if (paginated) properties.meta = { $ref: getSchemaPath(PageMetaDto) };
  const models = [PageMetaDto, ErrorResponseDto, ...(model ? [model] : [])];
  return applyDecorators(
    ApiExtraModels(...models),
    ApiResponse({ status, description, schema: { type: 'object', properties, required: ['success', 'data'] } }),
    ApiResponse({ status: 'default', description: 'Error', type: ErrorResponseDto }),
  );
}
