import { Controller, HttpStatus, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator';
import { OptionalAuth, Public } from '../../common/decorators/auth.decorators';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AppException } from '../../common/exceptions/app.exception';
import { ErrorCode } from '../../common/exceptions/error-codes';
import { Principal } from '../../common/types/principal';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { detectImageType } from './image-signature.util';

class UploadedImageDto {
  url: string;
  bytes: number;
  contentType: string;
}

const MAX_BYTES = Number(process.env.UPLOAD_MAX_BYTES ?? 5 * 1024 * 1024);

@ApiTags('Uploads')
@Controller('uploads')
export class UploadsController {
  constructor(private readonly storage: StorageService) {}

  @Public()
  @OptionalAuth()
  @Post('images')
  @Throttle({ default: { limit: 20, ttl: 600_000 } })
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiOperation({ summary: 'Upload a JPEG, PNG, WebP or GIF image (max 5 MB)' })
  @ApiEnvelope(UploadedImageDto, { status: HttpStatus.CREATED })
  async upload(@UploadedFile() file?: Express.Multer.File, @CurrentUser() user?: Principal): Promise<UploadedImageDto> {
    if (!file) throw AppException.badRequest('Attach an image in the "file" field.');
    const type = detectImageType(file.buffer);
    if (!type) {
      throw new AppException(ErrorCode.UNSUPPORTED_MEDIA_TYPE, 'Only JPEG, PNG, WebP or GIF images are allowed.', HttpStatus.UNSUPPORTED_MEDIA_TYPE);
    }
    const folder = user?.typ === 'admin' ? 'products' : 'customer';
    const stored = await this.storage.put(file.buffer, type, folder);
    return { url: stored.url, bytes: stored.bytes, contentType: stored.contentType };
  }
}
