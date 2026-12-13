@echo off
setlocal
cd /d "%~dp0"

echo ==================================================
echo   Client Outreach ^& Deal Tracker (Local-First)
echo ==================================================
echo.

:: 1. Setup Python virtual environment if missing
if not exist "backend\.venv\Scripts\python.exe" (
    echo [1/3] Creating Python virtual environment...
    python -m venv backend\.venv
    if errorlevel 1 (
        echo ERROR: Python 3 is required. Please install Python and try again.
        pause
        exit /b 1
    )
    echo [1/3] Installing backend dependencies...
    backend\.venv\Scripts\pip.exe install --quiet --disable-pip-version-check -r backend\requirements.txt
    if errorlevel 1 (
        echo ERROR: Failed to install Python dependencies.
        pause
        exit /b 1
    )
)

:: 2. Build frontend if dist does not exist yet
if not exist "frontend\dist\index.html" (
    echo [2/3] Building React frontend ^(first-time setup^)...
    pushd frontend
    if not exist "node_modules" (
        call npm.cmd install
        if errorlevel 1 (
            popd
            echo ERROR: npm install failed.
            pause
            exit /b 1
        )
    )
    call npm.cmd run build
    if errorlevel 1 (
        popd
        echo ERROR: Frontend build failed.
        pause
        exit /b 1
    )
    popd
)

:: 3. Launch server and open browser
echo [3/3] Starting local server at http://127.0.0.1:8000 ...
echo       Database: %CD%\outreach_tracker.db
echo       PDFs:     %CD%\uploads\pdfs\
echo       Press Ctrl+C to stop.
echo.

start "" cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:8000"
backend\.venv\Scripts\python.exe -m uvicorn main:app --app-dir backend --host 0.0.0.0 --port 8000
