import { AvailabilityController, BusinessHoursController } from './availability';
import { AvatarsController } from './avatars';
import { PresenceController, PresenceService } from './presence';
import { StorageMigration } from './storage-migration';
import { ClassSerializerInterceptor, Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ALL_ENTITIES } from '../entities';
import { AuditInterceptor } from '../common/audit.interceptor';
import { QueryFailedFilter } from '../common/filters';
import { DOMAIN_CONTROLLERS } from './controllers';
import { InsightsController, InsightsService } from './insights';
import { AccountingController } from './accounting';
import { InventoryService, SalesService } from './services';
import { SeedService } from './seed';
import { CompanyController, CompanyService } from './company';
import { PortalController } from './portal';
import { HealthController } from '../health.controller';

@Module({
  imports: [TypeOrmModule.forFeature(ALL_ENTITIES)],
  controllers: [...DOMAIN_CONTROLLERS, AvailabilityController, BusinessHoursController, AvatarsController, PresenceController, InsightsController, AccountingController, CompanyController, PortalController, HealthController],
  providers: [
    InventoryService, SalesService, InsightsService, SeedService, CompanyService, StorageMigration, PresenceService,
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    { provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor },
    { provide: APP_FILTER, useClass: QueryFailedFilter },
  ],
})
export class DomainModule {}
