import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';

@Catch(QueryFailedError)
export class QueryFailedFilter implements ExceptionFilter {
  catch(e: any, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse();
    const code = e.driverError?.code ?? e.code;
    let status = HttpStatus.BAD_REQUEST;
    let message = 'Datos inválidos';
    if (code === '23505') { status = HttpStatus.CONFLICT; message = 'Ya existe un registro con ese valor único'; }
    else if (code === '23502') message = `Falta un campo obligatorio: ${e.driverError?.column ?? ''}`;
    else if (code === '23503') { status = HttpStatus.CONFLICT; message = 'Referencia inválida o el registro está en uso'; }
    else if (code === '22P02' || code === '22007' || code === '22008') message = 'Formato de dato inválido';
    else { console.error(e); status = HttpStatus.INTERNAL_SERVER_ERROR; message = 'Error de base de datos'; }
    res.status(status).json({ statusCode: status, message, error: code });
  }
}
