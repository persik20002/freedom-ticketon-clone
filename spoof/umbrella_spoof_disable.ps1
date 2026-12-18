#Requires -RunAsAdministrator
$ErrorActionPreference = 'Continue'
$root = $PSScriptRoot
$log = Join-Path $root 'spoof_disable.log'
Start-Transcript -Path $log -Force | Out-Null
function Say($m) { Write-Host $m; Write-Output $m }

try {
    Say "=== Umbrella HWID spoof: disable/restore ==="
    & sc.exe stop spoofer 2>&1 | Out-Null
    & sc.exe delete spoofer 2>&1 | Out-Null
    Say "Service removed."

    $oldGuidFile = Join-Path $root 'old_machineguid.txt'
    if (Test-Path -LiteralPath $oldGuidFile) {
        $old = (Get-Content -LiteralPath $oldGuidFile -Raw).Trim()
        if ($old) {
            Set-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Cryptography' -Name MachineGuid -Value $old
            Say ("MachineGuid restored: " + $old)
        }
    }

    $oldMacFile = Join-Path $root 'old_mac.txt'
    if (Test-Path -LiteralPath $oldMacFile) {
        $parts = (Get-Content -LiteralPath $oldMacFile -Raw).Trim() -split '\|', 2
        if ($parts.Count -eq 2) {
            try {
                Set-NetAdapterAdvancedProperty -Name $parts[0] -RegistryKeyword 'NetworkAddress' -RegistryValue ($parts[1] -replace '-', '') -ErrorAction Stop
                Say ("MAC restored on " + $parts[0])
            } catch {
                Say ("MAC restore failed: " + $_.Exception.Message)
            }
        }
    }

    $thumb = 'E447C806D07D1024846E4D6A55EF0139EE9F7137'
    & certutil.exe -delstore Root $thumb 2>&1 | Out-Null
    & certutil.exe -delstore TrustedPublisher $thumb 2>&1 | Out-Null
    Say "Test certificate removed from Root and TrustedPublisher (if present)."

    & bcdedit.exe /set testsigning off 2>&1 | Out-Null
    Say "Test signing disabled. Reboot required."
} catch {
    Say ("ERROR: " + $_.Exception.Message)
} finally {
    Stop-Transcript | Out-Null
}
Read-Host "Press Enter to exit"
