# 禾牧智运

生猪智能调运课程设计。使用模拟数据演示采购、竞价、调运申报和结算复盘，不会向交易平台下单。

## 六页业务原型

直接用浏览器打开 [禾牧智运.html](prototype/禾牧智运.html)，从工作台选择采购批次，进入利润测算和智能竞价，确认后分配调运量，最后登记实绩。数据保存在当前浏览器。

在 prototype 目录运行以下命令可重建页面并用 Windows 上的 Edge 做功能复测。

```powershell
npm ci
node build.cjs
node verify.cjs
```

## 独立竞价模块

[bidding](bidding) 采用 Node.js、mysql2 和 MySQL。它与六页原型各自运行，数据不互通。开发环境使用 Windows、Node.js 24 和 MySQL 5.7，限本机课程演示。

在 bidding 目录打开 PowerShell，将 HEMU_MYSQL_HOME 设为本机包含 bin/mysqld.exe 的安装目录。示例路径需按实际情况修改。

```powershell
$env:HEMU_MYSQL_HOME = 'D:\MySQL\MySQL5.7.26'
.\启动竞价系统.cmd
```

脚本在 %LOCALAPPDATA%\HemuBidMySQL 下初始化独立实例和随机凭据。数据库监听 127.0.0.1:13376，网页访问 http://127.0.0.1:18736/ 。请勿上传数据目录。已安装依赖且初始化过的环境可运行 node server.cjs 启动网页服务，需先确保数据库在线。

在 bidding 目录运行 node white.cjs 可直接测试自动延时分支。先完成 prototype 的 npm ci 并启动独立服务后，运行 node verify.cjs 可复测接口及数据库。该测试使用 18737 端口和 qa_ 前缀测试表。

## 竞价边界示例

在测算页填写 150 头、均重 120 kg、预计结算价 12.73 元/kg、损耗 2%、运杂费 3600 元、预算 23 万元、最低利润 3000 元。天邦报价 12.10 元/kg 时预计利润 3157.20 元，允许报价。增加到 12.11 元/kg 后预计利润 2977.20 元，系统拦截。
