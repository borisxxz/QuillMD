import { createHash } from 'node:crypto'

// Keep the patch exact and idempotent. A changed upstream template must be
// reviewed before the installer can run any legacy uninstaller.
export const templates = {
  'installer.nsi': '468de2e9587b9036b3b025719c2843745d5224758851b04a56d95d90ed768b6e',
  'installSection.nsh': '74c4dbb4163cdd90ca4850b75d304e916235c882d6af7b5cdad63bffbc977072',
  'include/installUtil.nsh': '97bd546b5cd2aaf16b77bc9e2be8a18962dd74ab5c4d23b35b163ca89bf4dd2a'
}

function verify(name, text) {
  if (createHash('sha256').update(text).digest('hex') !== templates[name]) {
    throw Error('unexpected ' + name + ': review QuillMD installer hooks')
  }
}

const oldCalls = [
  '!insertmacro uninstallOldVersion SHELL_CONTEXT',
  '!insertmacro handleUninstallResult SHELL_CONTEXT',
  '',
  '${if} $installMode == "all"',
  '  !insertmacro uninstallOldVersion HKEY_CURRENT_USER',
  '  !insertmacro handleUninstallResult HKEY_CURRENT_USER',
  '${endIf}'
].join('\n')

export function patchInstaller(name, source) {
  const text = source.replaceAll('\r\n', '\n')
  if (name === 'include/installUtil.nsh') {
    // Keep -WX enabled. Only the four functions reachable exclusively via
    // the old uninstaller calls are omitted in the protected installer.
    const original = text.replace(/^!ifmacrondef quillVerifyTarget\n(Function [\s\S]*?^FunctionEnd)\n!endif$/gm, '$1')
    verify(name, original)
    const functions = /^Function (?:GetInQuotes|GetFileParent|handleUninstallResult|uninstallOldVersion)\n[\s\S]*?^FunctionEnd$/gm
    return original.replace(functions, '!ifmacrondef quillVerifyTarget\n$&\n!endif')
  }
  const init = name === 'installer.nsi'
  const head = '!include installer.nsh\n\nInitPluginsDir'
  const checked = head + '\n\n!ifmacrodef quillVerifyTarget\n  !insertmacro quillVerifyTarget\n  !define QUILL_PRECHECK\n!endif'
  const anchor = init ? '  SetOutPath $INSTDIR\n  ${LogSet} on' : oldCalls
  const block = init ? [
    '  !ifmacrodef quillVerifyTarget',
    '    !define QUILL_SAFE_INIT',
    '    InitPluginsDir',
    '    SetOutPath "$PLUGINSDIR"',
    '  !else',
    '    SetOutPath $INSTDIR',
    '  !endif',
    '  ${LogSet} on'
  ] : [
    '!ifmacrodef quillVerifyTarget',
    '  !ifndef QUILL_PRECHECK',
    '    !error "Missing QuillMD preflight"',
    '  !endif',
    '  !insertmacro quillVerifyTarget',
    '  !define QUILL_SAFE_INSTALL',
    '!else',
    oldCalls,
    '!endif'
  ]
  const replacement = block.join('\n')
  const original = text.replace(replacement, anchor).replace(checked, head)
  verify(name, original)
  const patched = original.replace(anchor, replacement)
  return init ? patched : patched.replace(head, checked)
}
