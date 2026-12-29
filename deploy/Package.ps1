[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
$rev=git rev-parse --short HEAD
if($LASTEXITCODE){throw 'Run from a Git checkout'}
$zip=Join-Path $PWD "NhatLinh-$rev.zip"
if(Test-Path -LiteralPath $zip){throw 'Package already exists'}
$paths=@('src','web','test','scripts','fixtures','deploy','docs','database/migrations','database/schema.sql','package.json','package-lock.json','.env.example','README.md')
$files=git ls-tree -r --name-only HEAD -- $paths
if($LASTEXITCODE -or ($files | Where-Object {$_ -match '(?i)(^|/)\.env($|\.(?!example$))|\.(pem|pfx|key|gz|zip|xlsx|csv|log)$'})){throw 'Check package contents'}
git archive --format=zip --output=$zip HEAD -- $paths
if($LASTEXITCODE){throw 'Archive failed'}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive=[IO.Compression.ZipFile]::Open($zip,'Update')
try{
  $writer=New-Object IO.StreamWriter($archive.CreateEntry('RELEASE').Open())
  try{$writer.WriteLine($rev)}finally{$writer.Dispose()}
}finally{$archive.Dispose()}
Get-FileHash -LiteralPath $zip -Algorithm SHA256
