#Requires -Version 5.1
# Read-only comparison of a user-selected QuillMD folder with one released Setup inventory.
param([string]$InstallDir, [string]$Version, [switch]$ShowNames)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$reviewed = @{
  '0.0.1' = '2785fc7e67c71dcd5d3947690a5ae32714c8b09350f8deeaf6a8cd1b16d334b8'
  '0.0.2' = 'cef1744cd7a53d34fa45693f9ef8d54cbb2b9f538a75c6254b9ccf519a40a7e5'
  '0.0.3' = 'd271c7ffdbf49073e00dc0f9e9dae05f9fd042f58b78fa029f5efb99f4fb9964'
  '0.0.4' = '963e7d07ae586038afb1e0bbc633cd4dccded067fe89020ed73c772e9f328136'
  '0.0.5' = '9a2aa01d4172034672ba4990e571180c248b1675a2484ad7cea6fe970ed10610'
  '0.0.6' = 'e13eedbe785605b96889572463b98b89449896316493b0db12501a0021fe9f53'
}

if ($args.Count -or $Version -cnotmatch '\A0\.0\.[1-6]\z' -or -not $reviewed.ContainsKey($Version) -or
    $InstallDir -cnotmatch '\A[A-Za-z]:\\[^\\]' -or $InstallDir.Length -gt 247 -or
    $InstallDir.Substring(3) -match '[:*?"/<>|\[\]\p{C}]') {
  Write-Output '请指定本机安装目录的完整路径和确切版本 0.0.1 至 0.0.6。'
  exit 1
}
$parts = $InstallDir.Substring(3).Split('\')
foreach ($segment in $parts) {
  if (-not $segment -or $segment -match '^[ ]|[. ]$|^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[0-9¹²³]) *(?:\.|$)') {
    Write-Output '路径段不明确，请核对安装位置。'
    exit 1
  }
}

# Hold each ancestor without FILE_SHARE_DELETE. Never follow a reparse point.
# A failed inspection is inconclusive, including volumes without stream enumeration.
$native = @'
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32.SafeHandles;

public static class QuillLegacyInventory {
    [StructLayout(LayoutKind.Sequential)]
    struct Info {
        internal uint attributes;
        internal System.Runtime.InteropServices.ComTypes.FILETIME created, accessed, written;
        internal uint volume, sizeHigh, sizeLow, links, idHigh, idLow;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct StreamInfo {
        internal long size;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 296)] internal string name;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern uint QueryDosDevice(string drive, StringBuilder target, int length);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern uint GetDriveType(string path);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern SafeFileHandle CreateFile(string path, uint access, uint sharing,
        IntPtr security, uint create, uint flags, IntPtr template);
    [DllImport("kernel32.dll")]
    static extern bool GetFileInformationByHandle(SafeFileHandle handle, out Info info);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr FindFirstStreamW(string path, int level, out StreamInfo info, int flags);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool FindNextStreamW(IntPtr handle, out StreamInfo info);
    [DllImport("kernel32.dll")]
    static extern bool FindClose(IntPtr handle);

    public static bool LocalVolume(string drive) {
        var target = new StringBuilder(1024);
        return QueryDosDevice(drive, target, target.Capacity) != 0
            && System.Text.RegularExpressions.Regex.IsMatch(target.ToString(), @"\A\\Device\\HarddiskVolume[0-9]+\z")
            && GetDriveType(drive + "\\") == 3;
    }

    static bool PlainStream(string path, bool directory) {
        StreamInfo info;
        var find = FindFirstStreamW(path, 0, out info, 0);
        if (find == new IntPtr(-1))
            return directory && Marshal.GetLastWin32Error() == 38; // ERROR_HANDLE_EOF
        try {
            return info.name == "::$DATA" && !FindNextStreamW(find, out info)
                && Marshal.GetLastWin32Error() == 38;
        } finally { FindClose(find); }
    }

    public static SafeFileHandle Open(string path, bool directory, bool inspectStreams) {
        if (path.Length >= 260) throw new IOException();
        // OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT.
        var file = CreateFile(path, directory ? 0x80u : 0x80000000u,
            directory ? 3u : 1u, IntPtr.Zero, 3, 0x02200000, IntPtr.Zero);
        try {
            Info info;
            if (file.IsInvalid || !GetFileInformationByHandle(file, out info)
                || (info.attributes & 0x441400) != 0 // reparse, offline, recall on open/data
                || ((info.attributes & 0x10) != 0) != directory
                || (!directory && (info.links != 1 || info.sizeHigh != 0 || info.sizeLow > 1073741824))
                || (inspectStreams && !PlainStream(path, directory))) throw new IOException();
            return file;
        } catch { file.Dispose(); throw; }
    }

    public static string Digest(string path) {
        using (var handle = Open(path, false, true))
        using (var stream = new FileStream(handle, FileAccess.Read))
        using (var hash = SHA256.Create())
            return BitConverter.ToString(hash.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
    }

    public static string ReadManifest(string path) {
        using (var handle = Open(path, false, false))
        using (var stream = new FileStream(handle, FileAccess.Read)) {
            if (stream.Length == 0 || stream.Length > 65536) throw new IOException();
            using (var reader = new StreamReader(stream, new UTF8Encoding(false, true), false))
                return reader.ReadToEnd();
        }
    }
}
'@

# Hold directories until the manifest or the whole installation has been read.
function Open-QuillDirectories([string]$dir, $handles, [bool]$inspectLast) {
  if ($dir -cnotmatch '\A[A-Za-z]:\\[^\\]') { throw 'local directory required' }
  $current = $dir.Substring(0, 2)
  if (-not [QuillLegacyInventory]::LocalVolume($current)) { throw 'local fixed drive required' }
  foreach ($part in $dir.Substring(3).Split('\')) {
    $current += "\$part"
    $handles.Push([QuillLegacyInventory]::Open($current, $true, $inspectLast -and $current -ceq $dir))
  }
}

$counts = @{ Extra = 0; Missing = 0; Changed = 0; Unknown = 0; Matched = 0 }
function Add-QuillFinding([string]$kind, [string]$relative) {
  $counts[$kind]++
  if ($ShowNames -and ($counts[$kind] -le 100)) {
    $label = @{Extra='额外项'; Missing='缺少'; Changed='内容不同'; Unknown='无法确认'}[$kind]
    $safe = $relative -replace '[\p{C}\p{Zl}\p{Zp}]', '?'
    Write-Output "$label  $safe"
  }
}

function Compare-QuillFolder([string]$dir, [string]$prefix) {
  $expected = $folders[$prefix]
  $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
  foreach ($item in [IO.Directory]::EnumerateFileSystemEntries($dir)) {
    if ($seen.Count -ge 4096) { throw 'too many entries' }
    $name = [IO.Path]::GetFileName($item)
    if (-not $seen.Add($name)) { throw 'ambiguous entry' }
    $relative = $prefix + $name
    if (-not $expected.Contains($name)) {
      # Do not read the contents of an unlisted file or descend into an extra folder.
      Add-QuillFinding Extra $relative
      continue
    }
    try {
      if ($folders.ContainsKey("$relative/")) {
        $child = [QuillLegacyInventory]::Open($item, $true, $true)
        try { Compare-QuillFolder $item "$relative/" } finally { $child.Dispose() }
      } elseif ([QuillLegacyInventory]::Digest($item) -ceq $files[$relative]) {
        $counts.Matched++
      } else {
        Add-QuillFinding Changed $relative
      }
    } catch {
      Add-QuillFinding Unknown $relative
    }
  }
  foreach ($name in $expected) {
    if (-not $seen.Contains($name)) { Add-QuillFinding Missing ($prefix + $name) }
  }
}

try {
  # Windows PowerShell can use compiler scratch files for Add-Type. Do not
  # run it with a temporary directory or this source tree inside the target.
  foreach ($outside in @($PSScriptRoot, [IO.Path]::GetTempPath(), $env:TEMP, $env:TMP)) {
    if (-not $outside) { continue }
    $absolute = [IO.Path]::GetFullPath($outside).TrimEnd('\') + '\'
    if ($absolute.StartsWith($InstallDir + '\', [StringComparison]::OrdinalIgnoreCase)) {
      throw 'choose a separate scratch and source directory'
    }
  }
  Add-Type -TypeDefinition $native -Language CSharp
  $history = [IO.Path]::Combine([IO.Path]::GetDirectoryName($PSScriptRoot), 'build', 'nsis-history')
  $sources = [Collections.Generic.Stack[IDisposable]]::new()
  try {
    Open-QuillDirectories $history $sources $false
    $text = [QuillLegacyInventory]::ReadManifest([IO.Path]::Combine($history, "$Version.json")) -replace '\r?\n', "`r`n"
  } finally {
    while ($sources.Count) { $sources.Pop().Dispose() }
  }
  $sha = [Security.Cryptography.SHA256]::Create()
  try { $digest = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($text))).Replace('-', '') }
  finally { $sha.Dispose() }
  if ($digest -ne $reviewed[$Version]) { throw 'unexpected manifest' }
  $inventory = ConvertFrom-Json -InputObject $text
  if (-not [string]::Equals($inventory.version, $Version, [StringComparison]::Ordinal)) { throw 'wrong manifest' }
  $files = @{}
  $folders = @{}
  foreach ($property in $inventory.files.PSObject.Properties) {
    $files[$property.Name] = $property.Value
    $prefix = ''
    foreach ($part in $property.Name.Split('/')) {
      if (-not $folders.ContainsKey($prefix)) {
        $folders[$prefix] = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
      }
      [void]$folders[$prefix].Add($part)
      $prefix += "$part/"
    }
  }
} catch {
  Write-Output '检查工具或内置版本清单不可用。请使用完整、可信的源码，勿关闭系统保护。'
  exit 1
}

$held = [Collections.Generic.Stack[IDisposable]]::new()
try {
  Open-QuillDirectories $InstallDir $held $true
  Compare-QuillFolder $InstallDir ''
} catch {
  Add-QuillFinding Unknown '.'
} finally {
  while ($held.Count) { $held.Pop().Dispose() }
}

Write-Output "QuillMD $Version  匹配 $($counts.Matched)/$($files.Count)  额外项 $($counts.Extra)  缺少 $($counts.Missing)  内容不同 $($counts.Changed)  无法确认 $($counts.Unknown)"
if ($counts.Matched -ne $files.Count -or $counts.Extra -or $counts.Missing -or $counts.Changed -or $counts.Unknown) {
  Write-Output '请暂停覆盖安装或卸载，先到安装目录外独立备份并核对。不要把检查输出公开。'
  exit 2
}
Write-Output '仅当前文件清单匹配。仍需先备份个人资料、核对其他安装目录，勿据此运行旧卸载器。'
exit 0
