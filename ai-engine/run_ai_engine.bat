@echo off
title Django aiengine
cd /d C:\Commerce\ai-engine
call venv\Scripts\activate
uvicorn main:app --reload --port 8001
