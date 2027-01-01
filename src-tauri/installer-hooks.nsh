!define PF_INDEX "https://espressif.github.io/arduino-esp32/package_esp32_index.json"
!ifndef PF_SETUP_DIR
  !define PF_SETUP_DIR "$LOCALAPPDATA\studio.pinflow\setup"
!endif
!ifndef PF_BOARD_DIR
  !define PF_BOARD_DIR "$LOCALAPPDATA\Arduino15"
!endif

!macro PF_Run description args
  ${Do}
    DetailPrint "${description}"
    ; Keep download progress out of the NSIS plug-in and its log control.
    ; Record the step before launch so even a process crash is diagnosable.
    WriteINIStr "${PF_SETUP_DIR}\status.ini" "BoardSetup" "Step" "${description}"
    WriteINIStr "${PF_SETUP_DIR}\status.ini" "BoardSetup" "Result" "Running"
    ClearErrors
    ExecWait '"$INSTDIR\tools\arduino-cli.exe" ${args} --no-color --log-file "${PF_SETUP_DIR}\arduino-cli.log"' $0
    ${If} ${Errors}
      StrCpy $0 "Launch failed"
    ${EndIf}
    WriteINIStr "${PF_SETUP_DIR}\status.ini" "BoardSetup" "Result" "$0"
    ${If} $0 == "0"
      ${ExitDo}
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "${description} failed ($0). Check your internet connection and disk space, then retry. Cancel leaves PinFlow installed with incomplete board support.$\r$\n$\r$\nSetup logs: ${PF_SETUP_DIR}" /SD IDCANCEL IDRETRY +3
    SetErrorLevel 1
    Abort "Board setup incomplete. Run the installer again to retry."
  ${Loop}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  Push $0
  Push $1
  ; The AVR post_install.bat launches DPInst, which can wait for a desktop
  ; prompt forever on a headless runner. Keep drivers for interactive setup.
  StrCpy $1 ""
  ${If} ${Silent}
  ${OrIf} $PassiveMode = 1
    StrCpy $1 "--skip-post-install"
  ${EndIf}
  CreateDirectory "${PF_SETUP_DIR}"
  ${IfNot} ${FileExists} "${PF_BOARD_DIR}\packages\arduino\hardware\avr\*.*"
  ${OrIfNot} ${FileExists} "${PF_BOARD_DIR}\packages\esp32\hardware\esp32\*.*"
    !insertmacro PF_Run "Updating board indexes" "core update-index --additional-urls ${PF_INDEX}"
    ${IfNot} ${FileExists} "${PF_BOARD_DIR}\packages\arduino\hardware\avr\*.*"
      !insertmacro PF_Run "Installing Arduino AVR tools" "core install arduino:avr@1.8.8 $1"
    ${EndIf}
    ${IfNot} ${FileExists} "${PF_BOARD_DIR}\packages\esp32\hardware\esp32\*.*"
      !insertmacro PF_Run "Downloading ESP32 tools. This may take several minutes." "core install esp32:esp32@3.3.12 --additional-urls ${PF_INDEX} $1"
    ${EndIf}
  ${EndIf}
  ${IfNot} ${FileExists} "${PF_BOARD_DIR}\library_index.json"
    !insertmacro PF_Run "Updating library index" "lib update-index"
  ${EndIf}
  !insertmacro PF_Run "Installing example libraries" "lib install --no-overwrite Servo@1.3.0 SD@1.3.0 LiquidCrystal@1.0.7 LiquidCrystal_I2C@2.0.0 DFRobotDFPlayerMini@1.0.6 ESP32Servo@3.2.1"
  WriteINIStr "${PF_SETUP_DIR}\status.ini" "BoardSetup" "Step" "Complete"
  Pop $1
  Pop $0
!macroend
