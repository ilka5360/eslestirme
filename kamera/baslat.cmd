@echo off
rem Satranc programi baslatici (Windows 10/11). Cift tiklayin.
rem Python'u kendisi bulur; Microsoft Store'un sahte "python" kisayolunu kullanmaz.
setlocal EnableDelayedExpansion
cd /d "%~dp0"
title Satranc programi
set "PY="

rem 1) Resmi Python baslaticisi (python.org kurulumu ile gelir)
where py >nul 2>&1 && (
  py -3 -c "import sys" >nul 2>&1 && set "PY=py -3"
)

rem 2) PATH'teki python (WindowsApps icindeki Store kisayolu haric)
if not defined PY (
  for /f "delims=" %%P in ('where python 2^>nul') do (
    if not defined PY (
      echo %%P | find /i "WindowsApps" >nul
      if errorlevel 1 (
        "%%P" -c "import sys" >nul 2>&1 && set "PY="%%P""
      )
    )
  )
)

rem 3) Bilinen kurulum klasorleri
if not defined PY (
  for /d %%D in ("%LocalAppData%\Programs\Python\Python3*" "%ProgramFiles%\Python3*" "C:\Python3*") do (
    if not defined PY if exist "%%~D\python.exe" (
      "%%~D\python.exe" -c "import sys" >nul 2>&1 && set "PY="%%~D\python.exe""
    )
  )
)

if not defined PY (
  echo.
  echo  Python bulunamadi ya da calismiyor.
  echo  https://www.python.org/downloads/ adresinden Python 3.12 kurun
  echo  ^(kurulumda "Add python.exe to PATH" kutusunu isaretleyin^),
  echo  sonra bu dosyaya tekrar cift tiklayin.
  echo.
  pause
  exit /b 1
)

echo Python: !PY!
!PY! -c "import cv2, chess, numpy, tkinter" >nul 2>&1
if errorlevel 1 (
  echo Gerekli paketler kuruluyor: opencv-python chess numpy ...
  !PY! -m pip install --user opencv-python chess numpy
  !PY! -c "import cv2, chess, numpy, tkinter" >nul 2>&1
  if errorlevel 1 (
    echo.
    echo  Paketler kurulamadi. Asagidaki hatayi Claude'a gonderin:
    !PY! -c "import cv2, chess, numpy, tkinter"
    echo.
    pause
    exit /b 1
  )
)

!PY! arayuz.py
if errorlevel 1 (
  echo.
  echo  Program hata ile kapandi. Yukaridaki yaziyi Claude'a gonderin.
  pause
)
endlocal
