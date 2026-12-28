# 打安装包：setup\build.ps1 <版本号> <官网地址> [测试包 1]。要先装 .NET SDK、Node、Inno Setup 6
param([string]$Ver, [string]$HubUrl, [string]$PcTest = '0', [string]$UpdPub = '')
$ErrorActionPreference = 'Stop'; Set-Location (Join-Path $PSScriptRoot '..')
if ($Ver -notmatch '^\d+\.\d+\.\d+$') { throw '版本号写成 7.2.0 这样' }; if ($HubUrl -notmatch '^https://[a-z0-9.-]+$') { throw '官网地址写成 https://域名' }
$a = @('build', 'OpenWrtAIPanel.csproj', '-c', 'Release', '-v', 'q', "-p:AppVer=$Ver", "-p:HubUrl=$HubUrl", "-p:PcTest=$PcTest"); if ($UpdPub) { $a += "-p:UpdPub=$UpdPub" } # 不给就用 update.pub
& dotnet @a; if ($LASTEXITCODE) { throw '编译没过' }
# 编进去的版本、官网地址、公钥对不对；正式包里不能有测试用的调试口
$b = [IO.File]::ReadAllBytes((Resolve-Path 'bin\Release\net472\OpenWrt AI Panel.exe')); $t = [Text.Encoding]::GetEncoding(28591).GetString($b)
foreach ($x in $Ver, $HubUrl, $UpdPub) { if ($x -and -not $t.Contains($x)) { throw "程序里没有 $x" } }
if ($PcTest -ne '1' -and $t.Contains([Text.Encoding]::GetEncoding(28591).GetString([Text.Encoding]::Unicode.GetBytes('remote-debugging')))) { throw '正式包里有调试口' }
# 微软的 WebView2 安装程序：从微软下载，核对微软的签名
$w = 'setup\MicrosoftEdgeWebview2Setup.exe'
if (-not (Test-Path $w)) { Invoke-WebRequest 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $w }
$g = Get-AuthenticodeSignature $w; if ($g.Status -ne 'Valid' -or $g.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') { Remove-Item $w; throw 'WebView2 安装程序的签名不对' }
$i = @("${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1; if (-not $i) { throw '没有 Inno Setup 6' }
& $i /Qp /DAppVer=$Ver setup\setup.iss; if ($LASTEXITCODE) { throw '打包没过' }
$o = Get-Item out\OpenWrt-AI-Panel-Setup.exe; "安装包 {0:N2} MB  SHA-256 {1}" -f ($o.Length / 1MB), (Get-FileHash $o).Hash.ToLower()
