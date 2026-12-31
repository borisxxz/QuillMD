; electron-builder 25.1.8 re-reads /D= through StdUtils.GetParameter in
; both install modes. That token ends at the first space. Preserve the full
; final argument instead. No /D= means the normal registry/default path.
!ifndef BUILD_UNINSTALLER
Var quillInstallDir

; The header is loaded before multiUserUi.nsh expands the install-mode
; macros. Other parameters, including package-file, keep their old reader.
!undef StdUtils.GetParameter
!define StdUtils.GetParameter '!insertmacro quillGetParameter'
!macro quillGetParameter out key default
  !if "${key}" == "D"
    StrCpy ${out} $quillInstallDir
  !else
    !insertmacro _StdU_GetParameter ${out} "${key}" "${default}"
  !endif
!macroend

!macro preInit
  Push $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  ; NSIS removes an unquoted /D= from $CMDLINE before .onInit.
  ${StdUtils.GetAllParameters} $0 0
  Call quillReadInstallDir
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
!macroend

Function quillReadInstallDir
  StrCpy $quillInstallDir ""
  StrLen $1 $0
  IntOp $1 $1 + 1
  IntCmp $1 ${NSIS_MAX_STRLEN} invalid +1 invalid
  ; Only match a switch at the start of a token, outside quoted values.
  StrCpy $1 0
  StrCpy $3 0
scan:
  StrCpy $2 $0 1 $1
  StrCmp $2 "" done
  StrCmp $2 " " advance
  StrCmp $2 "$\t" advance
  StrCpy $2 $0 3 $1
  StrCmp $2 "/D=" found
  StrCpy $2 $0 4 $1
  StrCmp $2 '"/D=' quoted
skipToken:
  StrCpy $2 $0 1 $1
  StrCmp $2 "" done
  StrCmp $2 '"' 0 +2
  IntOp $3 $3 ^ 1
  IntOp $1 $1 + 1
  StrCmp $3 1 skipToken
  StrCmp $2 " " scan
  StrCmp $2 "$\t" scan skipToken
advance:
  IntOp $1 $1 + 1
  Goto scan
found:
  IntOp $1 $1 + 3
  StrCpy $2 $0 1 $1
  StrCmp $2 '"' 0 value
  IntOp $1 $1 + 1
  Goto stripQuotes
quoted:
  IntOp $1 $1 + 4
stripQuotes:
  StrCpy $3 1
value:
  StrCpy $0 $0 "" $1
  ${StdUtils.TrimStrRight} $0
  StrCmp $3 0 checkPath
  StrCpy $2 $0 1 -1
  StrCmp $2 '"' 0 invalid
  StrCpy $0 $0 -1
checkPath:
  Call quillValidatePath
  StrCpy $quillInstallDir $0
done:
  Return
invalid:
  SetErrorLevel 87
  Quit
FunctionEnd
!define QUILL_PREFIX ""
!else
!define QUILL_PREFIX "un."
!endif

; Also validate the final path selected in the UI or restored from the
; registry. This check is lexical: a new target does not have to exist yet.
Function ${QUILL_PREFIX}quillValidatePath
  ; Only an absolute drive path below the root. Do not silently normalize
  ; malformed input to a different directory or accept trailing switches.
  ${StdUtils.ValidPathSpec} $1 "$0"
  StrCmp $1 "ok" 0 invalid
  StrCpy $1 $0 2 1
  StrCmp $1 ":\" 0 invalid
  StrCpy $2 $0 1
  StrCpy $1 65
drive:
  IntFmt $3 "%c" $1
  StrCmp $2 $3 driveOK
  IntOp $1 $1 + 1
  IntCmp $1 91 invalid drive invalid
driveOK:
  StrLen $1 $0
  IntCmp $1 260 invalid +1 invalid
  StrCpy $1 $0 1 -1
  StrCmp $1 "\" 0 +2
  StrCpy $0 $0 -1
  ; Do not resolve against the filesystem. New target folders need not exist.
  StrCpy $1 3
segment:
  StrCpy $3 "\"
  StrCpy $4 ""
  StrCpy $5 0
  StrCpy $6 0
checkChar:
  StrCpy $2 $0 1 $1
  StrCmp $2 "" boundary
  StrCmp $2 "\" boundary
  StrCmp $2 "/" invalid
  StrCpy $3 $2
  IntOp $6 $6 + 1
  IntCmp $6 256 invalid +1 invalid
  StrCmp $2 "." 0 +2
  StrCpy $5 1
  StrCmp $5 1 +2
  StrCpy $4 "$4$2"
  StrCpy $2 $0 3 $1
  StrCmp $2 " --" invalid
  Goto nextChar
boundary:
  StrCmp $3 "\" invalid
  StrCmp $3 "." invalid
  StrCmp $3 " " invalid
  ; DOS device names remain reserved before an extension.
  ${StdUtils.TrimStrRight} $4
  StrCmp $4 CON invalid
  StrCmp $4 PRN invalid
  StrCmp $4 AUX invalid
  StrCmp $4 NUL invalid
  StrCmp $4 CONIN$$ invalid
  StrCmp $4 CONOUT$$ invalid
  StrLen $5 $4
  StrCmp $5 4 0 segmentDone
  StrCpy $5 $4 3
  StrCmp $5 COM port
  StrCmp $5 LPT 0 segmentDone
port:
  StrCpy $5 $4 1 3
  StrCmp $5 0 invalid
  StrCmp $5 1 invalid
  StrCmp $5 2 invalid
  StrCmp $5 3 invalid
  StrCmp $5 4 invalid
  StrCmp $5 5 invalid
  StrCmp $5 6 invalid
  StrCmp $5 7 invalid
  StrCmp $5 8 invalid
  StrCmp $5 9 invalid
  ; Superscript 1/2/3 are also DOS device suffixes.
  IntFmt $4 "%c" 185
  StrCmp $5 $4 invalid
  IntFmt $4 "%c" 178
  StrCmp $5 $4 invalid
  IntFmt $4 "%c" 179
  StrCmp $5 $4 invalid
segmentDone:
  StrCmp $2 "" accept
  IntOp $1 $1 + 1
  Goto segment
nextChar:
  IntOp $1 $1 + 1
  Goto checkChar
accept:
  Return
invalid:
  SetErrorLevel 87
  Quit
FunctionEnd
