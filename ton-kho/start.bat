@echo off
chcp 65001 >nul
cd /d "%~dp0.."
echo Dang khoi dong Bo Web Bao Gia + Kiem Ton Kho Minh Long I tai http://localhost:8765/ton-kho/ ...
start "" "http://localhost:8765/ton-kho/index.html"
python -m http.server 8765
