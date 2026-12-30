@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "RESEARCH_HALL_LAUNCH_ROOT=%~dp0"
set "RESEARCH_HALL_NO_OPEN="
if /i "%~1"=="--no-open" set "RESEARCH_HALL_NO_OPEN=1"
set "hall_powershell=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if not exist "%hall_powershell%" (
    >&2 echo Windows PowerShell 5.1 was not found.
    if not defined RESEARCH_HALL_NO_OPEN pause
    exit /b 1
)

rem Build the application folder name without depending on cmd's code page.
"%hall_powershell%" -NoLogo -NoProfile -NonInteractive -STA -Command "$folder = [string][char]0x5E94 + [char]0x7528; $entry = Join-Path $env:RESEARCH_HALL_LAUNCH_ROOT ($folder + '\launch.ps1'); try { & $entry -NoOpen:($env:RESEARCH_HALL_NO_OPEN -eq '1'); exit $LASTEXITCODE } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }"
set "hall_status=%ERRORLEVEL%"
if not "%hall_status%"=="0" if not defined RESEARCH_HALL_NO_OPEN pause
exit /b %hall_status%
