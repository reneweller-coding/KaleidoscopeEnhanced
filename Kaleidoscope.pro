# ---------------------------------------------------------------------------
# Kaleidoscope Enhanced — qmake project (Qt 6, Windows / MSVC).
#
# NOTE: the Visual Studio project (Kaleidoscope.vcxproj) is the PRIMARY build;
# this .pro mirrors it so the code can also be browsed and built from
# Qt Creator.  Runtime assets (Scene2D\ / FX\ / Engine\ shaders,
# Presets\ presets, standard.vert) are loaded from "..\" relative to
# the working directory — run the exe from a subdirectory of the repo root
# (e.g. Release\), exactly like the VS build does.
# ---------------------------------------------------------------------------

TEMPLATE = app
TARGET   = Kaleidoscope

QT      += core gui widgets opengl openglwidgets xml network multimedia
CONFIG  += c++17

DEFINES += _CRT_SECURE_NO_WARNINGS
msvc: QMAKE_CXXFLAGS += /Zc:__cplusplus /Zc:strictStrings-

INCLUDEPATH += . Source

# Windows system libraries: WASAPI/COM (ole32/oleaut32), MIDI + WAV preview
# (winmm), "now playing" via WinRT media session (WindowsApp), OpenGL.
LIBS += -lopengl32 -lglu32 -lole32 -loleaut32 -lwinmm -lWindowsApp

SOURCES += \
    Source/AudioAnalyzer.cpp \
    Source/AudioConditioner.cpp \
    Source/ComputeFX.cpp \
    Source/Configuration.cpp \
    Source/CueReceiver.cpp \
    Source/CueSelfTest.cpp \
    Source/BassLine.cpp \
    Source/SoundLayers.cpp \
    Source/PhraseFinder.cpp \
    Source/GrooveTracker.cpp \
    Source/AnalysisSelfTest.cpp \
    Source/EffectShader.cpp \
    Source/ExprEval.cpp \
    Source/glcore.cpp \
    Source/glwidget.cpp \
    Source/GpuSims.cpp \
    Source/main.cpp \
    Source/mesh.cpp \
    Source/MeshImport.cpp \
    Source/MidiInput.cpp \
    Source/NowPlaying.cpp \
    Source/OscSender.cpp \
    Source/QrCode.cpp \
    Source/ScheduleSim.cpp \
    Source/OsdMenu.cpp \
    Source/Audition.cpp \
    Source/PlaceProbe.cpp \
    Source/EndlessPhotos.cpp \
    Source/LiveChamber.cpp \
    Source/FrameParts.cpp \
    Source/OutOfSight.cpp \
    Source/ChainMemory.cpp \
    Source/ChainVariants.cpp \
    Source/ChainActs.cpp \
    Source/ActLab.cpp \
    Source/ChainLab.cpp \
    Source/ChainTrial.cpp \
    Source/ChainPasses.cpp \
    Source/ChainSource.cpp \
    Source/PresentPass.cpp \
    Source/QMyWindow.cpp \
    Source/Recorder.cpp \
    Source/RenderPipeline.cpp \
    Source/Scene3DShader.cpp \
    Source/SceneScheduler.cpp \
    Source/ScoreCues.cpp \
    Source/shader_setup.cpp \
    Source/ShaderForge.cpp \
    Source/ShaderForgeMain.cpp \
    Source/ShaderWorker.cpp \
    Source/SpoutIn.cpp \
    Source/SpoutOut.cpp \
    Source/Strings.cpp \
    Source/ContentPacks.cpp \
    Source/textfile.cpp \
    Source/TextureEffectKaleidoscopeBase.cpp \
    Source/TrackMedia.cpp \
    Source/TempoTracker.cpp \
    Source/DrumSeparator.cpp \
    Source/AudioDsp.cpp \
    Source/BandLevels.cpp \
    Source/BeatDetector.cpp \
    Source/BeatGrid.cpp \
    Source/DropDetector.cpp \
    Source/DrumHits.cpp \
    Source/HarmonyTracker.cpp \
    Source/MelodyTracker.cpp \
    Source/MoodModel.cpp \
    Source/SectionDetector.cpp \
    Source/SongMemory.cpp \
    Source/SpectrumAnalysis.cpp \
    Source/SpeechGate.cpp \
    Source/StereoImage.cpp \
    Source/Waveform.cpp \
    Source/Uniform.cpp \
    Source/UpdateCheck.cpp \
    Source/Utils.cpp \
    Source/Vector3D.cpp \
    Source/VideoExport.cpp \
    Source/VideoIn.cpp \
    Source/VideoPiP.cpp \
    Source/WebRemote.cpp \
    ThirdParty/SpoutGL/Spout.cpp \
    ThirdParty/SpoutGL/SpoutCopy.cpp \
    ThirdParty/SpoutGL/SpoutDirectX.cpp \
    ThirdParty/SpoutGL/SpoutFrameCount.cpp \
    ThirdParty/SpoutGL/SpoutGL.cpp \
    ThirdParty/SpoutGL/SpoutGLextensions.cpp \
    ThirdParty/SpoutGL/SpoutSenderNames.cpp \
    ThirdParty/SpoutGL/SpoutSharedMemory.cpp \
    ThirdParty/SpoutGL/SpoutUtils.cpp

HEADERS += \
    Source/AudioAnalyzer.h \
    Source/AudioConditioner.h \
    Source/AudioFeatures.h \
    Source/AudioInputs.h \
    Source/CfxTypes.h \
    Source/ComputeFX.h \
    Source/Configuration.h \
    Source/coreclock.h \
    Source/CueReceiver.h \
    Source/LoopClock.h \
    Source/BassLine.h \
    Source/SoundLayers.h \
    Source/PhraseFinder.h \
    Source/GrooveTracker.h \
    Source/AnalysisSelfTest.h \
    Source/EffectShader.h \
    Source/ExprEval.h \
    Source/FeatureDelay.h \
    Source/glcore.h \
    Source/glwidget.h \
    Source/GpuSims.h \
    Source/LongRunVariety.h \
    Source/LabJourney.h \
    Source/VoyagePlanner.h \
    Source/TempoTracker.h \
    Source/DrumSeparator.h \
    Source/AudioDsp.h \
    Source/AudioFrame.h \
    Source/BandLevels.h \
    Source/BeatDetector.h \
    Source/BeatGrid.h \
    Source/DropDetector.h \
    Source/DrumHits.h \
    Source/HarmonyTracker.h \
    Source/MelodyTracker.h \
    Source/MoodModel.h \
    Source/SectionDetector.h \
    Source/SongMemory.h \
    Source/SpectrumAnalysis.h \
    Source/SpeechGate.h \
    Source/StereoImage.h \
    Source/Waveform.h \
    Source/mainwindow.h \
    Source/mesh.h \
    Source/MeshImport.h \
    Source/MidiInput.h \
    Source/NowPlaying.h \
    Source/OscSender.h \
    Source/QrCode.h \
    Source/ScheduleSim.h \
    Source/OsdMenu.h \
    Source/PhotoDepth.h \
    Source/PhotoParts.h \
    Source/EndlessPhotos.h \
    Source/LiveChamber.h \
    Source/PhotoQuilt.h \
    Source/FrameParts.h \
    Source/OutOfSight.h \
    Source/LabScene.h \
    Source/IdleTextures.h \
    Source/ChainSource.h \
    Source/ChainMemory.h \
    Source/ChainVariants.h \
    Source/ChainPasses.h \
    Source/ChainLab.h \
    Source/ActLab.h \
    Source/ChainWalk.h \
    Source/Platform.h \
    Source/Audition.h \
    Source/PlaceProbe.h \
    Source/MusicPatch.h \
    Source/MusicLight.h \
    Source/PictureGuard.h \
    Source/LabActs.h \
    Source/ContinuityWatch.h \
    Source/Modulation.h \
    Source/ShaderModScan.h \
    Source/PlatformQt.h \
    Source/PresentPass.h \
    Source/QMyWindow.h \
    Source/qt6compat.h \
    Source/Recorder.h \
    Source/RenderPipeline.h \
    Source/Scene3DShader.h \
    Source/SceneScheduler.h \
    Source/ScoreCues.h \
    Source/ScoreNotes.h \
    Source/NoteGuess.h \
    Source/ScoreHarmony.h \
    Source/ToneSpace.h \
    Source/SettingsFile.h \
    Source/shader_setup.h \
    Source/ShaderForge.h \
    Source/ShaderForgeMain.h \
    Source/ShaderWorker.h \
    Source/SpoutIn.h \
    Source/SpoutOut.h \
    Source/stdinc.h \
    Source/Strings.h \
    Source/ContentPacks.h \
    Source/textfile.h \
    Source/TextureEffectKaleidoscopeBase.h \
    Source/TrackMedia.h \
    Source/Uniform.h \
    Source/UpdateCheck.h \
    Source/Utils.h \
    Source/Vector3D.h \
    Source/Vector4D.h \
    Source/Version.h \
    Source/VideoExport.h \
    Source/VideoIn.h \
    Source/VideoPiP.h \
    Source/WebRemote.h

# Source/mainwindow.h is the COMMITTED uic output of this form (QMyWindow
# includes it directly); regenerate with:  uic Source/mainwindow.ui -o
# Source/mainwindow.h  (the VS build does this automatically).
DISTFILES += Source/mainwindow.ui

# Runtime-loaded assets — listed so they appear in the Qt Creator tree.
DISTFILES += \
    standard.vert \
    $$files(Scene2D/*.frag) \
    $$files(Scene3D/*.vert) \
    $$files(Scene3D/*.frag) \
    $$files(FX/*.frag) \
    $$files(Engine/*.frag) \
    $$files(Engine/*.vert) \
    $$files(Engine/*.comp) \
    $$files(Presets/*.xml)
