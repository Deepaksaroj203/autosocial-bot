Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "C:\Users\acer\Documents\GitHub\twitter-auto-poster-bot-ai"
WshShell.Run """C:\Users\acer\.local\nodejs\node.exe"" omnichannel_engagement_helper.js --platform=all", 0, False
