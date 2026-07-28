Output demos/cli.gif
Set FontSize 15
Set Width 1100
Set Height 650
Set Theme "Catppuccin Mocha"
Set TypingSpeed 40ms

Hide
Type "cd example && clear"
Enter
Show

Type "bun cli.ts --help"
Enter
Sleep 3.5s
Type "DEPLOY_TOKEN=demo bun cli.ts domains list"
Enter
Sleep 3s
Type "# same command, agent-ready manifest"
Enter
Type "bun cli.ts deploy --llms"
Enter
Sleep 4s
Type "DEPLOY_TOKEN=demo bun cli.ts deploy staging"
Enter
Sleep 4s
