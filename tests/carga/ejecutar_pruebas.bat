@echo off
REM Ejecuta las tres pruebas de rendimiento con k6 (carga, escalabilidad y estres).
REM Requisitos: k6 instalado y el sistema en marcha (docker compose up -d).
cd /d %~dp0
if not exist resultados mkdir resultados
echo === PRUEBA DE CARGA ===
powershell -NoProfile -Command "k6 run --summary-export=resultados\carga.json carga.js | Tee-Object resultados\carga.txt"
timeout /t 20 /nobreak >nul
echo === PRUEBA DE ESCALABILIDAD ===
powershell -NoProfile -Command "k6 run --summary-export=resultados\escalabilidad.json escalabilidad.js | Tee-Object resultados\escalabilidad.txt"
timeout /t 20 /nobreak >nul
echo === PRUEBA DE ESTRES ===
powershell -NoProfile -Command "k6 run --summary-export=resultados\estres.json estres.js | Tee-Object resultados\estres.txt"
echo.
echo Listo. Los resultados quedaron en la carpeta "resultados".
pause
