' run_x_mention_daemon_hidden.vbs - Runs X Mention & Tag Daemon completely hidden in background
On Error Resume Next

Dim objShell, objFSO
Set objShell = CreateObject("WScript.Shell")
Set objFSO = CreateObject("Scripting.FileSystemObject")

Dim baseDir, nodeExe, scriptPath
baseDir = "C:\Users\acer\Documents\GitHub\twitter-auto-poster-bot-ai"
nodeExe = "node.exe"
scriptPath = baseDir & "\x_mention_daemon.js"

' Verify file exists
If Not objFSO.FileExists(scriptPath) Then
    WScript.Quit
End If

' Run completely hidden with local Node in PATH
Dim cmd
cmd = "cmd.exe /c set PATH=C:\Users\acer\.local\nodejs;C:\Users\acer\.local\bin;%PATH% && cd /d " & baseDir & " && " & nodeExe & " x_mention_daemon.js"
objShell.Run cmd, 0, False

Set objShell = Nothing
Set objFSO = Nothing
