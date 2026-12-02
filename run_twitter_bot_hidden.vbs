' run_twitter_bot_hidden.vbs - Runs Twitter Auto-Poster Bot completely hidden

On Error Resume Next

Dim objShell, objFSO
Set objShell = CreateObject("WScript.Shell")
Set objFSO = CreateObject("Scripting.FileSystemObject")

Dim baseDir, nodeExe, scriptPath
baseDir = "C:\Users\acer\Documents\GitHub\twitter-auto-poster-bot-ai"
nodeExe = "node.exe"
scriptPath = baseDir & "\daily_runner.js"

' Verify files exist
If Not objFSO.FileExists(scriptPath) Then
    WScript.Quit
End If

' Run completely hidden (with PATH setup)
Dim cmd
cmd = "cmd.exe /c set PATH=C:\Users\acer\.local\nodejs;C:\Users\acer\.local\bin;%PATH% && cd /d " & baseDir & " && " & nodeExe & " daily_runner.js"
objShell.Run cmd, 0, False

Set objShell = Nothing
Set objFSO = Nothing