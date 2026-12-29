@echo off
title PagePulse Voice Engine
cd /d "%~dp0"
set PYTHONDONTWRITEBYTECODE=1
python -B voice_server.py
