import 'reflect-metadata';
import { types } from 'pg';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

// Las columnas DATE se manejan como 'YYYY-MM-DD' (sin desfase de zona horaria)
types.setTypeParser(1082, (v: string) => v);

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.enableCors({ origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true, credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  const port = parseInt(process.env.PORT || '3001');
  await app.listen(port, '0.0.0.0');
  console.log(`SPA API lista en http://localhost:${port}/api`);
}
bootstrap();
