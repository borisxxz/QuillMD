; Custom NSIS hooks for QuillMD.
;
; 1) Adds an "Open with QuillMD" entry to the right-click menu of folders, so a
;    whole directory can be opened as a workspace straight from Explorer.
; 2) Makes uninstall SURGICAL: it removes only the files we installed, so a file
;    the user saved inside the install folder (e.g. a Markdown note next to the
;    app) is preserved instead of being wiped by a blanket "RMDir /r $INSTDIR".
;
; Registry entries are written under HKCU\Software\Classes (per-user) so they
; work without admin rights, matching the per-user install.

!include "${__FILEDIR__}\installer-path.nsh"
!include "${__FILEDIR__}\installer-guard.nsh"

!macro customInstall
  !ifndef QUILL_SAFE_INSTALL
    !error "Missing QuillMD installSection.nsh patch. Run patch-nsis-multiuser.mjs."
  !endif
  ; extractUsing7za can ignore a final copy error. Do not clean up a previous
  ; version until the archive, icons and new uninstaller all match on disk.
  !insertmacro quillVerifyWrites
  !insertmacro quillRemoveObsolete
  ; Right-clicking a folder
  WriteRegStr HKCU "Software\Classes\Directory\shell\QuillMD" "" "Open with QuillMD"
  WriteRegStr HKCU "Software\Classes\Directory\shell\QuillMD" "Icon" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  WriteRegStr HKCU "Software\Classes\Directory\shell\QuillMD\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'

  ; Right-clicking the empty background inside a folder
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\QuillMD" "" "Open with QuillMD"
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\QuillMD" "Icon" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\QuillMD\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%V"'
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\Directory\shell\QuillMD"
  DeleteRegKey HKCU "Software\Classes\Directory\Background\shell\QuillMD"
!macroend

; A copied, modified or redirected uninstaller must not clean another tree.
!macro customRemoveFiles
  Var /GLOBAL quillSelf
  StrCpy $0 "$INSTDIR"
  Call un.quillValidatePath
  StrCpy $INSTDIR "$0"
  StrCpy $0 "$INSTDIR\${UNINSTALL_FILENAME}"
  Call un.quillAttributes
  StrCmp $1 0 0 quillRefuseRemoval
  ${StdUtils.HashFile} $quillSelf "SHA2-256" "$EXEPATH"
  StrLen $3 $quillSelf
  StrCmp $3 64 0 quillRefuseRemoval
  ${StdUtils.HashFile} $2 "SHA2-256" "$0"
  StrCmp $2 $quillSelf 0 quillRefuseRemoval
  !insertmacro quillRemovePayload
  !insertmacro quillRemoveFile "\${UNINSTALL_FILENAME}" "$quillSelf"
  SetOutPath "$TEMP"
  !insertmacro quillRemoveEmpty ""
  Goto quillRemovalDone
quillRefuseRemoval:
  SetErrorLevel 1638
  Quit
quillRemovalDone:
!macroend
