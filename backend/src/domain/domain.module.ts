import { ClassSerializerInterceptor, Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ALL_ENTITIES } from '../entities';
import { AuditInterceptor } from '../common/audit.interceptor';
import { QueryFailedFilter } from '../common/filters';
import { DOMAIN_CONTROLLERS } from './controllers';
import { InsightsController, InsightsService } from './insights';
import { InventoryService, SalesService } from './services';
import { SeedService } from './seed';
import { HealthController } from '../health.controller';

@Module({
  imports: [TypeOrmModule.forFeature(ALL_ENTITIES)],
  controllers: [...DOMAIN_CONTROLLERS, InsightsController, HealthController],
  providers: [
    InventoryService, SalesService, InsightsService, SeedService,
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    { provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor },
    { provide: APP_FILTER, useClass: QueryFailedFilter },
  ],
})
export class DomainModule {}
