Output demos/rename.gif
Set FontSize 15
Set Width 1100
Set Height 620
Set Theme "Catppuccin Mocha"
Set TypingSpeed 40ms

Type "# deploy.ts references /logs in a typed CTA"
Enter
Type "grep cta commands/deploy.ts"
Enter
Sleep 2.5s
Type "# rename the file — the registry regenerates instantly"
Enter
Type "mv commands/logs.ts commands/tail.ts"
Enter
Sleep 2.5s
Type "grep -A1 tail routes.gen.ts | head -3"
Enter
Sleep 2.5s
Type "# the stale CTA is now a compile error, not a runtime 404"
Enter
Type "bunx tsc --noEmit 2>&1 | head -4"
Enter
Sleep 4s
Type "mv commands/tail.ts commands/logs.ts"
Enter
Sleep 2s
