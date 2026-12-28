# 测试环境：自己发的证书、域名指到本机、起官网和路由器、编测试用的手
$ErrorActionPreference = 'Stop'
$c = New-SelfSignedCertificate -DnsName 'hub.test', '*.hub.test', 'evil.test', 'yrlove520.com' -CertStoreLocation Cert:\LocalMachine\My -NotAfter (Get-Date).AddDays(2)
$pw = ConvertTo-SecureString test -AsPlainText -Force; Export-PfxCertificate -Cert $c -FilePath $env:RUNNER_TEMP\t.pfx -Password $pw | Out-Null
Import-PfxCertificate -FilePath $env:RUNNER_TEMP\t.pfx -CertStoreLocation Cert:\LocalMachine\Root -Password $pw | Out-Null
Add-Content C:\Windows\System32\drivers\etc\hosts "`r`n127.0.0.1 hub.test`r`n127.0.0.1 k7m3p9xa.hub.test`r`n127.0.0.1 w4t8n2hc.hub.test`r`n127.0.0.1 evil.test`r`n127.0.0.1 yrlove520.com`r`n"
# Edge 第一次打开的欢迎页、翻译提示关掉，截图干净
$e = 'HKLM:\SOFTWARE\Policies\Microsoft\Edge'; New-Item $e -Force | Out-Null; foreach ($n in 'HideFirstRunExperience') { Set-ItemProperty $e $n 1 -Type DWord }; foreach ($n in 'TranslateEnabled', 'DefaultBrowserSettingEnabled', 'StartupBoostEnabled', 'BackgroundModeEnabled', 'PersonalizationReportingEnabled') { Set-ItemProperty $e $n 0 -Type DWord }
dotnet build win/win.csproj -c Release -v q | Select-Object -Last 3
npm i --no-save --no-audit --no-fund playwright-core@1.56.1 2>&1 | Select-Object -Last 1
Start-Process node -ArgumentList 'win/server.mjs', (Resolve-Path ../..).Path, "$env:RUNNER_TEMP\t.pfx" -RedirectStandardOutput shots\server.txt -RedirectStandardError shots\server-err.txt -NoNewWindow
for ($i = 0; $i -lt 60; $i++) { if ((Get-Content shots\server.txt -ErrorAction SilentlyContinue) -match 'ready') { 'server ready'; $global:LASTEXITCODE = 0; return }; Start-Sleep -Milliseconds 500 }
Get-Content shots\server-err.txt; exit 1
