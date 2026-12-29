[CmdletBinding()]
param([string]$Server,[ValidateRange(1,65535)][int]$Port=4179)
$ErrorActionPreference='Stop'
# No WMI/CIM or admin privileges needed. No SSID, MAC or passwords collected.
$rows=foreach($nic in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()){
  if($nic.OperationalStatus -ne 'Up' -or $nic.NetworkInterfaceType -eq 'Loopback'){continue}
  foreach($ip in $nic.GetIPProperties().UnicastAddresses){
    if($ip.Address.AddressFamily -ne 'InterNetwork'){continue}
    $bytes=$ip.Address.GetAddressBytes()
    $mask=$ip.IPv4Mask.GetAddressBytes()
    $bits=0
    for($i=0;$i -lt 4;$i++){
      $bytes[$i]=$bytes[$i] -band $mask[$i]
      $bits+=([Convert]::ToString($mask[$i],2) -replace '0','').Length
    }
    [pscustomobject]@{Adapter=$nic.Name;IPv4=$ip.Address.ToString();Subnet=($bytes -join '.')+'/'+$bits}
  }
}
if(!$rows){throw 'No active IPv4 interface. Check office Wi-Fi.'}
$rows | Format-Table -AutoSize
if($Server){
  if($Server -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' -or
    $Server -notmatch '^\d{1,3}(\.\d{1,3}){3}$' -or !($Server -as [ipaddress])){throw 'Enter your office server private IPv4 address.'}
  $tcp=New-Object Net.Sockets.TcpClient
  $ok=$false
  $reason=''
  try{
    $task=$tcp.ConnectAsync([ipaddress]$Server,$Port)
    $ok=$task.Wait(3500) -and $tcp.Connected
    if(!$ok){$reason='Timeout'}
  }catch{$reason=$_.Exception.GetBaseException().Message}
  finally{$tcp.Dispose()}
  [pscustomobject]@{RemoteAddress=$Server;RemotePort=$Port;TcpTestSucceeded=$ok;Detail=$reason}
}
