# Invoked only for the synthetic export made by test-pandoc-docx-tables-ui.mjs.
param([Parameter(Mandatory)][string]$Folder)
$ErrorActionPreference = 'Stop'

if (Get-Process -Name WINWORD -ErrorAction SilentlyContinue) {
    throw 'Word is already running. No documents were opened.'
}
$original = [IO.Path]::Combine($Folder, 'sample.docx')
$copy = [IO.Path]::Combine($Folder, 'edited.docx')
[IO.File]::Copy($original, $copy, $false)

# Reject unexpected external relationships or embedded code before starting Word.
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($copy)
try {
    foreach ($entry in $zip.Entries) {
        if ($entry.FullName -match '\.bin$|/embeddings/|/activeX/') { throw 'Unexpected embedded object' }
        if ($entry.FullName -notlike '*.rels') { continue }
        $xml = New-Object System.Xml.XmlDocument
        $xml.XmlResolver = $null
        $stream = $entry.Open()
        try { $xml.Load($stream) } finally { $stream.Dispose() }
        if ($xml.SelectSingleNode('//*[@TargetMode="External"]')) { throw 'Unexpected external relationship' }
    }
} finally {
    $zip.Dispose()
}

$word = New-Object -ComObject Word.Application
try {
    if ($word.Visible -or $word.Documents.Count) { throw 'Expected a private Word instance' }
    Write-Output "Word $($word.Version) build $($word.Build)"
    $none = [Type]::Missing
    foreach ($reopen in @($false, $true)) {
        # ConfirmConversions, AddToRecentFiles, Visible and OpenAndRepair are off.
        $documents = $word.Documents
        $doc = $documents.GetType().InvokeMember('Open', 'InvokeMethod', $null, $documents,
            @($copy, $false, $reopen, $false, $none, $none, $none, $none, $none, $none, $none, $false, $false))
        try {
            if ($doc.ReadOnly -ne $reopen) { throw 'Unexpected Word access mode' }
            if ($doc.Tables.Count -ne 3) { throw 'Expected three tables' }
            $doc.Repaginate()
            $middle = $doc.Tables.Item(3).Cell(2, 2).Range
            $prefix = if ($reopen) { 'EDIT-' } else { '' }
            if ($middle.Text -cne "${prefix}ZB1`rZC1`r`a") { throw 'Unexpected merged paragraphs in table 3' }
            $cell = $doc.Tables.Item(1).Cell(2, 1).Range
            if ($cell.InlineShapes.Count -ne 1 -or $cell.OMaths.Count -ne 1) {
                throw 'Expected an embedded image and an equation in the merged cell'
            }
            if (!$cell.Text.Contains([string][char]11) -or !$doc.Content.Text.Contains("10$([char]11)20")) {
                throw 'Missing Word line break in the merged or ordinary cell'
            }
            if ($doc.InlineShapes.Count -ne 3) { throw 'Missing formatted images' }
            $square = $doc.InlineShapes.Item(2)
            $wide = $doc.InlineShapes.Item(3)
            if ([math]::Abs($square.Width - 60) -gt 1 -or [math]::Abs($square.Height - 60) -gt 1 -or
                [math]::Abs($wide.Width - 72) -gt 1 -or [math]::Abs($wide.Height - 36) -gt 1) {
                throw 'Unexpected image dimensions in points'
            }
            # Pandoc omits empty paragraphs on readback. Check their position in Word.
            $blank = $doc.Tables.Item(1).Cell(4, 1).Range.Paragraphs
            if ($blank.Count -ne 3 -or $blank.Item(2).Range.Text.Trim()) { throw 'Missing blank paragraph' }
            $pdf = if ($reopen) { 'edited.pdf' } else { 'sample.pdf' }
            $path = [IO.Path]::Combine($Folder, $pdf)
            if ([IO.File]::Exists($path)) { throw 'Unexpected existing PDF' }
            $doc.ExportAsFixedFormat($path, 17, $false, 0, 0, 1, 1, 0, $false) # PDF without document properties
            Write-Output "Reopened=$reopen, $($doc.ComputeStatistics(2)) pages, 3 images, equation and line breaks present"
            if ($reopen) {
                if (!$cell.Text.StartsWith('EDIT-')) { throw 'Edit was not persisted' }
            } else {
                $middle.InsertBefore('EDIT-')
                $cell.InsertBefore('EDIT-')
                $doc.RemovePersonalInformation = $true
                $doc.Save()
            }
        } finally {
            $doc.Close([ref]0) # wdDoNotSaveChanges
        }
    }
} finally {
    if (!$word.Visible -and !$word.Documents.Count) { $word.Quit([ref]0) }
    [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($word)
}
