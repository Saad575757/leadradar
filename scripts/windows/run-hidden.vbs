' Runs a .cmd without a console window:  wscript run-hidden.vbs <file.cmd>
Set sh = CreateObject("WScript.Shell")
sh.Run "cmd /c """ & WScript.Arguments(0) & """", 0, False
