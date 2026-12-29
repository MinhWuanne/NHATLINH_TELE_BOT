#requires -Version 5.1
[CmdletBinding(SupportsShouldProcess)]
param([switch]$AutoStart,[switch]$OfficeFirewall,[switch]$AutoRenew,[switch]$Replace)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location -LiteralPath $root
$node=(Get-Command node.exe).Source
if(-not (Test-Path -LiteralPath '.env')){throw 'Create .env from .env.example first.'}
if(-not (Test-Path 'node_modules\dotenv')){throw 'Run npm.cmd ci first.'}
$preflight=@'
import 'dotenv/config';
import {networkInterfaces} from 'node:os';
import {officePolicy,officeEndpoint} from './web/office.js';
import {readFileSync} from 'node:fs';
import {createSecureContext} from 'node:tls';
import {X509Certificate} from 'node:crypto';
const e=process.env,ip=e.WEB_BIND||'127.0.0.1',port=Number(e.WEB_PORT||4178),net=e.WEB_NETWORKS||'127.0.0.1/32';
const valid=officePolicy(ip,net,e.WEB_ACCESS||'BOTH',networkInterfaces());
if(!valid(ip)||!Number.isInteger(port)||port<1||port>65535||e.BOT_ONLY==='1')throw Error('Invalid Web configuration');
const {name}=officeEndpoint(ip,port,e.WEB_HOSTNAME);
if(ip!=='127.0.0.1'){
  const cert=readFileSync(e.WEB_CERT),key=readFileSync(e.WEB_KEY);
  createSecureContext({cert,key});
  const x=new X509Certificate(cert);
  if(!(name?x.checkHost(name,{subject:'never'}):x.checkIP(ip))||Date.parse(x.validTo)<=Date.now()||Date.parse(x.validFrom)>Date.now())throw Error('Check DNS/IP SAN or expiry');
}
console.log(JSON.stringify({ip,port,net}));
'@
$settings=$preflight | & $node --input-type=module
if($LASTEXITCODE){throw 'Preflight failed'}
$cfg=$settings | ConvertFrom-Json
Write-Output ("Web {0} port {1} network {2}" -f $cfg.ip,$cfg.port,$cfg.net)
$user=[Security.Principal.WindowsIdentity]::GetCurrent().Name
if($AutoRenew -and !$WhatIfPreference){
  & $node deploy/check-office.mjs --offline
  if($LASTEXITCODE){throw 'Office preflight failed'}
  $certScript=Join-Path $PSScriptRoot 'Office-Certificate.ps1'
  $powershell=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  & $powershell -NoProfile -NonInteractive -File $certScript -Renew
  if($LASTEXITCODE){throw 'Verify DuckDNS renewal under this Windows account before scheduling'}
}
if($AutoStart -or $AutoRenew){
  $names=@()
  if($AutoStart){$names+='NhatLinh-Web'}
  if($AutoRenew){$names+='NhatLinh-Certificate'}
  foreach($task in $names){
    $prior=Get-ScheduledTask -TaskPath '\' -TaskName $task -ErrorAction SilentlyContinue
    if($prior -and (!$Replace -or $prior.State -eq 'Running')){
      throw "Task $task exists. Stop it first and review -Replace."
    }
  }
}
if($OfficeFirewall){
  if($cfg.ip -eq '127.0.0.1'){throw 'Set a dedicated office LAN and HTTPS first'}
  $nic=Get-NetIPAddress -IPAddress $cfg.ip -AddressFamily IPv4
  $profile=(Get-NetConnectionProfile -InterfaceIndex $nic.InterfaceIndex).NetworkCategory
  if($profile -notin 'Private','DomainAuthenticated'){throw 'Use a private office network.'}
  $old=Get-NetFirewallRule -Name 'NhatLinh-Office' -ErrorAction SilentlyContinue
  if($old -and !$Replace){throw 'Existing firewall rule. Review -Replace.'}
}
$secret=$null
try{
  if(($AutoStart -or $AutoRenew) -and $PSCmdlet.ShouldProcess($user,'Schedule office tasks under the current Windows account')){
    $secret=Read-Host "Windows password for $user (not PIN, hidden)" -AsSecureString
    if(!$secret.Length){throw 'Windows password required'}
    $reg=@{User=$user;Password=[pscredential]::new($user,$secret).GetNetworkCredential().Password;RunLevel='Limited';Force=$Replace.IsPresent}
    if($AutoStart){
      $trigger=New-ScheduledTaskTrigger -AtStartup
      $act=New-ScheduledTaskAction -Execute $node -WorkingDirectory $root -Argument 'deploy/watch.mjs'
      $opts=New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
      Register-ScheduledTask -TaskName 'NhatLinh-Web' -Action $act -Trigger $trigger -Settings $opts @reg
    }
    if($AutoRenew){
      $trigger=New-ScheduledTaskTrigger -Daily -At '09:17'
      $act=New-ScheduledTaskAction -Execute $powershell -WorkingDirectory $root -Argument ('-NoProfile -NonInteractive -File "'+$certScript+'" -Renew')
      $opts=New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 45) -MultipleInstances IgnoreNew
      Register-ScheduledTask -TaskName 'NhatLinh-Certificate' -Action $act -Trigger $trigger -Settings $opts @reg
    }
  }
}finally{
  $reg=$null
  if($secret){$secret.Dispose()}
}
if($OfficeFirewall -and $PSCmdlet.ShouldProcess($cfg.net,'Allow HTTPS on the selected office interface')){
  if($old){Remove-NetFirewallRule -Name 'NhatLinh-Office'}
  New-NetFirewallRule -Name 'NhatLinh-Office' -DisplayName 'Nhat Linh office HTTPS' -Profile Private,Domain -Direction Inbound -Action Allow -Protocol TCP -InterfaceAlias $nic.InterfaceAlias -Program $node -LocalAddress $cfg.ip -LocalPort $cfg.port -RemoteAddress $cfg.net
}
