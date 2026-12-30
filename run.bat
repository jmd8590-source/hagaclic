@echo off
title HagaClic - Asistente de Tramites Espana
chcp 65001 > nul
echo ========================================================
echo         HagaClic - Asistente de Tramites Espana
echo ========================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
    echo [ERROR] No se encontro Python en el PATH. Instala Python 3.10+.
    pause
    exit /b 1
)

python -c "import flask, reportlab" >nul 2>nul
if errorlevel 1 (
    echo Instalando dependencias necesarias...
    python -m pip install -r requirements.txt
    if errorlevel 1 (
        echo [ERROR] No se pudieron instalar las dependencias.
        pause
        exit /b 1
    )
)

echo Iniciando servidor seguro en http://127.0.0.1:5000 ...
start "" cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:5000"
python app.py
pause
