#requires -Version 5.1
[CmdletBinding()]
param([switch]$Renew,[switch]$CheckOnly)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$VerbosePreference='SilentlyContinue'
$DebugPreference='SilentlyContinue'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
$stage='office network'
try {
  $config=& node.exe deploy/office-config.mjs network
  if($LASTEXITCODE){throw 'Network'}
  $domain=$config.Trim()
  if($domain -notmatch '^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.duckdns\.org$'){throw 'Domain'}
  $stage='Posh-ACME 4.37.1'
  [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
  Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1') -Global
  $env:POSHACME_HOME=Join-Path $env:LOCALAPPDATA 'NhatLinh\ACME'
  if(!(Test-Path $env:POSHACME_HOME)){
    if($Renew){throw 'Missing ACME profile'}
    New-Item -ItemType Directory -Path $env:POSHACME_HOME -Force | Out-Null
  }
  Import-Module Posh-ACME -RequiredVersion 4.37.1
  if($CheckOnly){Write-Host "DNS and module OK: $domain";return}
  $stage='LE_PROD account'
  Set-PAServer LE_PROD | Out-Null
  if($Renew){
    $stage='renewal'
    if(!(Get-PAOrder -MainDomain $domain)){throw 'Missing order'}
    Submit-Renewal -MainDomain $domain -ErrorAction Stop -WarningAction SilentlyContinue | Out-Null
  }else{
    Write-Host "Request certificate for $domain. Domain will be public. DuckDNS TXT will be replaced."
    Write-Host "Read Let's Encrypt terms: https://letsencrypt.org/repository/"
    if((Read-Host 'Type YES only if you own this name and agree to the terms').Trim() -ine 'YES'){throw 'Cancelled'}
    if(!(Get-PAAccount)){New-PAAccount -AcceptTOS | Out-Null}
    $stage='DuckDNS token'
    do{
      $t=Read-Host 'DuckDNS token (36 characters, hidden); Enter cancels' -AsSecureString
      if(!$t.Length){throw 'Cancelled'}
      try{
        $value=[pscredential]::new('duck',$t).GetNetworkCredential().Password.Trim()
        $valid=$value -match '^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$'
        if($valid){$token=ConvertTo-SecureString $value -AsPlainText -Force}
        else{Write-Host ("Received {0}/36 characters. Copy all 4 hyphens." -f $value.Length)}
      }finally{$value=$null;$t.Dispose()}
    }until($valid)
    $stage='DNS-01'
    try{
      $params=@{DuckDomain=$domain.Split('.')[0];DuckToken=$token}
      New-PACertificate $domain -Plugin DuckDNS -PluginArgs $params -UseSerialValidation -AcceptTOS -WarningAction SilentlyContinue | Out-Null
    }finally{$token.Dispose();$params=$null}
  }
  $stage='verify certificate and key'
  $cert=Get-PACertificate -MainDomain $domain
  if(!$cert.FullChainFile -or !$cert.KeyFile){throw 'Missing files'}
  $action=if($Renew){'renew'}else{'certificate'}
  & node.exe deploy/office-config.mjs $action $cert.FullChainFile $cert.KeyFile
  if($LASTEXITCODE){throw 'Verify'}
  Write-Host "Certificate OK for $domain"
}catch{
  Write-Host "Failed: $stage. Keep credentials private." -ForegroundColor Red
  exit 1
}
