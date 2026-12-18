#Requires -RunAsAdministrator
$ErrorActionPreference = 'Continue'
$root = $PSScriptRoot
$log = Join-Path $root 'spoof_start.log'
Start-Transcript -Path $log -Force | Out-Null
function Say($m) { Write-Host $m; Write-Output $m }

try {
    Say "=== Umbrella HWID spoof: start/verify ==="
    $ts = & bcdedit.exe /enum '{current}' 2>&1 | Select-String -Pattern 'testsigning|nointegritychecks'
    Say ("bcdedit: " + ($ts -join ' '))

    $sc = & sc.exe start spoofer 2>&1
    Say ("sc start: " + ($sc -join ' '))
    Start-Sleep -Seconds 2
    $q = & sc.exe query spoofer 2>&1
    Say ("sc query: " + ($q -join ' '))

    Say "=== Disk serials (should be random) ==="
    Get-CimInstance Win32_DiskDrive | Select-Object Model, SerialNumber | Format-Table -AutoSize | Out-String | Write-Output

    Say ("MachineGuid: " + (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Cryptography').MachineGuid)
    Say "=== MAC ==="
    Get-NetAdapter | Select-Object Name, MacAddress, Status | Format-Table -AutoSize | Out-String | Write-Output
    Say "=== Volume serial C: ==="
    cmd /c vol C:

    Say "If disk serials are still the original ones, the driver did not load. Check event log:"
    Say "Get-WinEvent -LogName System -MaxEvents 100 | Where-Object { `$_.Message -match 'spoofer' }"
} catch {
    Say ("ERROR: " + $_.Exception.Message)
} finally {
    Stop-Transcript | Out-Null
}
Read-Host "Press Enter to exit"
