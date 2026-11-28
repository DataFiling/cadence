!define CADENCE_AUDIO_PROGID "${APP_ID}.Audio"
!define CADENCE_CAPABILITIES_KEY "Software\CADENCE\Capabilities"
!define CADENCE_PLAY_VERB "com.datafiling.cadence.play"
!define CADENCE_QUEUE_VERB "com.datafiling.cadence.queue"

!macro cadenceAudioExtensions action
  !insertmacro ${action} "mp3"
  !insertmacro ${action} "wav"
  !insertmacro ${action} "ogg"
  !insertmacro ${action} "flac"
  !insertmacro ${action} "m4a"
  !insertmacro ${action} "aac"
  !insertmacro ${action} "webm"
  !insertmacro ${action} "opus"
!macroend

!macro registerCadenceVerb ext verb label selection flag
  WriteRegStr SHELL_CONTEXT "Software\Classes\SystemFileAssociations\.${ext}\shell\${verb}" "MUIVerb" "${label}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\SystemFileAssociations\.${ext}\shell\${verb}" "Icon" '"$appExe",0'
  WriteRegStr SHELL_CONTEXT "Software\Classes\SystemFileAssociations\.${ext}\shell\${verb}" "MultiSelectModel" "${selection}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\SystemFileAssociations\.${ext}\shell\${verb}\command" "" '"$appExe" ${flag} "%1"'
!macroend

!macro registerCadenceAudioExtension ext
  WriteRegNone SHELL_CONTEXT "Software\Classes\.${ext}\OpenWithProgids" "${CADENCE_AUDIO_PROGID}"
  WriteRegStr SHELL_CONTEXT "${CADENCE_CAPABILITIES_KEY}\FileAssociations" ".${ext}" "${CADENCE_AUDIO_PROGID}"
  !insertmacro registerCadenceVerb "${ext}" "${CADENCE_PLAY_VERB}" "Play with Cadence" "Single" "--cadence-play"
  !insertmacro registerCadenceVerb "${ext}" "${CADENCE_QUEUE_VERB}" "Add to Cadence playlist" "Player" "--cadence-queue"
!macroend

!macro unregisterCadenceAudioExtension ext
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.${ext}\OpenWithProgids" "${CADENCE_AUDIO_PROGID}"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\SystemFileAssociations\.${ext}\shell\${CADENCE_PLAY_VERB}"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\SystemFileAssociations\.${ext}\shell\${CADENCE_QUEUE_VERB}"
!macroend

!macro customInstall
  WriteRegStr SHELL_CONTEXT "Software\Classes\${CADENCE_AUDIO_PROGID}" "" "CADENCE audio file"
  WriteRegStr SHELL_CONTEXT "Software\Classes\${CADENCE_AUDIO_PROGID}\DefaultIcon" "" '"$appExe",0'
  WriteRegStr SHELL_CONTEXT "Software\Classes\${CADENCE_AUDIO_PROGID}\shell\open\command" "" '"$appExe" "%1"'
  WriteRegStr SHELL_CONTEXT "${CADENCE_CAPABILITIES_KEY}" "ApplicationName" "CADENCE"
  WriteRegStr SHELL_CONTEXT "${CADENCE_CAPABILITIES_KEY}" "ApplicationDescription" "Local music desk for audio files."
  WriteRegStr SHELL_CONTEXT "Software\RegisteredApplications" "CADENCE" "${CADENCE_CAPABILITIES_KEY}"
  !insertmacro cadenceAudioExtensions registerCadenceAudioExtension
  System::Call 'shell32::SHChangeNotify(i, i, i, i) v (0x08000000, 0, 0, 0)'
!macroend

!macro customUnInstall
  !insertmacro cadenceAudioExtensions unregisterCadenceAudioExtension
  DeleteRegValue SHELL_CONTEXT "Software\RegisteredApplications" "CADENCE"
  DeleteRegKey SHELL_CONTEXT "${CADENCE_CAPABILITIES_KEY}"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\${CADENCE_AUDIO_PROGID}"
  System::Call 'shell32::SHChangeNotify(i, i, i, i) v (0x08000000, 0, 0, 0)'
!macroend
