import { Global, Module } from '@nestjs/common';
import {
  CompaniesController,
  FieldWorkController,
  PublicCompaniesController,
} from './companies.controller.js';
import { CompaniesService } from './companies.service.js';
import { FieldWorkService } from './field-work.service.js';

/** Companies and field work. Global so patients and sign-up can resolve a company. */
@Global()
@Module({
  controllers: [
    CompaniesController,
    PublicCompaniesController,
    FieldWorkController,
  ],
  providers: [CompaniesService, FieldWorkService],
  exports: [CompaniesService],
})
export class CompaniesModule {}
