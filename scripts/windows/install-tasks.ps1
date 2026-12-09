# Registers LeadRadar in Windows Task Scheduler (current user, no admin needed):
#   LeadRadar Server  - dashboard at logon         LeadRadar Radar - every 30 minutes
#   LeadRadar Digest  - every day 09:00            Missed runs (PC asleep/off) run as soon as possible.
# Remove with:  Get-ScheduledTask -TaskName 'LeadRadar*' | Unregister-ScheduledTask -Confirm:$false
$dir = (Resolve-Path "$PSScriptRoot").Path
$vbs = Join-Path $dir 'run-hidden.vbs'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10) -MultipleInstances IgnoreNew
$serverSettings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
function New-Act($cmd) { New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "`"$vbs`" `"$(Join-Path $dir $cmd)`"" -WorkingDirectory $dir }

$every30 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes 30)
$daily9 = New-ScheduledTaskTrigger -Daily -At '09:00'
$logon = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME

Register-ScheduledTask -TaskName 'LeadRadar Server' -Action (New-Act 'server.cmd') -Trigger $logon -Settings $serverSettings -Description 'LeadRadar dashboard on http://localhost:4100' -Force | Out-Null
Register-ScheduledTask -TaskName 'LeadRadar Radar' -Action (New-Act 'radar.cmd') -Trigger $every30 -Settings $settings -Description 'LeadRadar: fetch sources, AI classify, email hot leads' -Force | Out-Null
Register-ScheduledTask -TaskName 'LeadRadar Digest' -Action (New-Act 'digest.cmd') -Trigger $daily9 -Settings $settings -Description 'LeadRadar: daily digest email at 09:00' -Force | Out-Null
Get-ScheduledTask -TaskName 'LeadRadar*' | Select-Object TaskName, State
