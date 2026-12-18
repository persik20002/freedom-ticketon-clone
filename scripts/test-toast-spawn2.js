const { spawnSync } = require('node:child_process');
const psScript = `
$ErrorActionPreference = 'Stop'
try {
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml("<toast><visual><binding template='ToastGeneric'><text>GhostMetal test</text><text>spawn test</text></binding></visual></toast>")
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($toast)
Write-Output "SHOWN"
} catch { Write-Output ("ERR " + $_.Exception.Message) }
`;
const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded], { encoding: 'utf8', timeout: 20000 });
console.log('status', r.status, 'stdout', JSON.stringify(r.stdout), 'stderr', JSON.stringify(r.stderr), 'error', r.error && r.error.message);
