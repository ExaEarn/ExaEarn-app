@echo off
for %%I in ("%~dp0..\..") do set "REPO_ROOT=%%~fI"
set "USERPROFILE=%REPO_ROOT%"
set "HOME=%REPO_ROOT%"
set "EXPO_NO_TELEMETRY=1"

cd /d "%REPO_ROOT%\apps\mobile"
echo Starting current mobile source in Expo web preview on the local network at port 5178 > expo-server.log
node_modules\.bin\expo.cmd start --web --lan --clear --port 5178 >> expo-server.log 2>&1
