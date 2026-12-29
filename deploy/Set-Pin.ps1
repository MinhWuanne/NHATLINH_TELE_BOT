#requires -Version 5.1
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
$t=Read-Host 'New Telegram admin PIN (6-12 digits, hidden)' -AsSecureString
try{
    $env:NL_SETUP_PIN=[pscredential]::new('pin',$t).GetNetworkCredential().Password
    node.exe deploy/office-config.mjs pin
    if($LASTEXITCODE){throw 'PIN setup failed'}
    Write-Host 'Updated PIN salt and hash in .env'
}finally{
    $t.Dispose()
    [Environment]::SetEnvironmentVariable('NL_SETUP_PIN',$null,'Process')
}
