# 装一遍、打开、量内存、截图。measure.ps1 <安装包> <安装参数> <程序路径> <名字>
param($Setup, $SetupArgs, $Exe, $Name, $RunArgs = "x")
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$t = Measure-Command { Start-Process $Setup -ArgumentList $SetupArgs -Wait }
$Exe = [Environment]::ExpandEnvironmentVariables($Exe); $dir = Split-Path $Exe
$sz = (Get-ChildItem $dir -Recurse -File | Measure-Object Length -Sum).Sum
$sw = [Diagnostics.Stopwatch]::StartNew(); $p = Start-Process $Exe -ArgumentList $RunArgs -PassThru
while (-not $p.MainWindowHandle -or $p.MainWindowHandle -eq 0) { Start-Sleep -Milliseconds 50; $p.Refresh(); if ($sw.Elapsed.TotalSeconds -gt 30) { break } }
$win = $sw.ElapsedMilliseconds; Start-Sleep 12
$all = Get-CimInstance Win32_Process; $ids = @($p.Id); do { $n = $ids.Count; $ids += $all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | ForEach-Object ProcessId } while ($ids.Count -gt $n)
$mem = $ids | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue }
$self = (Get-Process -Id $p.Id).PrivateMemorySize64; $tot = ($mem | Measure-Object PrivateMemorySize64 -Sum).Sum
$b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp = New-Object Drawing.Bitmap $b.Width, $b.Height; [Drawing.Graphics]::FromImage($bmp).CopyFromScreen(0, 0, 0, 0, $bmp.Size); New-Item -Force -ItemType Directory shots | Out-Null; $bmp.Save("$pwd\shots\$Name.png")
"$Name 安装包 {0:N2} MB，装完占 {1:N2} MB，安装 {2:N1} 秒，窗口出来 {3} 毫秒，程序自己内存 {4:N0} MB，连网页一共 {5:N0} MB（{6} 个进程），屏幕 {7}x{8}" -f ((Get-Item $Setup).Length/1MB), ($sz/1MB), $t.TotalSeconds, $win, ($self/1MB), ($tot/1MB), $ids.Count, $b.Width, $b.Height | Tee-Object shots\$Name.txt
Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
