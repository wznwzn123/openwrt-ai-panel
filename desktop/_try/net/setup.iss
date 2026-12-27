[Setup]
AppId=TryNet
AppName=TryNet
AppVersion=0.0.1
DefaultDirName={localappdata}\Programs\TryNet
PrivilegesRequired=lowest
OutputBaseFilename=TryNet-Setup
OutputDir=out
Compression=lzma2/ultra64
SolidCompression=yes
[Files]
Source: "bin\Release\net472\*"; DestDir: "{app}"; Flags: recursesubdirs; Excludes: "*.xml,*.pdb,*Wpf*"
