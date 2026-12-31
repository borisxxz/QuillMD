; Both compiler passes see the final embedded archive. The signed uninstaller
; only exists during the second pass, so it checks its running copy at removal.
!ifndef APP_64
  !error "QuillMD requires the embedded Windows x64 package"
!endif
!ifdef APP_32 | APP_ARM64 | APP_PACKAGE_URL
  !error "Unsupported QuillMD package layout"
!endif
!tempfile QUILL_INVENTORY
!define QUILL_GENERATOR 'node "${PROJECT_DIR}\scripts\ci\nsis-payload.mjs" "${APP_64}" "${BUILD_RESOURCES_DIR}" "${UNINSTALLER_ICON}" "${QUILL_INVENTORY}"'
!ifdef BUILD_UNINSTALLER
  !system '${QUILL_GENERATOR}' = 0
!else
  !system '${QUILL_GENERATOR} "${UNINSTALLER_OUT_FILE}"' = 0
!endif
!include "${QUILL_INVENTORY}"
!delfile "${QUILL_INVENTORY}"

!macro customHeader
  !ifmacrodef customFiles_x64
    !error "Unexpected files outside the QuillMD archive. Review the NSIS inventory."
  !endif
!macroend

; $0 is an absolute path. Check each ancestor, including the install directory.
; $1 returns 0 for a regular file, 16 for a directory, -1 for a missing target
; and -2 for an unreadable path or a reparse point. Never follow a junction.
Function ${QUILL_PREFIX}quillAttributes
  StrLen $1 $0
  IntCmp $1 260 unsafe +1 unsafe
  StrCpy $3 3
loop:
  StrCpy $4 $0 1 $3
  StrCmp $4 "" inspect
  StrCmp $4 "\" inspect
  IntOp $3 $3 + 1
  Goto loop
inspect:
  StrCpy $2 $0 $3
  System::Call 'kernel32::GetFileAttributesW(w r2)i.r1 ?e'
  Pop $2
  IntCmp $1 -1 missing
  IntOp $1 $1 & 0x410
  StrCmp $1 16 directory
  StrCmp $1 0 0 unsafe
  StrCmp $4 "" done unsafe
directory:
  StrCmp $4 "" done
  IntOp $3 $3 + 1
  Goto loop
missing:
  StrCmp $2 2 done
  StrCmp $2 3 done
unsafe:
  StrCpy $1 -2
done:
FunctionEnd

!macro quillRemoveFile relative digest
  StrCpy $0 "$INSTDIR${relative}"
  Call ${QUILL_PREFIX}quillAttributes
  ${If} $1 == 0
    ${StdUtils.HashFile} $2 "SHA2-256" "$0"
    StrCmp $2 "${digest}" 0 +2
    Delete "$0"
  ${EndIf}
!macroend

!macro quillRemoveEmpty relative
  StrCpy $0 "$INSTDIR${relative}"
  Call ${QUILL_PREFIX}quillAttributes
  StrCmp $1 16 0 +2
  RMDir "$0"
!macroend

!ifndef BUILD_UNINSTALLER
Var quillOldDir
Var quillCommand
Var quillVersion
Var quillScope
Var quillProfile
Var quillConflict

; Count immediate children (including hidden entries), then check every
; expected child by exact path and type. Unknown files are never adopted.
Function quillCountChildren
  Call quillAttributes
  StrCmp $1 16 0 error
  StrCpy $1 0
  ClearErrors
  FindFirst $3 $2 "$0\*"
  IfErrors error
next:
  StrCmp $2 "." skip
  StrCmp $2 ".." skip
  IntOp $1 $1 + 1
skip:
  FindNext $3 $2
  IfErrors 0 next
  FindClose $3
  ClearErrors
  Return
error:
  StrCpy $1 -1
FunctionEnd

!macro quillMatchDir relative count fail
  StrCpy $0 "$INSTDIR${relative}"
  Call quillCountChildren
  StrCmp $1 ${count} 0 ${fail}
!macroend

!macro quillMatchFile relative digest fail
  StrCpy $0 "$INSTDIR${relative}"
  Call quillAttributes
  StrCmp $1 0 0 ${fail}
  ${StdUtils.HashFile} $2 "SHA2-256" "$0"
  StrCmp $2 "${digest}" 0 ${fail}
!macroend

; No registry access here: a fixture can exercise the actual decision with
; supplied records. No fallback to the old uninstall command is allowed.
Function quillInspectTarget
  StrCpy $0 "$INSTDIR"
  Call quillValidatePath
  StrCpy $INSTDIR "$0"
  StrLen $1 $INSTDIR
  IntCmp $1 ${QUILL_MAX_ROOT} +1 +1 quillBlocked
  StrCmp $quillConflict "" 0 quillBlocked
  StrCpy $quillProfile ""
  StrCmp $quillOldDir "" fresh
  StrCmp $quillOldDir $INSTDIR 0 quillBlocked
  StrCmp $quillCommand '"$INSTDIR\Uninstall QuillMD.exe" /$quillScope' 0 quillBlocked
  StrCmp $quillVersion "" quillBlocked
  !insertmacro quillCheckPayload
  Goto quillBlocked
fresh:
  StrCmp $quillCommand "" 0 quillBlocked
  StrCmp $quillVersion "" 0 quillBlocked
  Call quillAttributes
  StrCmp $1 -1 quillAllowed
  !insertmacro quillMatchDir "" 0 quillBlocked
quillAllowed:
  ClearErrors
  Return
quillBlocked:
  MessageBox MB_ICONSTOP|MB_OK "QuillMD cannot safely replace this folder or verify the previous installation. Keep your files and use a new empty folder for a fresh installation or use the portable ZIP. Do not run an old uninstaller on a shared folder." /SD IDOK
  SetErrorLevel 1638
  Quit
FunctionEnd

!macro quillCheckOther root key field
  ReadRegStr $0 ${root} "${key}" ${field}
  StrCmp $0 "" +2
  StrCpy $quillConflict 1
!macroend

!macro quillVerifyTarget
  !ifndef QUILL_SAFE_INIT
    !error "Missing QuillMD installer.nsi patch"
  !endif
  StrCpy $quillConflict ""
  StrCpy $quillScope "currentuser"
  ReadRegStr $quillOldDir SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" InstallLocation
  ReadRegStr $quillCommand SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" UninstallString
  ReadRegStr $quillVersion SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
  !ifdef UNINSTALL_REGISTRY_KEY_2
    !insertmacro quillCheckOther SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY_2}" UninstallString
  !endif
  ${If} $installMode == "all"
    StrCpy $quillScope "allusers"
    !insertmacro quillCheckOther HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
    !insertmacro quillCheckOther HKCU "${UNINSTALL_REGISTRY_KEY}" UninstallString
    !insertmacro quillCheckOther HKCU "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
    !ifdef UNINSTALL_REGISTRY_KEY_2
      !insertmacro quillCheckOther HKCU "${UNINSTALL_REGISTRY_KEY_2}" UninstallString
    !endif
  ${EndIf}
  Call quillInspectTarget
!macroend
!endif
