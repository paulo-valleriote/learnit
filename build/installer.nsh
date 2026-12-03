; Aviso ao desinstalar (spec, seção 13): Notas e modelo de Ditado ficam no PC.
; O electron-builder só apaga a pasta do app; esta mensagem não aparece em desinstalação silenciosa.
!macro customUnInstall
  IfSilent +2 0
    MessageBox MB_OK|MB_ICONINFORMATION "Your notes and the dictation model were not removed. Notes stay in the notes folder you chose; the model and settings stay in %APPDATA%\learn it. Delete them by hand if you want them gone."
!macroend
