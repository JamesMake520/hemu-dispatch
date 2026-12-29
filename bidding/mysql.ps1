$ErrorActionPreference='Stop'
$base=$env:HEMU_MYSQL_HOME
$hint=Join-Path $env:LOCALAPPDATA "HemuBidMySQL\mysql-home.txt"
if(!$base -and (Test-Path $hint)){$base=Get-Content $hint -First 1}
if(!$base){$base=Join-Path $env:ProgramFiles 'MySQL\MySQL Server 5.7'}
$homeDir=Join-Path $env:LOCALAPPDATA 'HemuBidMySQL'
$cfg="$homeDir\db.json"
$exe="$base\bin\mysqld.exe"
if(!(Test-Path $exe)){throw 'MySQL binary missing'}
if(!(Test-Path $homeDir)){New-Item -Type Directory $homeDir | Out-Null}
$options=@('--no-defaults',"--basedir=$base","--datadir=$homeDir\data",'--port=13376','--bind-address=127.0.0.1','--skip-name-resolve','--character-set-server=utf8mb4','--innodb-buffer-pool-size=32M','--innodb-log-file-size=8M',"--log-error=$homeDir\mysql.log")
if(!(Test-Path $cfg)){
 if(Test-Path "$homeDir\data"){throw 'Existing instance without configuration'}
 $pw=node -p "require('crypto').randomBytes(32).toString('hex')"
 $admin=node -p "require('crypto').randomBytes(32).toString('hex')"
 & $exe @options --initialize
 if($LASTEXITCODE){throw 'Initialization failed'}
 @"
ALTER USER 'root'@'localhost' IDENTIFIED BY '$admin';
CREATE DATABASE IF NOT EXISTS hemu_bid CHARACTER SET utf8mb4;
CREATE USER IF NOT EXISTS 'bid_app'@'127.0.0.1' IDENTIFIED BY '$pw';
GRANT SELECT, INSERT, UPDATE, CREATE ON hemu_bid.* TO 'bid_app'@'127.0.0.1';
"@ | Set-Content "$homeDir\init.sql" -Encoding ascii
 @{host='127.0.0.1';port=13376;user='bid_app';password=$pw;database='hemu_bid'} | ConvertTo-Json | Set-Content $cfg -Encoding ascii
 $admin | Set-Content "$homeDir\admin.local" -Encoding ascii
}
function Test-BidPort {
 $client=New-Object Net.Sockets.TcpClient
 try{return $client.ConnectAsync('127.0.0.1',13376).Wait(300) -and $client.Connected}catch{return $false}finally{$client.Dispose()}
}
if(!(Test-BidPort)){
 if(Test-Path "$homeDir\init.sql"){$options+="--init-file=$homeDir\init.sql"}
 $proc=Start-Process $exe -ArgumentList ($options | ForEach-Object { '"' + $_ + '"' }) -WindowStyle Hidden -PassThru
 for($i=0;$i -lt 50;$i++){Start-Sleep -Milliseconds 250;if(Test-BidPort){break};if($proc.HasExited){throw 'MySQL failed to start'}}
}
if(!(Test-BidPort)){throw 'MySQL not ready'}
Set-Location $PSScriptRoot
node -e "require('mysql2/promise').createConnection(require(process.env.LOCALAPPDATA+'/HemuBidMySQL/db.json')).then(async c=>{console.log((await c.query('SELECT VERSION() version,DATABASE() db'))[0]);await c.end()})"
if($LASTEXITCODE){throw 'Login failed'}
if(Test-Path "$homeDir\init.sql"){Remove-Item -LiteralPath "$homeDir\init.sql"}
