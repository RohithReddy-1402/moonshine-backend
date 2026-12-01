import { HttpException, HttpStatus } from '@nestjs/common';
import { ErrorCode } from './error-codes';

export interface ErrorDetail {
  field?: string;
  message: string;
  [key: string]: unknown;
}

export class AppException extends HttpException {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    status: HttpStatus,
    public readonly details?: ErrorDetail[],
  ) {
    super({ code, message, details }, status);
  }

  static notFound(entity: string, id?: string): AppException {
    return new AppException(
      ErrorCode.NOT_FOUND,
      id ? `${entity} "${id}" was not found.` : `${entity} was not found.`,
      HttpStatus.NOT_FOUND,
    );
  }

  static conflict(message: string, details?: ErrorDetail[]): AppException {
    return new AppException(ErrorCode.CONFLICT, message, HttpStatus.CONFLICT, details);
  }

  static badRequest(message: string, details?: ErrorDetail[]): AppException {
    return new AppException(ErrorCode.BAD_REQUEST, message, HttpStatus.BAD_REQUEST, details);
  }

  static unauthorized(message = 'Authentication is required.', code = ErrorCode.UNAUTHORIZED): AppException {
    return new AppException(code, message, HttpStatus.UNAUTHORIZED);
  }

  static forbidden(message = 'You do not have permission to perform this action.'): AppException {
    return new AppException(ErrorCode.FORBIDDEN, message, HttpStatus.FORBIDDEN);
  }
}
