import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  CancelOrderDto,
  ConfirmOrderDto,
  CreateJobOrderDto,
  CreateOrderDto,
  CreatePaymentDto,
  CreateRefundDto,
  JobOrderStatusDto,
  ListJobOrdersQueryDto,
  ListOrdersQueryDto,
  UpdateJobOrderDto,
  UpdateOrderDto,
} from './orders.dto.js';
import { OrdersService } from './orders.service.js';

/** Sales at the front desk. Staff only see and change their own branches; the admin sees all. */
@ApiTags('orders')
@ApiBearerAuth()
@Roles('admin', 'staff')
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @ApiOperation({
    summary: 'Orders, newest first. withBalance=true for unpaid ones.',
  })
  list(@Query() query: ListOrdersQueryDto, @CurrentUser() user: AuthUser) {
    return this.orders.list(query, user);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.orders.get(id, user);
  }

  @Post()
  @ApiOperation({
    summary: 'Start a draft. Prices come from the product list.',
  })
  @ApiConflictResponse({ description: 'product_inactive' })
  create(@Body() dto: CreateOrderDto, @CurrentUser() user: AuthUser) {
    return this.orders.create(dto, user);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Edit a draft. Sending items replaces the whole list.',
  })
  @ApiConflictResponse({ description: 'order_not_draft, product_inactive' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrderDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.update(id, dto, user);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Lock the order and take the stock out. Optionally open the job order.',
  })
  @ApiConflictResponse({ description: 'order_not_draft, insufficient_stock' })
  confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmOrderDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.confirm(id, dto, user);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cancel. A confirmed order puts its stock back.' })
  @ApiConflictResponse({
    description: 'has_payments, job_released, invalid_status',
  })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelOrderDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.cancel(id, dto, user);
  }

  @Post(':id/payments')
  @ApiOperation({ summary: 'Take a full or partial payment.' })
  @ApiConflictResponse({
    description: 'order_not_confirmed, overpayment, invalid_status',
  })
  pay(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePaymentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.addPayment(id, dto, user);
  }

  @Post(':id/refunds')
  @ApiOperation({
    summary:
      'Give money back on a confirmed order (e.g. a deposit). To refund everything and cancel, use cancel with refundMethod.',
  })
  @ApiConflictResponse({ description: 'invalid_status, refund_too_large' })
  refund(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateRefundDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.refund(id, dto, user);
  }

  @Post(':id/job-order')
  @ApiOperation({
    summary: 'Open a job order for a confirmed order that has none.',
  })
  @ApiConflictResponse({ description: 'job_order_exists, invalid_status' })
  createJob(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateJobOrderDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.createJob(id, dto, user);
  }
}

/** Glasses being made: pending → at_lab → ready → released. */
@ApiTags('job orders')
@ApiBearerAuth()
@Roles('admin', 'staff')
@Controller('job-orders')
export class JobOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(@Query() query: ListJobOrdersQueryDto, @CurrentUser() user: AuthUser) {
    return this.orders.listJobs(query, user);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.orders.getJob(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Lab, promised date and notes.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateJobOrderDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.updateJob(id, dto, user);
  }

  @Post(':id/status')
  @HttpCode(200)
  @ApiConflictResponse({ description: 'invalid_status' })
  status(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: JobOrderStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.setJobStatus(id, dto, user);
  }

  @Post(':id/contacted')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Mark that staff called the patient (e.g. glasses ready): sets lastContactedAt and contactedBy',
  })
  @ApiConflictResponse({
    description: 'invalid_status (released or cancelled)',
  })
  contacted(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.contactedJob(id, user);
  }

  @Post(':id/release')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Hand the glasses over. Only when ready and fully paid.',
  })
  @ApiConflictResponse({ description: 'balance_due, invalid_status' })
  release(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.releaseJob(id, user);
  }
}

@ApiTags('me')
@ApiBearerAuth()
@Roles('patient')
@Controller('me/orders')
export class MyOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @ApiOperation({
    summary: 'Your orders, payments, balance and job order stage.',
  })
  mine(@CurrentUser() user: AuthUser) {
    return this.orders.mine(user);
  }
}
