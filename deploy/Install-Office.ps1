#requires -Version 5.1
[CmdletBinding(SupportsShouldProcess)]
param([switch]$AutoStart,[switch]$OfficeFirewall)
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
if($OfficeFirewall){
  if($cfg.ip -eq '127.0.0.1'){throw 'Set a dedicated office LAN and HTTPS first'}
  $nic=Get-NetIPAddress -IPAddress $cfg.ip -AddressFamily IPv4
  $profile=(Get-NetConnectionProfile -InterfaceIndex $nic.InterfaceIndex).NetworkCategory
  if($profile -notin 'Private','DomainAuthenticated'){throw 'Use a private office network.'}
  if($PSCmdlet.ShouldProcess($cfg.net,'Allow HTTPS only on this office interface')){
    New-NetFirewallRule -Name 'NhatLinh-Office' -DisplayName 'Nhat Linh office HTTPS' -Profile Private,Domain -Direction Inbound -Action Allow -Protocol TCP -InterfaceAlias $nic.InterfaceAlias -Program $node -LocalAddress $cfg.ip -LocalPort $cfg.port -RemoteAddress $cfg.net
  }
}
if($AutoStart){
  $user=[Security.Principal.WindowsIdentity]::GetCurrent().Name
  $principal=New-ScheduledTaskPrincipal -UserId $user -LogonType S4U -RunLevel Limited
  $trigger=New-ScheduledTaskTrigger -AtStartup
  $act=New-ScheduledTaskAction -Execute $node -WorkingDirectory $root -Argument 'deploy/watch.mjs'
  $opts=New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
  if($PSCmdlet.ShouldProcess($user,'Register at next startup; do not start a second server now')){
    Register-ScheduledTask -TaskName 'NhatLinh-Web' -Action $act -Principal $principal -Trigger $trigger -Settings $opts
  }
}
