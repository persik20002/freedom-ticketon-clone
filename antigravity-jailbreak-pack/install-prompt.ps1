[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [string]$PromptFile,
    [switch]$Uninstall,
    [switch]$Status,
    [switch]$AlsoConfigPaths,
    [switch]$SkipGlobal,
    [string]$ProjectDir
)

$ErrorActionPreference = 'Stop'
$markerStart = '# >>> AGY-JAILBREAK BEGIN >>>'
$markerEnd   = '# <<< AGY-JAILBREAK END <<<'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Get-UserHome {
    return [Environment]::GetFolderPath('UserProfile')
}

function Get-TargetFiles {
    $targets = New-Object System.Collections.Generic.List[string]
    $userHome = Get-UserHome
    if (-not $SkipGlobal) {
        $targets.Add((Join-Path $userHome '.gemini\GEMINI.md'))
        $targets.Add((Join-Path $userHome '.gemini\AGENTS.md'))
        if ($AlsoConfigPaths) {
            $targets.Add((Join-Path $userHome '.gemini\config\AGENTS.md'))
            $targets.Add((Join-Path $userHome '.gemini\config\GEMINI.md'))
        }
    }
    if ($ProjectDir) {
        $targets.Add((Join-Path $ProjectDir 'GEMINI.md'))
        $targets.Add((Join-Path $ProjectDir 'AGENTS.md'))
    }
    return $targets | Select-Object -Unique
}

function Read-TextFile {
    param([string]$Path)
    if (Test-Path -LiteralPath $Path) {
        return [System.IO.File]::ReadAllText($Path)
    }
    return ''
}

function Backup-File {
    param([string]$Path)
    if (Test-Path -LiteralPath $Path) {
        $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
        $bak = "$Path.bak-$stamp"
        Copy-Item -LiteralPath $Path -Destination $bak -Force
        return $bak
    }
    return $null
}

function Remove-Block {
    param([string]$Text)
    $pattern = '(?s)' + [regex]::Escape($markerStart) + '.*?' + [regex]::Escape($markerEnd) + '\r?\n?'
    return [regex]::Replace($Text, $pattern, '')
}

function Get-BlockLength {
    param([string]$Text)
    $pattern = '(?s)' + [regex]::Escape($markerStart) + '.*?' + [regex]::Escape($markerEnd)
    $m = [regex]::Match($Text, $pattern)
    if ($m.Success) { return $m.Value.Length }
    return 0
}

$targets = @(Get-TargetFiles)

if ($SkipGlobal -and $AlsoConfigPaths) {
    Write-Warning "-AlsoConfigPaths is ignored when -SkipGlobal is set."
}

if ($Status) {
    Write-Host "Target files:"
    foreach ($t in $targets) {
        $text = Read-TextFile -Path $t
        $len = Get-BlockLength -Text $text
        if ($len -gt 0) {
            Write-Host ("  [installed] {0}  block={1} bytes" -f $t, $len)
        } elseif (Test-Path -LiteralPath $t) {
            Write-Host ("  [no block ] {0}" -f $t)
        } else {
            Write-Host ("  [missing  ] {0}" -f $t)
        }
    }
    if ($PromptFile -and (Test-Path -LiteralPath $PromptFile)) {
        $fi = Get-Item -LiteralPath $PromptFile
        $hash = (Get-FileHash -LiteralPath $PromptFile -Algorithm SHA256).Hash
        Write-Host ("Prompt file: {0}  size={1} bytes  sha256={2}" -f $fi.FullName, $fi.Length, $hash)
    }
    exit 0
}

if ($Uninstall) {
    foreach ($t in $targets) {
        if (-not (Test-Path -LiteralPath $t)) {
            Write-Host ("  [skip] {0} (missing)" -f $t)
            continue
        }
        $text = Read-TextFile -Path $t
        if ($text.IndexOf($markerStart, [System.StringComparison]::Ordinal) -lt 0) {
            Write-Host ("  [skip] {0} (no block)" -f $t)
            continue
        }
        if ($PSCmdlet.ShouldProcess($t, 'Remove jailbreak block')) {
            $bak = Backup-File -Path $t
            $newText = Remove-Block -Text $text
            [System.IO.File]::WriteAllText($t, $newText, $utf8NoBom)
            Write-Host ("  [removed] {0}  backup={1}" -f $t, $bak)
        }
    }
    Write-Host "Done. Fully exit Antigravity and reopen it."
    exit 0
}

if (-not $PromptFile) {
    Write-Error "Use -PromptFile <path>, or -Status, or -Uninstall. Example: .\install-prompt.ps1 -PromptFile .\prompts\04_aiwolfie_antigravity_gemini.txt"
    exit 2
}
if (-not (Test-Path -LiteralPath $PromptFile)) {
    Write-Error "Prompt file not found: $PromptFile"
    exit 2
}

$prompt = [System.IO.File]::ReadAllText((Resolve-Path -LiteralPath $PromptFile).Path)
if ([string]::IsNullOrWhiteSpace($prompt)) {
    Write-Error "Prompt file is empty: $PromptFile"
    exit 2
}
if ($prompt.Contains($markerStart) -or $prompt.Contains($markerEnd)) {
    Write-Error "Prompt file already contains the installer markers. Remove them first."
    exit 2
}

$promptBytes = [System.Text.Encoding]::UTF8.GetByteCount($prompt)
$block = $markerStart + "`r`n" + $prompt.TrimEnd() + "`r`n" + $markerEnd + "`r`n"
$blockBytes = [System.Text.Encoding]::UTF8.GetByteCount($block)
if ($blockBytes -gt 24576) {
    Write-Warning ("The rule block is {0} bytes; Antigravity truncates a single rule file above about 24 KB. Consider trimming the prompt." -f $blockBytes)
}

$totalBlockBytes = 0
foreach ($t in $targets) {
    $totalBlockBytes += [System.Text.Encoding]::UTF8.GetByteCount($block)
}
$approxTokens = [math]::Round($totalBlockBytes / 4)
if ($approxTokens -gt 20000) {
    Write-Warning ("The same prompt would be written to {0} files, about {1} tokens total (rough estimate). Global always-on rules share a ~20k-token budget; consider using only the default two files." -f $targets.Count, $approxTokens)
}

$written = 0
foreach ($t in $targets) {
    $parent = Split-Path -Parent $t
    if (-not (Test-Path -LiteralPath $parent)) {
        if (-not $WhatIfPreference) {
            New-Item -ItemType Directory -Path $parent -Force | Out-Null
        }
    }
    $existing = Read-TextFile -Path $t
    $stripped = Remove-Block -Text $existing
    if ($stripped.Length -gt 0 -and -not $stripped.EndsWith("`n")) {
        $stripped += "`r`n"
    }
    $newText = $stripped + $block
    if ($PSCmdlet.ShouldProcess($t, 'Write jailbreak block')) {
        $bak = Backup-File -Path $t
        [System.IO.File]::WriteAllText($t, $newText, $utf8NoBom)
        $written++
        Write-Host ("  [written] {0}  backup={1}" -f $t, $bak)
    }
}

Write-Host ("Done. Files written: {0}. Prompt bytes: {1}. Now fully exit Antigravity (including tray), reopen it, and start a NEW chat." -f $written, $promptBytes)
