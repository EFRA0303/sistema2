import { NombresEnEspanol } from './db-names';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ALL_ENTITIES } from './entities';
import { AuthModule } from './auth/auth.module';
import { DomainModule } from './domain/domain.module';

const env = process.env;

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: env.DB_HOST || 'localhost',
      port: parseInt(env.DB_PORT || '5432'),
      username: env.DB_USER || 'spa',
      password: env.DB_PASSWORD || 'spa_dev_password',
      database: env.DB_NAME || 'spa_db',
      entities: ALL_ENTITIES,
      namingStrategy: new NombresEnEspanol(),
      // En desarrollo el esquema se sincroniza desde las entidades.
      // En producción: DB_SYNC=false y usar migraciones de TypeORM.
      synchronize: env.DB_SYNC !== 'false',
      retryAttempts: 20,
      retryDelay: 3000,
    }),
    AuthModule,
    DomainModule,
  ],
})
export class AppModule {}
