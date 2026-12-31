@echo off
cd /d "%~dp0calc-review"
python main.py
if errorlevel 1 pause
