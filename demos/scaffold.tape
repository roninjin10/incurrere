Output demos/scaffold.gif
Set FontSize 15
Set Width 1100
Set Height 620
Set Theme "Catppuccin Mocha"
Set TypingSpeed 40ms

Type "# create an empty file — incurrere scaffolds the command"
Enter
Sleep 500ms
Type "touch commands/domains/verify.ts"
Enter
Sleep 2.5s
Type "cat commands/domains/verify.ts"
Enter
Sleep 3s
Type "# routes.gen.ts already knows about it"
Enter
Type "grep verify routes.gen.ts"
Enter
Sleep 3s
Type "bun cli.ts domains --help"
Enter
Sleep 4s
