import 'reflect-metadata';
import { types } from 'pg';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { PhoneNormalizeInterceptor } from './common/phone';
import { InsightsService } from './domain/insights';
import { renombrarEsquema } from './db-rename';

// Las columnas DATE se manejan como 'YYYY-MM-DD' (sin desfase de zona horaria)
types.setTypeParser(1082, (v: string) => v);

async function bootstrap() {
  await renombrarEsquema();
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.enableCors({ origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true, credentials: true });
  app.useGlobalInterceptors(new PhoneNormalizeInterceptor());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  // Estado automático del paciente: se recalcula al iniciar y tras cualquier cambio en citas, sesiones, tratamientos o ventas
  const insights = app.get(InsightsService); let timer: NodeJS.Timeout | undefined;
  const recalc = () => { clearTimeout(timer); timer = setTimeout(() => insights.syncPatientStatus(true), 400); };
  app.use((req: any, res: any, next: any) => {
    if (req.method !== 'GET' && /\/(appointments|sessions|patient-treatments|sales|payments|patients)(\/|$|\?)/.test(req.originalUrl)) res.on('finish', () => { if (res.statusCode < 400) recalc(); });
    next();
  });
  insights.syncPatientStatus(true);
  const port = parseInt(process.env.PORT || '3001');
  await app.listen(port, '0.0.0.0');
  console.log(`SPA API lista en http://localhost:${port}/api`);
}
bootstrap();
