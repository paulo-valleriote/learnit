# learn it

<img src="build/icon-256.png" width="128" height="128" alt="">

## Development

Code lives in WSL; the app is built and run from the Windows disk (Node 24 on both sides).

```sh
npm test          # unit and integration tests, in WSL
npm run typecheck
npm run win       # copy to Windows, build and open (LEARNIT_WIN_DIR sets the destination)
npm run win -- e2e      # Playwright against the app, on Windows
npm run win -- package  # NSIS installer in release/, on Windows
```
