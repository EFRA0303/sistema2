@echo off
cd /d "%~dp0"
echo Deteniendo contenedores anteriores...
docker compose down
echo Construyendo e iniciando (puede tardar unos minutos)...
docker compose up --build -d
echo.
echo Esperando al API...
timeout /t 25 /nobreak >nul
docker compose logs api --tail 15
echo.
echo Abra http://localhost:3100  (admin@spa.test / Admin123*)
pause
