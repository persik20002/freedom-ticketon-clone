#Requires -RunAsAdministrator
$ErrorActionPreference = 'Continue'
$root = $PSScriptRoot
$log = Join-Path $root 'spoof_enable.log'
Start-Transcript -Path $log -Force | Out-Null
function Say($m) { Write-Host $m; Write-Output $m }

try {
    Say "=== Umbrella HWID spoof: enable ==="
    Say ("Time: " + (Get-Date))
    Say ("User: " + [Security.Principal.WindowsIdentity]::GetCurrent().Name)
    Say ("Root: " + $root)

    $sb = $null
    try {
        $sb = Confirm-SecureBootUEFI
        Say ("SecureBoot: " + $sb)
    } catch {
        Say ("SecureBoot: unknown (" + $_.Exception.Message + ")")
    }
    if ($sb -eq $true) {
        Say "WARNING: Secure Boot is ON. Disable it in BIOS (MSI: Settings > Advanced > Windows OS Configuration > Secure Boot > Disabled), then reboot. Test signing may not work with Secure Boot on."
    }

    try {
        $bl = Get-BitLockerVolume -MountPoint 'C:' -ErrorAction Stop
        Say ("BitLocker: ProtectionStatus=" + $bl.ProtectionStatus + " VolumeStatus=" + $bl.VolumeStatus)
        if ($bl.ProtectionStatus -eq 'On') {
            Suspend-BitLocker -MountPoint 'C:' -RebootCount 1 -ErrorAction Stop
            Say "BitLocker suspended for 1 reboot."
        }
    } catch {
        Say ("BitLocker check failed: " + $_.Exception.Message)
    }

    foreach ($n in 'umbrella-loader', 'dota2', 'steam', 'steamwebhelper', 'steamservice') {
        Get-Process -Name $n -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    }
    Say "Stopped loader/Steam processes (if running)."

    $cer = Join-Path $root 'spoofer.cer'
    $sysSrc = Join-Path $root 'spoofer.sys'
    if (-not (Test-Path -LiteralPath $cer)) { throw "Missing $cer" }
    if (-not (Test-Path -LiteralPath $sysSrc)) { throw "Missing $sysSrc" }

    Say "Installing test certificate..."
    $c1 = & certutil.exe -addstore -f Root $cer 2>&1
    $c2 = & certutil.exe -addstore -f TrustedPublisher $cer 2>&1
    Say ("certutil Root: " + (($c1 | Select-Object -Last 2) -join ' '))
    Say ("certutil TrustedPublisher: " + (($c2 | Select-Object -Last 2) -join ' '))

    $bcd = & bcdedit.exe /set testsigning on 2>&1
    Say ("bcdedit testsigning: " + ($bcd -join ' '))

    $mgPath = 'HKLM:\SOFTWARE\Microsoft\Cryptography'
    $oldGuid = (Get-ItemProperty -Path $mgPath -Name MachineGuid).MachineGuid
    $newGuid = [guid]::NewGuid().ToString()
    Set-ItemProperty -Path $mgPath -Name MachineGuid -Value $newGuid
    Say ("MachineGuid: " + $oldGuid + " -> " + $newGuid)
    Set-Content -LiteralPath (Join-Path $root 'old_machineguid.txt') -Value $oldGuid -Encoding ASCII

    try {
        $adapter = Get-NetAdapter -Physical -ErrorAction Stop | Where-Object { $_.Status -eq 'Up' } | Select-Object -First 1
        if ($adapter) {
            $oldMac = $adapter.MacAddress
            $rnd = 1..5 | ForEach-Object { Get-Random -Minimum 0 -Maximum 256 }
            $newMac = '02' + (($rnd | ForEach-Object { '{0:X2}' -f $_ }) -join '')
            $prop = Get-NetAdapterAdvancedProperty -Name $adapter.Name -RegistryKeyword 'NetworkAddress' -ErrorAction SilentlyContinue
            if ($prop) {
                Set-NetAdapterAdvancedProperty -Name $adapter.Name -RegistryKeyword 'NetworkAddress' -RegistryValue $newMac -ErrorAction Stop
                Say ("MAC: " + $oldMac + " -> " + $newMac + " on " + $adapter.Name)
                Set-Content -LiteralPath (Join-Path $root 'old_mac.txt') -Value ($adapter.Name + '|' + $oldMac) -Encoding UTF8
            } else {
                Say ("MAC: adapter " + $adapter.Name + " has no NetworkAddress property; skipped.")
            }
        } else {
            Say "MAC: no active physical adapter found; skipped."
        }
    } catch {
        Say ("MAC change failed: " + $_.Exception.Message)
    }

    $sysDst = Join-Path $env:SystemRoot 'System32\drivers\spoofer.sys'
    Copy-Item -LiteralPath $sysSrc -Destination $sysDst -Force
    Say ("Copied driver to " + $sysDst)
    & sc.exe delete spoofer 2>$null | Out-Null
    $sc = & sc.exe create spoofer type= kernel start= demand binPath= $sysDst 2>&1
    Say ("sc create: " + ($sc -join ' '))

    Say "=== DONE ==="
    Say "Reboot now. If Secure Boot is ON, disable it in BIOS first."
    Say "After reboot run umbrella_spoof_start.ps1 as administrator."
} catch {
    Say ("ERROR: " + $_.Exception.Message)
} finally {
    Stop-Transcript | Out-Null
}
Read-Host "Press Enter to exit"
