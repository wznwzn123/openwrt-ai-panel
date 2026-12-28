; 电脑版安装包（Inno Setup 6）。双击就装：没有「下一步」，一个小窗口装完自己打开；装在用户目录，不要管理员权限。
; ISCC /DAppVer=7.2.0 setup.iss；自动更新时带 /VERYSILENT /UPDATE=1。界面上的字照 docs/1228-会话交接-2.md「新加的字」
#ifndef AppVer
  #define AppVer "0.0.1"
#endif
#ifndef Src
  #define Src "..\bin\Release\net472"
#endif
#define N "OpenWrt AI Panel"
[Setup]
AppId={{6B1B6B0E-3C1D-4F0B-9E57-9A1C7C2D7F11}
AppName={#N}
AppVersion={#AppVer}
AppVerName={#N}
AppPublisher=wznwzn123
VersionInfoVersion={#AppVer}
VersionInfoProductName={#N}
VersionInfoDescription={#N}
DefaultDirName={localappdata}\Programs\{#N}
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableWelcomePage=yes
DisableReadyPage=yes
DisableReadyMemo=yes
DisableFinishedPage=yes
DisableStartupPrompt=yes
UsePreviousAppDir=no
PrivilegesRequired=lowest
MinVersion=10.0.14393
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\out
OutputBaseFilename=OpenWrt-AI-Panel-Setup
SetupIconFile=..\app.ico
UninstallDisplayIcon={app}\{#N}.exe
UninstallDisplayName={#N}
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
ShowLanguageDialog=no
CloseApplications=no
RestartApplications=no
SetupLogging=yes
[Languages]
Name: "zh"; MessagesFile: "compiler:Default.isl"
[LangOptions]
LanguageName=简体中文
LanguageID=$0804
DialogFontName=Microsoft YaHei UI
[Messages]
SetupAppTitle={#N}
SetupWindowTitle={#N}
UninstallAppTitle={#N}
UninstallAppFullTitle={#N}
WinVersionTooLowError=需要 Windows 10 或更高版本
ButtonOK=确定
ButtonCancel=取消
[Files]
Source: "{#Src}\Microsoft.Web.WebView2.Core.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Src}\Microsoft.Web.WebView2.WinForms.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Src}\runtimes\*"; DestDir: "{app}\runtimes"; Flags: ignoreversion recursesubdirs
Source: "MicrosoftEdgeWebview2Setup.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Src}\{#N}.exe.config"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Src}\{#N}.exe"; DestDir: "{app}"; Flags: ignoreversion; AfterInstall: Runtime
Source: "logo.bmp"; Flags: dontcopy
[Icons]
Name: "{userprograms}\{#N}"; Filename: "{app}\{#N}.exe"; AppUserModelID: "wznwzn123.OpenWrtAIPanel"
Name: "{userdesktop}\{#N}"; Filename: "{app}\{#N}.exe"; AppUserModelID: "wznwzn123.OpenWrtAIPanel"; Check: FirstTime
[Run]
Filename: "{app}\{#N}.exe"; Parameters: "{code:RunArgs}"; Flags: nowait
[UninstallRun]
Filename: "{app}\{#N}.exe"; Parameters: "--quit"; RunOnceId: "quit"; Flags: runhidden
[UninstallDelete]
Type: filesandordirs; Name: "{localappdata}\{#N}"
Type: dirifempty; Name: "{app}"
[Code]
var Cover, Bar, Fill: TPanel; Title: TNewStaticText; Fresh, Fine: Boolean;
const Key = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{6B1B6B0E-3C1D-4F0B-9E57-9A1C7C2D7F11}_is1';

function Updating: Boolean; begin Result := ExpandConstant('{param:UPDATE|0}') = '1'; end;
function FirstTime: Boolean; begin Result := Fresh; end; // 更新、重装时不再往桌面放：用户可能自己删掉了
function RunArgs(P: String): String; begin if Updating then Result := '--updated' else Result := ''; end;

function InitializeSetup: Boolean;
var R: Cardinal;
begin
  Result := True; Fresh := not RegKeyExists(HKCU, Key);
  // .NET Framework 4.7.2：Windows 10 1803 起自带
  if not RegQueryDWordValue(HKLM, 'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full', 'Release', R) or (R < 461808) then begin
    if not WizardSilent then MsgBox('需要 Windows 10 或更高版本', mbError, MB_OK); Result := False;
  end;
end;

procedure Look(F: TForm; Tx: String; var C: TPanel; var L: TNewStaticText);
var B: TBitmapImage;
begin
  C := TPanel.Create(F); C.Parent := F; C.Align := alClient; C.BevelOuter := bvNone; C.ParentBackground := False; C.Color := clWhite; C.BringToFront;
  ExtractTemporaryFile('logo.bmp'); B := TBitmapImage.Create(F); B.Parent := C; B.Bitmap.AlphaFormat := afDefined; B.Bitmap.LoadFromFile(ExpandConstant('{tmp}\logo.bmp')); B.BackColor := clWhite; B.Stretch := True; B.SetBounds(ScaleX(26), ScaleY(28), ScaleX(52), ScaleY(52));
  L := TNewStaticText.Create(F); L.Parent := C; L.AutoSize := False; L.Color := clWhite; L.Font.Name := 'Microsoft YaHei UI'; L.Font.Size := 12; L.Font.Style := [fsBold]; L.Font.Color := $1C1511; L.Caption := Tx; L.SetBounds(ScaleX(96), ScaleY(32), ScaleX(240), ScaleY(26));
end;

procedure InitializeWizard;
begin
  WizardForm.ClientWidth := ScaleX(360); WizardForm.ClientHeight := ScaleY(108); WizardForm.Position := poScreenCenter; WizardForm.Caption := '{#N}'; WizardForm.BorderIcons := [];
  Look(WizardForm, '正在安装…', Cover, Title);
  Bar := TPanel.Create(WizardForm); Bar.Parent := Cover; Bar.BevelOuter := bvNone; Bar.ParentBackground := False; Bar.Color := $ECE7E4; Bar.SetBounds(ScaleX(96), ScaleY(66), ScaleX(238), ScaleY(6));
  Fill := TPanel.Create(WizardForm); Fill.Parent := Bar; Fill.BevelOuter := bvNone; Fill.ParentBackground := False; Fill.Color := $1C1511; Fill.SetBounds(0, 0, 0, ScaleY(6));
end;
// 双击就装：每一页都自动点「下一步」（按钮被我们的画面盖住了，用户看不到）
function PostMessage(H: HWND; M: UINT; W, L: Longint): BOOL; external 'PostMessageW@user32.dll stdcall';
procedure CurPageChanged(P: Integer); begin if (P <> wpInstalling) and (P <> wpPreparing) and (P <> wpFinished) then PostMessage(WizardForm.NextButton.Handle, $00F5, 0, 0); end;
procedure CurInstallProgressChanged(Cur, Max: Integer); begin if Max > 0 then Fill.Width := Bar.Width * Cur div Max; end;
procedure CancelButtonClick(CurPageID: Integer; var Cancel, Confirm: Boolean); begin Confirm := False; end;

// 开着的先退出（重装、更新）
function PrepareToInstall(var NeedsRestart: Boolean): String;
var E: String; R: Integer;
begin
  Result := ''; E := ExpandConstant('{app}\{#N}.exe'); if FileExists(E) then Exec(E, '--quit', '', SW_HIDE, ewWaitUntilTerminated, R);
end;

// 装系统组件时不知道到了几成：进度条慢慢往前走，不要停着像卡住了
function SetTimer(H, ID, E, F: LongWord): LongWord; external 'SetTimer@user32.dll stdcall';
function KillTimer(H, ID: LongWord): BOOL; external 'KillTimer@user32.dll stdcall';
var Cr: Extended;
procedure Crawl(H, M, ID, T: LongWord); begin Cr := Cr + (Bar.Width * 0.95 - Cr) * 0.0025; Fill.Width := Round(Cr); end;

// 文件都放好以后、打开程序以前（[Run] 比 ssPostInstall 早，写在那里程序会先打开）
procedure Runtime;
var R: Integer; E: String; T: LongWord;
begin
  E := ExpandConstant('{app}\');
  if Exec(E + '{#N}.exe', '--runtime', '', SW_HIDE, ewWaitUntilTerminated, R) and (R = 3) then begin // 缺 WebView2
    Title.Caption := '正在安装系统组件…'; Title.Refresh; Cr := 0; Fill.Width := 0; T := SetTimer(0, 0, 50, CreateCallback(@Crawl));
    repeat
      Exec(E + 'MicrosoftEdgeWebview2Setup.exe', '/silent /install', '', SW_HIDE, ewWaitUntilTerminated, R);
      Exec(E + '{#N}.exe', '--runtime', '', SW_HIDE, ewWaitUntilTerminated, R);
    until (R <> 3) or WizardSilent or (MsgBox('系统组件安装失败' + #13#10 + '请连接网络后重试', mbError, MB_RETRYCANCEL) <> IDRETRY);
    KillTimer(0, T); Fill.Width := Bar.Width;
  end;
end;
procedure CurStepChanged(S: TSetupStep);
begin
  if S = ssDone then Fine := True;
  if S = ssPostInstall then RegWriteStringValue(HKCU, Key, 'UninstallString', '"' + ExpandConstant('{uninstallexe}') + '" /VERYSILENT'); // 卸载用我们自己的确认框
end;

// 自动更新没装成：把原来的程序再打开，它会写「更新失败」
procedure DeinitializeSetup;
var E: String; R: Integer;
begin
  E := ExpandConstant('{localappdata}\Programs\{#N}\{#N}.exe'); if Updating and (not Fine) and FileExists(E) then Exec(E, '--updfail', '', SW_SHOWNORMAL, ewNoWait, R);
end;

/////////////// 卸载
// 按钮：看到的是上面那块圆角的颜色块，底下压着一个真按钮管键盘和读屏
function RoundRgn(A, B, C, D, E, F: Integer): LongWord; external 'CreateRoundRectRgn@gdi32.dll stdcall';
function SetRgn(H: HWND; R: LongWord; D: BOOL): Integer; external 'SetWindowRgn@user32.dll stdcall';
var Under: array [0..2] of TNewButton;
procedure Pick(S: TObject); begin PostMessage(Under[TPanel(S).Tag].Handle, $00F5, 0, 0); end;
function Btn(F: TForm; C: TPanel; Tx: String; X, W: Integer; Back, Fore: TColor; Res: Integer): TNewButton;
var P: TPanel;
begin
  Result := TNewButton.Create(F); Result.Parent := C; Result.Caption := Tx; Result.SetBounds(ScaleX(X + 8), ScaleY(108), ScaleX(W - 16), ScaleY(24)); Result.ModalResult := Res;
  P := TPanel.Create(F); P.Parent := C; P.BevelOuter := bvNone; P.ParentBackground := False; P.Color := Back; P.Caption := Tx; P.Font.Name := 'Microsoft YaHei UI'; P.Font.Size := 11; P.Font.Style := [fsBold]; P.Font.Color := Fore; P.Cursor := crHand; P.Tag := Res; Under[Res] := Result; P.OnClick := @Pick; P.SetBounds(ScaleX(X), ScaleY(100), ScaleX(W), ScaleY(40)); P.BringToFront;
  SetRgn(P.Handle, RoundRgn(0, 0, P.Width + 1, P.Height + 1, ScaleX(20), ScaleX(20)), True);
end;
// 一直在最前面：程序开着时再卸载，卡片会被它挡住，看起来像点了没反应（12/28 在 Windows Server 2022 上碰到）
function Card(T, M: String; Ask: Boolean): Boolean;
var F: TSetupForm; C: TPanel; L, D: TNewStaticText; B: TNewButton;
begin
  F := CreateCustomForm(380, 158, False, False);
  try
    F.ClientWidth := ScaleX(380); F.ClientHeight := ScaleY(158);
    F.Caption := '{#N}'; F.Position := poScreenCenter; F.Color := clWhite; F.FormStyle := fsStayOnTop; C := TPanel.Create(F); C.Parent := F; C.Align := alClient; C.BevelOuter := bvNone; C.ParentBackground := False; C.Color := clWhite;
    L := TNewStaticText.Create(F); L.Parent := C; L.Font.Name := 'Microsoft YaHei UI'; L.Font.Size := 13; L.Font.Style := [fsBold]; L.Font.Color := $1C1511; L.Caption := T; L.Left := ScaleX(26); L.Top := ScaleY(24);
    D := TNewStaticText.Create(F); D.Parent := C; D.Font.Name := 'Microsoft YaHei UI'; D.Font.Size := 10; D.Font.Color := $80726B; D.Caption := M; D.Left := ScaleX(26); D.Top := ScaleY(56);
    if Ask then begin B := Btn(F, C, '取消', 26, 159, $F4F2F0, $1C1511, mrCancel); B.Cancel := True; F.ActiveControl := B; Btn(F, C, '卸载', 195, 159, $1500D7, clWhite, mrOk); end
    else begin B := Btn(F, C, '确定', 195, 159, $1C1511, clWhite, mrOk); B.Default := True; B.Cancel := True; F.ActiveControl := B; end;
    Result := F.ShowModal = mrOk;
  finally F.Free; end;
end;
function InitializeUninstall: Boolean;
begin
  if ExpandConstant('{param:YES|0}') = '1' then Result := True else Result := Card('卸载 {#N}', '将清除此电脑上的路由器列表和登录状态', True);
end;
procedure CurUninstallStepChanged(S: TUninstallStep);
begin
  if S = usPostUninstall then begin
    RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', '{#N}'); RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run', '{#N}');
    DelTree(ExpandConstant('{localappdata}\{#N}'), True, True, True);
  end;
  if (S = usDone) and (ExpandConstant('{param:YES|0}') <> '1') then Card('已卸载', '', False);
end;
