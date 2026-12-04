@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 server.py
) else (
  python server.py
)
if errorlevel 1 (
  echo.
  echo Nao foi possivel iniciar o servidor. Instala Python 3.10+ e tenta novamente.
  pause
)
endlocal
