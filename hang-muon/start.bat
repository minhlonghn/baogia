@echo off
chcp 65001 >nul
cd /d "%~dp0.."
echo Dang khoi dong Quan Ly Hang Muon Minh Long I tai http://localhost:8765/hang-muon/ ...
start "" "http://localhost:8765/hang-muon/index.html"
python -m http.server 8765
