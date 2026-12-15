import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type {
  AuthResult,
  AuthUser,
  CodeStep,
  LoginResult,
  TokenPair,
  UserView,
  VerifiedLogin,
} from './auth.types.js';
import { AuthService } from './auth.service.js';
import { CurrentUser } from './decorators/current-user.decorator.js';
import { Public } from './decorators/public.decorator.js';
import { UserAgent } from './decorators/user-agent.decorator.js';
import { ClientIp } from '../common/client-ip.decorator.js';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  ResendLoginCodeDto,
  ResetPasswordDto,
  VerifyLoginDto,
} from './dto/auth.dto.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOkResponse({
    description:
      'Patients (and clinic accounts on a remembered device): tokens and the user. ' +
      "Other clinic accounts: { step: 'code', challengeId, expiresIn, sentTo } and a code by email.",
  })
  @ApiUnauthorizedResponse({ description: 'invalid_credentials' })
  @ApiForbiddenResponse({
    description: 'account_disabled, wrong_portal, email_required',
  })
  @ApiTooManyRequestsResponse({
    description: 'too_many_attempts, with a Retry-After header (seconds)',
  })
  @ApiServiceUnavailableResponse({ description: 'mail_unavailable' })
  login(
    @Body() dto: LoginDto,
    @ClientIp() ip: string,
    @UserAgent() userAgent?: string,
  ): Promise<LoginResult> {
    return this.auth.login(dto, ip, userAgent);
  }

  @Public()
  @Post('login/verify')
  @HttpCode(200)
  @ApiOkResponse({
    description:
      'Tokens and the user; with rememberDevice also deviceToken and deviceTokenExpiresAt (not for admin).',
  })
  @ApiBadRequestResponse({ description: 'code_invalid, code_expired' })
  @ApiTooManyRequestsResponse({
    description:
      'too_many_attempts: 5 wrong codes close the challenge (sign in again)',
  })
  verifyLogin(
    @Body() dto: VerifyLoginDto,
    @ClientIp() ip: string,
    @UserAgent() userAgent?: string,
  ): Promise<VerifiedLogin> {
    return this.auth.verifyLogin(dto, ip, userAgent);
  }

  @Public()
  @Post('login/resend')
  @HttpCode(200)
  @ApiOkResponse({
    description:
      'A new code for the same challenge; the old code stops working.',
  })
  @ApiBadRequestResponse({ description: 'code_expired' })
  @ApiTooManyRequestsResponse({
    description:
      'too_many_attempts: 30 s between sends (Retry-After), at most 3 resends',
  })
  @ApiServiceUnavailableResponse({ description: 'mail_unavailable' })
  resendLoginCode(
    @Body() dto: ResendLoginCodeDto,
    @ClientIp() ip: string,
  ): Promise<CodeStep> {
    return this.auth.resendLoginCode(dto, ip);
  }

  @Public()
  @Post('register')
  @ApiCreatedResponse({
    description: 'New patient account, already logged in.',
  })
  @ApiConflictResponse({ description: 'email_taken, phone_taken' })
  @ApiTooManyRequestsResponse({
    description: 'too_many_attempts (10 sign-ups per hour per network)',
  })
  register(
    @Body() dto: RegisterDto,
    @ClientIp() ip: string,
    @UserAgent() userAgent?: string,
  ): Promise<AuthResult> {
    return this.auth.register(dto, ip, userAgent);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOkResponse({
    description: 'A new token pair. The old refresh token stops working.',
  })
  @ApiUnauthorizedResponse({ description: 'invalid_refresh_token' })
  refresh(
    @Body() dto: RefreshDto,
    @UserAgent() userAgent?: string,
  ): Promise<TokenPair> {
    return this.auth.refresh(dto.refreshToken, userAgent);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Session ended.' })
  async logout(@Body() dto: RefreshDto): Promise<void> {
    await this.auth.logout(dto.refreshToken);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOkResponse({ description: 'The logged-in user.' })
  @ApiUnauthorizedResponse({ description: 'unauthorized' })
  me(@CurrentUser() user: AuthUser): Promise<UserView> {
    return this.auth.me(user.id);
  }

  @Post('change-password')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiNoContentResponse({
    description: 'Password changed; mustChangePassword is now false.',
  })
  @ApiForbiddenResponse({ description: 'wrong_current_password' })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<void> {
    await this.auth.changePassword(user, dto);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(202)
  @ApiAcceptedResponse({
    description: 'Same answer whether or not the email has an account.',
  })
  async forgotPassword(
    @Body() dto: ForgotPasswordDto,
    @ClientIp() ip: string,
  ): Promise<{ message: string }> {
    await this.auth.forgotPassword(dto, ip);
    return {
      message:
        'If an account exists for this email, we sent a link to reset the password.',
    };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(204)
  @ApiNoContentResponse({
    description: 'Password changed; all sessions are logged out.',
  })
  @ApiBadRequestResponse({ description: 'invalid_or_expired_token' })
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @ClientIp() ip: string,
  ): Promise<void> {
    await this.auth.resetPassword(dto, ip);
  }
}
