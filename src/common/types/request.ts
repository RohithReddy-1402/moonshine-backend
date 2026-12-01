import { Request } from 'express';
import { Principal } from './principal';

export interface AppRequest extends Request {
  id: string;
  user?: Principal;
  rawBody?: Buffer;
}
