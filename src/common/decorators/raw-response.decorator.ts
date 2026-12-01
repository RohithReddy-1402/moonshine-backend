import { SetMetadata } from '@nestjs/common';

export const RAW_RESPONSE = 'response:raw';
export const RawResponse = () => SetMetadata(RAW_RESPONSE, true);
