const { spawn } = require('node:child_process');
const psScript = `
$ErrorActionPreference = 'Stop'
try {
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml("<toast><visual><binding template='ToastGeneric'><text>GhostMetal — ответ готов</text><text>Проверка уведомления из плагина</text></binding></visual><audio src='ms-winsoundevent:Notification.Default'/></toast>")
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($toast)
Set-Content -Path "$env:TEMP\\gm-toast-test.txt" -Value "shown $(Get-Date -Format o)"
} catch { Set-Content -Path "$env:TEMP\\gm-toast-test.txt" -Value ("error " + $_.Exception.Message) }
`;
const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded], { detached: true, windowsHide: true, stdio: 'ignore' });
child.unref();
console.log('spawned');
