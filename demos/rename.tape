Output demos/rename.gif
Set FontSize 15
Set Width 1100
Set Height 620
Set Theme "Catppuccin Mocha"
Set TypingSpeed 40ms

Hide
Type "cd example && (bunx vite dev >/dev/null 2>&1 &) && sleep 3 && clear"
Enter
Sleep 4s
Show

Type "# deploy.ts references /logs in a typed CTA"
Enter
Type "grep cta commands/deploy.ts"
Enter
Sleep 2.5s
Type "# rename the file — the registry regenerates instantly"
Enter
Type "mv commands/logs.ts commands/tail.ts"
Enter
Sleep 3s
Type "grep tail routes.gen.ts | head -2"
Enter
Sleep 2.5s
Type "# the stale CTA is now a compile error, not a runtime 404"
Enter
Type "bunx tsc --noEmit 2>&1 | head -4"
Enter
Sleep 4.5s

Hide
Type "pkill -f 'vite dev'; mv commands/tail.ts commands/logs.ts; bun ../src/bin.ts generate ./commands"
Enter
Sleep 2s
Show
