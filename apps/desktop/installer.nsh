; Added to electron-builder's installer, which leaves a copy of itself (100 MB) for an updater there isn't,
; and which taking the app away would leave behind.
!macro customInstall
  Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
  RMDir "$LOCALAPPDATA\zontv-updater"
!macroend
