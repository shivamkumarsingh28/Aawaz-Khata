@echo off
REM Builds the Android debug APK from the short path C:\AK.
REM
REM Why: this project lives under "E:\Developer Area\KhataBook App\App".
REM The NDK's ninja (1.10.2, via CMake 3.22.1) cannot mkdir object dirs
REM once the absolute path passes ~260 chars, e.g.
REM   ninja: error: mkdir(.../KhataBook_App/.../CSS/interpolation/operations)
REM A subst drive alone does NOT work (Node module resolution breaks).
REM So this script mirrors sources to C:\AK (excluding build outputs),
REM reuses C:\AK\node_modules when present, prebuilds + builds there,
REM and copies the APK back here. No source changes.
setlocal

set SRC=%~dp0
if "%SRC:~-1%"=="\" set SRC=%SRC:~0,-1%
set SHORT=C:\AK

if not exist "%SHORT%\node_modules\react-native\package.json" (
  echo Copying node_modules to %SHORT% once (takes a few minutes)...
  if exist "%SHORT%\node_modules" rmdir /s /q "%SHORT%\node_modules"
  robocopy "%SRC%\node_modules" "%SHORT%\node_modules" /E /NFL /NDL /NJH /NJS /XD .cache
  if errorlevel 8 (
    echo FAILED: node_modules copy failed
    exit /b 1
  )
)

robocopy "%SRC%" "%SHORT%" /E /NFL /NDL /NJH /NJS /XD node_modules android .expo .git .cxx /XF gradle-build.log gradle-short*.log app-debug.apk
if errorlevel 8 (
  echo FAILED: source sync failed
  exit /b 1
)

pushd "%SHORT%\android"
if not exist settings.gradle (
  popd
  pushd "%SHORT%"
  call npx expo prebuild --platform android
  if errorlevel 1 (
    echo FAILED: expo prebuild failed
    popd
    exit /b 1
  )
  popd
  pushd "%SHORT%\android"
)
call gradlew.bat :app:assembleDebug --console=plain %*
set BUILD_ERR=%ERRORLEVEL%
popd

if not "%BUILD_ERR%"=="0" (
  echo BUILD FAILED with exit code %BUILD_ERR%
  exit /b %BUILD_ERR%
)

if exist "%SHORT%\android\app\build\outputs\apk\debug\app-debug.apk" (
  copy /y "%SHORT%\android\app\build\outputs\apk\debug\app-debug.apk" "%SRC%\app-debug.apk" >nul
  echo APK copied to %SRC%\app-debug.apk
)
echo DONE
