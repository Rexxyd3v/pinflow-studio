!define PF_INDEX "https://espressif.github.io/arduino-esp32/package_esp32_index.json"

!macro PF_Run description args
  ${Do}
    DetailPrint "${description}"
    nsExec::ExecToLog '"$INSTDIR\tools\arduino-cli.exe" ${args} --no-color'
    Pop $0
    ${If} $0 == "0"
      ${ExitDo}
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Could not finish the board setup. Check your internet connection and disk space, then retry. Cancel leaves PinFlow installed with incomplete board support." /SD IDCANCEL IDRETRY +3
    SetErrorLevel 1
    Abort "Board setup incomplete. Run the installer again to retry."
  ${Loop}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  Push $0
  ${IfNot} ${FileExists} "$LOCALAPPDATA\Arduino15\packages\arduino\hardware\avr\*.*"
  ${OrIfNot} ${FileExists} "$LOCALAPPDATA\Arduino15\packages\esp32\hardware\esp32\*.*"
    !insertmacro PF_Run "Updating board indexes" "core update-index --additional-urls ${PF_INDEX}"
    ${IfNot} ${FileExists} "$LOCALAPPDATA\Arduino15\packages\arduino\hardware\avr\*.*"
      !insertmacro PF_Run "Installing Arduino AVR tools" "core install arduino:avr@1.8.8"
    ${EndIf}
    ${IfNot} ${FileExists} "$LOCALAPPDATA\Arduino15\packages\esp32\hardware\esp32\*.*"
      !insertmacro PF_Run "Downloading ESP32 tools. This may take several minutes." "core install esp32:esp32@3.3.12 --additional-urls ${PF_INDEX}"
    ${EndIf}
  ${EndIf}
  ${IfNot} ${FileExists} "$LOCALAPPDATA\Arduino15\library_index.json"
    !insertmacro PF_Run "Updating library index" "lib update-index"
  ${EndIf}
  !insertmacro PF_Run "Installing example libraries" "lib install --no-overwrite Servo@1.3.0 SD@1.3.0 LiquidCrystal@1.0.7 LiquidCrystal_I2C@2.0.0 DFRobotDFPlayerMini@1.0.6 ESP32Servo@3.2.1"
  Pop $0
!macroend
