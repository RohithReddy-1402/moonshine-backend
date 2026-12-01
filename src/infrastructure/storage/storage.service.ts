import { Injectable, Logger } from '@nestjs/common';
import { v2 as cloudinary } from 'cloudinary';
import { randomBytes } from 'crypto';
import { promises as fs } from 'fs';
import { join } from 'path';
import { AppConfig } from '../../config/app-config.service';

export interface StoredFile {
  url: string;
  key: string;
  bytes: number;
  contentType: string;
}

export const LOCAL_UPLOAD_DIR = join(process.cwd(), 'uploads');

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);

  constructor(private readonly config: AppConfig) {
    if (config.get('STORAGE_DRIVER') === 'cloudinary') {
      process.env.CLOUDINARY_URL = config.get('CLOUDINARY_URL');
      cloudinary.config({ secure: true });
    }
  }

  async put(buffer: Buffer, contentType: string, folder: string): Promise<StoredFile> {
    const key = `${folder}/${Date.now()}-${randomBytes(6).toString('hex')}.${EXTENSIONS[contentType] ?? 'bin'}`;
    if (this.config.get('STORAGE_DRIVER') === 'cloudinary') {
      return this.putCloudinary(buffer, contentType, folder, key);
    }
    return this.putLocal(buffer, contentType, key);
  }

  private async putLocal(buffer: Buffer, contentType: string, key: string): Promise<StoredFile> {
    const path = join(LOCAL_UPLOAD_DIR, key);
    await fs.mkdir(join(path, '..'), { recursive: true });
    await fs.writeFile(path, buffer);
    const base = this.config.get('PUBLIC_BASE_URL').replace(/\/$/, '');
    return { url: `${base}/uploads/${key}`, key, bytes: buffer.length, contentType };
  }

  private putCloudinary(buffer: Buffer, contentType: string, folder: string, key: string): Promise<StoredFile> {
    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: `moonshine/${folder}`, resource_type: 'image', overwrite: false },
        (error, result) => {
          if (error || !result) {
            this.logger.error({ err: error }, 'Cloudinary upload failed');
            return reject(error ?? new Error('Upload failed'));
          }
          resolve({ url: result.secure_url, key: result.public_id ?? key, bytes: result.bytes, contentType });
        },
      );
      stream.end(buffer);
    });
  }
}
