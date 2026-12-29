$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$url='http://127.0.0.1:18738'
if(!(Test-Path 'node_modules\mysql2')){npm.cmd ci --omit=dev;if($LASTEXITCODE){throw 'npm ci failed'}}
& "$PSScriptRoot\mysql.ps1"
function Test-BidWeb {
 try {return $null -ne (Invoke-RestMethod -Uri "$url/api/state" -TimeoutSec 2).revision}catch{return $false}
}
if(!(Test-BidWeb)){
 $web=Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList 'server.cjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
 for($i=0;$i -lt 15;$i++){Start-Sleep -Milliseconds 250;if(Test-BidWeb){break};if($web.HasExited){throw 'Server startup failed'}}
}
if(!(Test-BidWeb)){throw 'Server not ready'}
Start-Process $url
