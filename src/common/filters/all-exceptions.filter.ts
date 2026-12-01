import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import { Response } from 'express';
import { AppException, ErrorDetail } from '../exceptions/app.exception';
import { ErrorCode } from '../exceptions/error-codes';
import { AppRequest } from '../types/request';

interface NormalizedError {
  status: number;
  code: string;
  message: string;
  details?: ErrorDetail[];
}

const STATUS_CODES: Record<number, ErrorCode> = {
  400: ErrorCode.BAD_REQUEST,
  401: ErrorCode.UNAUTHORIZED,
  403: ErrorCode.FORBIDDEN,
  404: ErrorCode.NOT_FOUND,
  409: ErrorCode.CONFLICT,
  413: ErrorCode.PAYLOAD_TOO_LARGE,
  415: ErrorCode.UNSUPPORTED_MEDIA_TYPE,
  429: ErrorCode.RATE_LIMITED,
  503: ErrorCode.SERVICE_UNAVAILABLE,
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<AppRequest>();
    const res = ctx.getResponse<Response>();
    const error = this.normalize(exception);

    if (error.status >= 500) {
      this.logger.error({ err: exception, requestId: req.id, path: req.url }, error.message);
    }

    if (res.headersSent) return;
    res.status(error.status).json({
      success: false,
      error: { code: error.code, message: error.message, ...(error.details?.length ? { details: error.details } : {}) },
      requestId: req.id,
    });
  }

  private normalize(exception: unknown): NormalizedError {
    if (exception instanceof AppException) {
      return { status: exception.getStatus(), code: exception.code, message: exception.message, details: exception.details };
    }
    if (exception instanceof ThrottlerException) {
      return { status: 429, code: ErrorCode.RATE_LIMITED, message: 'Too many requests. Please slow down and try again shortly.' };
    }
    if (exception instanceof HttpException) {
      return this.fromHttpException(exception);
    }
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      return this.fromPrisma(exception);
    }
    return { status: 500, code: ErrorCode.INTERNAL_ERROR, message: 'Something went wrong on our side. Please try again.' };
  }

  private fromHttpException(exception: HttpException): NormalizedError {
    const status = exception.getStatus();
    const body = exception.getResponse();
    const code = STATUS_CODES[status] ?? (status >= 500 ? ErrorCode.INTERNAL_ERROR : ErrorCode.BAD_REQUEST);
    if (typeof body === 'object' && body !== null && Array.isArray((body as { message?: unknown }).message)) {
      const messages = (body as { message: string[] }).message;
      return {
        status,
        code: ErrorCode.VALIDATION_FAILED,
        message: messages[0] ?? 'Request validation failed.',
        details: messages.map((m) => ({ field: m.split(' ')[0], message: m })),
      };
    }
    const message =
      typeof body === 'string' ? body : ((body as { message?: string }).message ?? exception.message);
    return { status, code, message };
  }

  private fromPrisma(exception: Prisma.PrismaClientKnownRequestError): NormalizedError {
    switch (exception.code) {
      case 'P2002': {
        const target = (exception.meta?.target as string[] | undefined)?.join(', ') ?? 'field';
        return { status: HttpStatus.CONFLICT, code: ErrorCode.CONFLICT, message: `A record with this ${target} already exists.` };
      }
      case 'P2025':
        return { status: HttpStatus.NOT_FOUND, code: ErrorCode.NOT_FOUND, message: 'The requested record was not found.' };
      case 'P2003':
        return { status: HttpStatus.CONFLICT, code: ErrorCode.CONFLICT, message: 'This record is referenced by other data.' };
      default:
        return { status: 500, code: ErrorCode.INTERNAL_ERROR, message: 'A database error occurred.' };
    }
  }
}
