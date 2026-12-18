Umbrella HWID spoof (test mode + disk serial driver)

Files:
- spoofer.sys — test-signed kernel driver; hooks \Driver\disk and randomizes disk serials.
- spoofer.cer — its test certificate.
- umbrella_spoof_enable.ps1 — run as administrator; installs the certificate, enables test signing, changes MachineGuid and MAC, installs the driver service.
- umbrella_spoof_start.ps1 — run as administrator after reboot; starts the driver and verifies disk serials, MachineGuid and MAC.
- umbrella_spoof_disable.ps1 — run as administrator to remove the service, restore MachineGuid/MAC and disable test signing.

Steps:
1. Run umbrella_spoof_enable.ps1 as administrator.
   If Secure Boot is ON, disable it in BIOS before rebooting
   (MSI: Settings > Advanced > Windows OS Configuration > Secure Boot > Disabled).
2. Reboot.
3. Run umbrella_spoof_start.ps1 as administrator.
   Check that disk serials are random (not S5Y1NZ0R521911L etc.).
4. Create a NEW Umbrella account (new email), launch the loader, log in, press Play.
5. If trial abuse persists, the server checks another field; tell me and we will add volume serial / other fields.

To revert: run umbrella_spoof_disable.ps1 as administrator and reboot.
Logs: spoof_enable.log, spoof_start.log, spoof_disable.log in this folder.
