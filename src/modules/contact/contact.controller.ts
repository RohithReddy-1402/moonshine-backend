import { Body, Controller, Delete, Get, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator';
import { AdminOnly, Public } from '../../common/decorators/auth.decorators';
import { ClientIp, CurrentUser } from '../../common/decorators/current-user.decorator';
import { MessageDto } from '../../common/dto/envelope.dto';
import { Paginated } from '../../common/dto/pagination.dto';
import { Principal } from '../../common/types/principal';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { ContactService } from './contact.service';
import { ContactAcceptedDto, ContactMessageDto, CreateContactDto, MessageQueryDto, UpdateMessageDto } from './dto/contact.dto';

@ApiTags('Contact')
@Controller('contact')
export class ContactController {
  constructor(private readonly contact: ContactService) {}

  @Public()
  @Post()
  @Throttle({ default: { limit: 5, ttl: 600_000 } })
  @ApiOperation({ summary: 'Contact or custom-order enquiry' })
  @ApiEnvelope(ContactAcceptedDto, { status: HttpStatus.CREATED })
  submit(@Body() dto: CreateContactDto): Promise<ContactAcceptedDto> {
    return this.contact.submit(dto);
  }
}

@ApiTags('Admin · Messages')
@AdminOnly()
@Controller('admin/messages')
export class AdminMessagesController {
  constructor(
    private readonly contact: ContactService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Inbox; meta.unreadCount for the badge' })
  @ApiEnvelope(ContactMessageDto, { paginated: true })
  list(@Query() q: MessageQueryDto): Promise<Paginated<ContactMessageDto>> {
    return this.contact.list(q);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Mark read / replied and add a reply note' })
  @ApiEnvelope(ContactMessageDto)
  update(@Param('id') id: string, @Body() dto: UpdateMessageDto): Promise<ContactMessageDto> {
    return this.contact.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a message' })
  @ApiEnvelope(MessageDto)
  async remove(@Param('id') id: string, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<MessageDto> {
    await this.contact.remove(id);
    await this.audit.record(user, 'message.delete', 'message', id, undefined, ip);
    return { message: 'Message deleted.' };
  }
}
