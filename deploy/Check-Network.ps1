[CmdletBinding()]
param([string]$Server,[ValidateRange(1,65535)][int]$Port=4179)
$ErrorActionPreference='Stop'
Get-NetIPConfiguration | Where-Object {$_.IPv4Address -and $_.NetAdapter.Status -eq 'Up'} |
  ForEach-Object {
    $nic=$_
    foreach($ip in $nic.IPv4Address){
      $addr=([ipaddress]$ip.IPAddress).GetAddressBytes()
      for($i=0;$i -lt 4;$i++){
        $bits=[Math]::Min(8,[Math]::Max(0,([int]$ip.PrefixLength-8*$i)))
        $addr[$i]=$addr[$i] -band (255 -shl (8-$bits))
      }
      [pscustomobject]@{
        Adapter=$nic.InterfaceAlias
        Profile=$nic.NetProfile.Name
        IPv4=$ip.IPAddress
        Subnet=($addr -join '.')+'/'+$ip.PrefixLength
      }
    }
  } | Format-Table -AutoSize
if($Server){
  if($Server -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' -or
    $Server -notmatch '^\d{1,3}(\.\d{1,3}){3}$' -or !($Server -as [ipaddress])){throw 'Enter your office server private IPv4 address.'}
  Test-NetConnection -ComputerName $Server -Port $Port -InformationLevel Detailed |
    Select-Object RemoteAddress,RemotePort,InterfaceAlias,SourceAddress,TcpTestSucceeded
}
