//---------------------------------------------------------------------------
//                              AudioAnalyzer
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Real-time WASAPI-loopback audio capture and analysis: 6-band spectrum, beat/onset/section/drop detection, tempo,
 *  mood.
 *
 *  @author René Weller
 */

#pragma once

#include <QtCore/QThread>
#include <QtCore/QMutex>
#include <QtCore/QString>
#include <QtCore/QList>
#include <QtCore/QElapsedTimer>
#include <atomic>
#include <cstdio>
#include <vector>

#include "AudioFeatures.h"
#include "AudioFrame.h"
#include "BassLine.h"
#include "BandLevels.h"
#include "BeatDetector.h"
#include "BeatGrid.h"
#include "DropDetector.h"
#include "DrumHits.h"
#include "FeatureDelay.h"
#include "GrooveTracker.h"
#include "HarmonyTracker.h"
#include "MelodyTracker.h"
#include "MoodModel.h"
#include "PhraseFinder.h"
#include "SectionDetector.h"
#include "SongMemory.h"
#include "SoundLayers.h"
#include "SpectrumAnalysis.h"
#include "SpeechGate.h"
#include "StereoImage.h"
#include "Waveform.h"

struct IMMDeviceEnumerator; // fwd (WASAPI) — only a pointer is used in the header

/** One selectable audio source: an output endpoint (captured via loopback) or an input endpoint (mic / line-in).
 *
 * Populated by AudioAnalyzer::enumerateDevices() and exposed through
 * AudioAnalyzer::devices() for the device-selection UI; AudioAnalyzer::requestDevice()
 * takes the AudioDevice::id back to switch the active capture source at runtime.
 **/
struct AudioDevice
{
    QString id;                ///< WASAPI endpoint id.
    QString name;              ///< Friendly name shown in the overlay.
    bool    isCapture = false; ///< true = input device (mic/line-in), false = output (captured via loopback).
};

/** @class AudioAnalyzer
 *
 * Real-time audio capture + analysis engine: turns raw PCM into a rich AudioFeatures snapshot every ~10 ms.
 *
 * Runs as a QThread that captures system audio via WASAPI loopback (works with
 * Spotify, foobar2000, VLC – any Windows audio output), or optionally a
 * selected input device, and analyses it block-by-block in processBlock().
 * The producing thread only ever writes AudioFeatures under m_mutex; consumers
 * (the render thread) read a thread-safe snapshot via getFeatures(). It also
 * doubles as an offline analysis engine (analyzeWavOffline(), analyzeWavToTimeline())
 * so the exact same DSP pipeline can be driven deterministically from a WAV
 * file for testing, batch rendering, or preset tuning.
 *
 * The analysis itself is a row of stages, each a class of its own without Qt
 * and OpenGL (Source/AudioFrame.h says what a stage is): processBlock() takes
 * the block into an AudioFrame and hands that from stage to stage --
 *
 *   BandLevels        six bands, level, gain, descriptors of the sound's colour
 *   BeatDetector      kicks, onsets, the visual pulse, beat or drone, track change
 *   BeatGrid          tempo (TempoTracker), beat phase, the bar's "1", rhythm strength
 *   MoodModel         arousal, valence, the pace of the show
 *   SpectrumAnalysis  FFT, 32 bands, onset functions, rolloff, spread, roughness
 *   DrumHits          kick, snare, hat (band groups and DrumSeparator)
 *   SectionDetector   where a section begins, and whether it was heard before
 *   SongMemory        which piece this is, and what comes in it
 *   HarmonyTracker    chroma, key, mode, harmonic change, the harmony's hue
 *   SpeechGate        music, or somebody talking, or silence
 *   DropDetector      build-up, drop, the DJ's stop
 *
 * -- and at the end to the listeners (listen()), which only read what the
 * stages have found: MelodyTracker, StereoImage, Waveform.
 *
 * No external libraries required – only Windows SDK (mmdeviceapi, audioclient).
 *
 * Usage:
 *   AudioAnalyzer *az = new AudioAnalyzer(this);
 *   az->start();
 *   ...
 *   AudioFeatures f = az->getFeatures();  // call from render thread each frame
 *   az->stop();
 *   az->wait();
 **/
class AudioAnalyzer : public QThread
{
    Q_OBJECT

public:
    /**  Constructs the analyzer (does not start capture — call start()).
     *
     * @param parent  Optional Qt parent object. (in)
     **/
    explicit AudioAnalyzer( QObject *parent = nullptr );
    /** Stops capture (if running) and waits for the thread to finish. */
    ~AudioAnalyzer() override;

    /**  Thread-safe snapshot of the latest analysis result.
     *
     * @return
     *   A copy of the current AudioFeatures (safe to call from any thread).
     **/
    AudioFeatures getFeatures() const;

    /**  The newest snapshot, whatever delay is set (the web remote's tap-along reads the loopback's own beat grid).
     *
     * @return
     *   A copy of the latest published AudioFeatures.
     **/
    AudioFeatures liveFeatures() const;

    /**  Holds the analysis back: getFeatures() hands out the snapshot this much audio time behind the newest
     * (FeatureDelay.h; the latency setting below zero, docs/PLAN_2026-11-26.md Z1).
     *
     * @param secs  The delay in seconds, 0 = off; clamped to 0..FeatureDelay::MaxSecs. (in)
     *
     * Set before the first analysed block it holds from the start; later it slews there at FeatureDelay::Slew.  A
     * tap (tapTempo()) is taken as a beat this much earlier on the analysis' clock: the tapper hears the music late.
     * Any thread.
     **/
    void setFeatureDelay( float secs );
    /**  The delay asked for with setFeatureDelay().
     *
     * @return
     *   Seconds (0 = none).
     **/
    float featureDelay() const { return m_delaySecs.load(); }

    /**  Selectable audio sources (outputs + inputs), refreshed by the capture thread.
     *
     * @return
     *   The current device list (thread-safe copy).
     **/
    QList<AudioDevice> devices() const;

    /**  Friendly name of the source currently being captured.
     *
     * @return
     *   The device name, or the default-loopback label.
     **/
    QString currentDeviceName() const;

    /**  Switch the captured source at runtime.
     *
     * @param id         Endpoint id to capture; empty string reverts to the default loopback device. (in)
     * @param isCapture  true if `id` names an input (capture) endpoint, false for an output (loopback) endpoint.
     *                   (in)
     **/
    void requestDevice( const QString &id, bool isCapture );
    /** The default output device changed (endpoint watcher, any thread): a capture on the default follows it. */
    void defaultDeviceChanged();
    /**  A new song began (the media session's title changed): see beginSong(), applied at the next analysis block.
     *
     * Safe from any thread.
     **/
    void newSong() { m_newSongRequested.store( true ); }
    /** A device appeared, disappeared or changed state (endpoint watcher, any thread): a chosen device that was
     * missing is tried again.
     **/
    void deviceListChanged();
    /**  The endpoint id of the source the user chose, empty for the default output (for the settings file).
     *
     * @param isCapture  Receives whether it is an input. (out)
     *
     * @return
     *   The id, even while the device is missing and the default stands in.
     **/
    QString requestedDevice( bool &isCapture ) const;

    /**  Start recording the captured audio (the music) to a 16-bit stereo WAV file.
     *
     * @param wavPath  Destination path; the file is opened lazily by the capture thread. (in)
     **/
    void startRecording( const QString &wavPath );
    /** Stop recording and wait briefly for the capture thread to flush + close the file. */
    void stopRecording();

    /**  Instant replay: dump the last `seconds` of captured audio (kept in a rolling ring, always on) as a 16-bit
     * WAV.
     *
     * @param path     Destination WAV path. (in)
     * @param seconds  How many trailing seconds to dump (clamped to what has actually been captured). (in)
     *
     * @return
     *   false if nothing has been captured yet or the file could not be opened, true on success.
     **/
    bool dumpReplayWav( const QString &path, float seconds );

    /** Graceful shutdown flag – call before wait(). */
    void stop();

    /**  TAP TEMPO (key 't', GUI thread): register one tap.
     *
     * The median of the last taps overrides the estimated tempo + beat phase
     * for ~45 s after the last tap — for material where automatic detection
     * struggles. A pause > 2.5 s starts a fresh series.
     *
     * @return
     *   The tapped tempo in BPM, or 0 while the series is too short to tell.
     **/
    float tapTempo();

    /**  An external beat (GUI thread): a /phos/beat cue, a quarter note of MIDI clock.
     *
     * @param source  For the log: who keeps the time ("score cues", "MIDI clock"). (in)
     * @param refMs   When it arrived, as QElapsedTimer::msecsSinceReference() of a timer started then. (in)
     * @param bpm     The tempo if the source knows it (MIDI clock: from its ticks); 0 = from the beats' spacing. (in)
     * @param phase   Whether the beat is a beat-one boundary of the source (MIDI clock before Start or a song
     *                position: false -- the tempo is known, the phase is not). (in)
     *
     * Like a tap that keeps tapping: tempo and (with @p phase) the beat phase follow the source while its beats
     * keep coming, and the analysis takes over 2 s after the last one.  A manual tap still wins.  The beat is
     * placed #M_ClockDelay seconds after it arrived: a generator's cue and a DAW's clock come before the sound
     * that the loopback hears.  Off with #M_ExternalClock.
     **/
    void externalBeat( const char *source, qint64 refMs, float bpm, bool phase );
    /** ini externalClock (default on): external beats (score cues, MIDI clock) may set tempo and phase. */
    static bool M_ExternalClock;
    /** ini clockDelay, seconds (default 0.06): how much later a beat is heard than its cue or clock arrives. */
    static float M_ClockDelay;

    /**  Offline (Preset-Editor) analysis: run a 16-bit PCM WAV through the FULL analysis pipeline at full speed.
     *
     * @param path        Path to a 16-bit PCM WAV file. (in)
     * @param sampleRate  Receives the file's sample rate, if not null: a block is 480 samples, 10 ms only at 48 kHz.
     *                    (out)
     *
     * @return
     *   One AudioFeatures snapshot per 480-sample block of audio (empty if the file could not be read).
     *
     * No capture thread, no WASAPI — returns one AudioFeatures snapshot per
     * 10 ms block. The editor plays these back in sync with the sound so
     * presets can be tuned against real music with the real analyzer, not the
     * synthetic profile.
     **/
    static std::vector<AudioFeatures> analyzeWavToTimeline( const QString &path, unsigned int *sampleRate = nullptr );
    /** When set, every analysed block appends the tempo's inputs and outputs to this file (14 float32: time, the
     * block's onset-envelope samples, the kick and its interval, track change, the autocorrelation tempo and
     * confidence, the published tempo and beat phase, the kick tempo and its explained share) -- for replaying tempo
     * candidates offline (Tools/tempo_lab.py; PresetEditor --features ... --tempo-trace FILE).  Off (null) in the app.
     **/
    static FILE *M_TempoTrace;
    /** When set, every 0.1-s frame of the section detector appends its inputs and decision to this file (55 float32:
     * time, the 32 bands' log shape and the loudness, the 12 pitch classes, the three band groups' onset envelopes
     * averaged over the frame, music presence, the block's band sum, the drop count, the novelty, whether a section
     * started this frame, the novelty's median) -- for replaying section detectors offline (Tools/section_lab.py;
     * PresetEditor --features ... --section-trace FILE).  Off (null) in the app.
     **/
    static FILE *M_SectionTrace;
    /** When set, every analysed block appends the drum envelopes to this file (16 float32: time, the band groups'
     * envelopes kick/snare/hat (the old signal), the separator's envelopes, its ODFs, its activations, whether it hit
     * per drum) -- for checking Tools/drum_lab.py against the C++ (PresetEditor --features ... --drum-trace FILE).
     * Off (null) in the app.
     **/
    static FILE *M_DrumTrace;
    /** When set, every analysed block appends the build-up's inputs and outputs to this file (12 float32: time, music
     * presence, the fast bass and the groove level in dB, the centroid, the top's share, the gap, centroid and top
     * terms, the raw value, the new and the old build-up) -- for checking Tools/buildup_lab.py against the C++
     * (PresetEditor --features ... --buildup-trace FILE).  Off (null) in the app.
     **/
    static FILE *M_BuildUpTrace;
    /**  Offline analysis of samples in memory: the same pipeline as analyzeWavToTimeline(), for checks that build
     * their own signal (`Kaleidoscope.exe -q`).
     *
     * @param data        Interleaved float samples, -1..1. (in)
     * @param frames      Number of sample frames. (in)
     * @param channels    Channels per frame (1 or 2). (in)
     * @param sampleRate  Sample rate in Hz. (in)
     * @param counted     Sample frames the analyser has already counted when the sound begins: its clocks stand where
     *                    they are after hours of a show, everything else is fresh. (in)
     *
     * @return
     *   One AudioFeatures snapshot per 480-frame block (10 ms at 48 kHz).
     **/
    static std::vector<AudioFeatures> analyzeSamples( const float *data, int frames, int channels, int sampleRate,
                                                      long long counted = 0 );
    /**  Caller-driven analysis on a never-started analyzer (the video export): one block through processBlock(), on
     * the caller's thread; getFeatures() then reads the result.
     *
     * @param data        Interleaved float samples, -1..1. (in)
     * @param frames      Sample frames in the block (480 = 10 ms at 48 kHz, the live capture block). (in)
     * @param channels    Channels per frame (1 or 2). (in)
     * @param sampleRate  Sample rate in Hz. (in)
     *
     * The export feeds the track block by block up to each frame's time, so the analysis is exactly as far as the
     * picture -- the same pipeline as live capture, without a capture thread or a wall clock.
     **/
    void feedBlock( const float *data, int frames, int channels, int sampleRate );

    /** Offline analysis mode (CLI -w <file.wav>): path to a WAV to feed through processBlock() instead of capturing
     * WASAPI loopback.
     *
     * When non-empty, the analysis thread feeds this WAV through processBlock()
     * in capture-sized chunks and exits. Deterministic (independent of
     * whatever the system is playing) — used to test/calibrate the
     * classifiers.
     **/
    static QString M_OfflineWav;

    /**
     * @brief The active preset's choice of the build-up signal (root attribute buildUp="new" in the preset).
     *
     * The second build-up of 27.11.2026 is far better on EDM builds and worse on crescendos, so the EDM genre presets
     * ask for it and the others keep the old one.  Process-wide, set by the GLwidget when a preset becomes active;
     * only analysers that called followPresetBuildUp() read it (the live one and the export's), so the offline
     * analyses of the self test keep the default.  KALEIDO_OLD_BUILDUP overrides it.
     *
     * @param on True: publish the new build-up.
     **/
    static void setPresetBuildUpNew( bool on ) { M_PresetBuildUpNew.store( on ); }

    /**
     * @brief Let this analyser publish the build-up the active preset asks for (see setPresetBuildUpNew()).
     *
     * A change of the preset cross-fades the two signals over about a second, so that the feature never steps.
     **/
    void followPresetBuildUp() { m_followPresetBuildUp.store( true ); }

protected:
    /**  QThread entry point: runs the WASAPI loopback capture loop (or, if M_OfflineWav is set, the offline analysis
     * pass).
     **/
    void run() override;
    /**  Feeds a WAV file through processBlock() in capture-sized chunks, paced to real time.
     *
     * @param path  Path to a 16-bit PCM WAV file. (in)
     **/
    void analyzeWavOffline( const QString &path );

private:
    // ---- The analysis: the block and its stages, in the order of processBlock() ----
    AudioFrame       m_frame;    ///< The block being analysed and all that is known about it (analysis thread only).
    BandLevels       m_levels;   ///< Bands, level, gain.
    BeatDetector     m_beats;    ///< Kicks, onsets, pulse.
    BeatGrid         m_grid;     ///< Tempo, beat phase, bar.
    MoodModel        m_mood;     ///< Arousal, valence, timing scale.
    SpectrumAnalysis m_spectrum; ///< FFT, 32 bands, onset functions.
    DrumHits         m_hits;     ///< Kick, snare, hat.
    SectionDetector  m_sections; ///< Section changes and their memory.
    SongMemory       m_songs;    ///< The pieces heard before.
    HarmonyTracker   m_harmony;  ///< Chroma, key, harmonic change.
    SpeechGate       m_gate;     ///< Music or speech.
    DropDetector     m_drops;    ///< Build-up, drop, stop.

    // ---- The listeners (listen()) ----
    GrooveTracker m_groove; ///< The pattern of the bar and its next hits.
    PhraseFinder  m_phrase; ///< Which beat of its eight bars the music is at.
    SoundLayers   m_layers; ///< The layers the sound is made of.
    BassLine      m_bass;   ///< The bass's note.
    MelodyTracker m_melody; ///< Dominant pitch and melody.
    StereoImage   m_stereo; ///< Width, channel bands, balance.
    Waveform      m_wave;   ///< The oscilloscope's 64 points.

    /**  Core per-block DSP pipeline: hands the block from stage to stage and publishes AudioFeatures.
     *
     * @param data         Interleaved float PCM samples for this block. (in)
     * @param numFrames    Number of frames in `data`. (in)
     * @param numChannels  Number of interleaved channels in `data` (1 or 2). (in)
     * @param sampleRate   Sample rate of `data`, in Hz. (in)
     *
     * Called once per captured (or offline-simulated) audio block, roughly every 10 ms, always on the same thread.
     * The averages and thresholds of the stages are mostly tuned per block, not per second, so blocks must stay at
     * that length: analyzeWavOffline() and analyzeWavToTimeline() feed 480 samples at a time.
     **/
    void processBlock( const float *data, int numFrames, int numChannels,
                       int sampleRate );
    /**  The listeners' turn: what the shaders get beyond the analysis' own needs.
     *
     * @param frame  The finished block. (in,out)
     *
     * THE PLACE FOR A NEW LISTENER.  It gets the whole frame -- samples, spectrum, bands, onsets and hits, tempo and
     * beat phase (a tapped tempo or an external clock already applied), chroma, form, the block's length -- and
     * writes its own fields of AudioFrame::out.  Nothing in the analysis reads what a listener writes, and no
     * listener what another one does, so a new one cannot change anything that was there before.  (The groove is the
     * exception.  The phrase is found from its bars and tells it where a bar begins, and SpeechGate asks it, a block
     * later, whether the strokes it hears make a pattern.)  It takes: a
     * class with process( AudioFrame & ) and, if it forgets at the start of a song, newSong(); a member above; a line
     * in listen() and in beginSong(); its fields in AudioFeatures.
     **/
    void listen( AudioFrame &frame );
    /**  The analysis side of a new song: the kick intervals start afresh, the gain adapts quickly for 5 s, and the
     * section memory recognises only this song's sections.  Runs on the analysis thread.
     **/
    void              beginSong();
    std::atomic<bool> m_newSongRequested{ false }; ///< newSong() was called; beginSong() runs at the next block.

    // ---- Which build-up is published (docs/engine-internals.md (71)) ----
    /**  The environment's choice, else the active preset's for an analyser that follows it (the EDM presets ask for the
     * new one), else the old one.
     *
     * @return
     *   True for the build-up of 27.11.2026.
     **/
    bool wantsNewBuildUp() const;
    bool m_oldBuildUp = true;  ///< Publish the build-up of before 27.11.2026 (the default for now).
    bool m_buildUpEnv = false; ///< KALEIDO_OLD_BUILDUP is set: #m_oldBuildUp stands, whatever the preset
                               ///< asks for.
    std::atomic<bool> m_followPresetBuildUp{ false }; ///< Read #M_PresetBuildUpNew (followPresetBuildUp()).
    static inline std::atomic<bool> M_PresetBuildUpNew{ false };    ///< The active preset asks for the new build-up.

    // ---- Instant replay ----
    /**  Takes a block into the replay ring.
     *
     * @param frame  The block. (in)
     **/
    void keepReplay( const AudioFrame &frame );
    /** The last ~32 s of captured PCM (stereo s16).
     *
     * Fed in keepReplay() (capture thread), dumped by dumpReplayWav() (main
     * thread) — guarded by #m_replayMx.
     **/
    static const int   ReplaySeconds = 32;
    std::vector<short> m_replayRing; ///< Ring buffer of captured PCM (stereo, interleaved s16); sized lazily as rate *
                                     ///< 2ch * seconds.
    size_t m_replayPos = 0;          ///< Next write index (frames * 2).
    size_t m_replayCount = 0;        ///< Frames written so far (saturates at the ring capacity).
    int    m_replayRate = 48000;     ///< Sample rate of the audio currently feeding #m_replayRing.
    QMutex m_replayMx;               ///< Guards #m_replayRing / #m_replayPos / #m_replayCount / #m_replayRate.

    // ---- Audio source selection (runtime device switching) ----
    /**  (Re)populates #m_devices with the current output (loopback) and input endpoints.
     *
     * @param pEnum  WASAPI device enumerator to query. (in)
     **/
    void               enumerateDevices( IMMDeviceEnumerator *pEnum );
    QList<AudioDevice> m_devices;                 ///< Available audio sources (mutex-protected; see devices()).
    QString            m_curDeviceName;           ///< Name of the source currently being captured (mutex-protected; see
                                                  ///< currentDeviceName()).
    QString           m_reqDeviceId;              ///< Requested endpoint id ("" = default loopback).
    bool              m_reqIsCapture = false;     ///< Whether the requested device (#m_reqDeviceId) is an input.
    bool              m_useReqDevice = false;     ///< Whether to use #m_reqDeviceId instead of the default device.
    std::atomic<bool> m_deviceChangeReq{ false }; ///< Set by requestDevice() to make the capture loop re-initialise.
    std::atomic<bool> m_reqUnavailable{ false }; ///< The chosen device could not be opened: the default stands in until
                                                 ///< the device list changes (deviceListChanged()).
    std::atomic<bool> m_onDefault{ true };        ///< The capture runs on the default output right now.

    // ---- Input stage (ingest()) ----
    /** A 2:1 decimating half-band FIR for one interleaved stream of 1 or 2 channels, keeping its history across
     * blocks (88.2..192 kHz devices are brought down to the rate the analysis was tuned for).
     **/
    struct HalfbandDecimator
    {
        std::vector<float> hist;      ///< The last taps.size() input frames, interleaved, oldest first.
        int                phase = 0; ///< 0 = the next input frame produces an output frame.
    };
    HalfbandDecimator  m_decim[3];                    ///< One stage per halving (192 kHz -> 96 -> 48).
    std::vector<float> m_decOut[3];                   ///< Output of each stage.
    std::vector<float> m_mixBuf;                      ///< Stereo downmix of a multichannel block.
    std::vector<float> m_fixBuf;   ///< Sanitised copy of a block that held NaN, infinity or wild values.
    std::vector<float> m_mixGains; ///< Per input channel: gain into left, gain into right (2 floats each).
    int                m_mixChannels = 0;             ///< Channel count #m_mixGains was made for.
    unsigned           m_mixMask = 0;                 ///< Speaker mask #m_mixGains was made for (0 = the usual order).
    long long          m_badSamples = 0;              ///< Samples sanitised since the last report.
    int                m_blocksSinceBadLog = 1 << 30; ///< Blocks since the last report (one line a minute at most).
    /**  Everything the device or a file hands over goes through here before the analysis: non-finite or wild samples
     * are made safe, more than two channels mixed down to stereo, 88.2 kHz and up decimated.
     *
     * @param data         Interleaved float samples. (in)
     * @param numFrames    Frames in @p data. (in)
     * @param numChannels  Channels per frame (any count). (in)
     * @param sampleRate   Sample rate of @p data in Hz. (in)
     * @param record       Also append to the recording WAV if one is requested (the live and -w/-x paths). (in)
     * @param speakerMask  WAVEFORMATEXTENSIBLE channel mask, or 0 for the usual order of that channel count. (in)
     *
     * Stereo at 44.1 or 48 kHz passes through untouched, so the offline analysis stays bit-identical.
     **/
    void ingest( const float *data, int numFrames, int numChannels, int sampleRate, bool record,
                 unsigned speakerMask = 0 );

    // ---- Audio recording (loopback -> 16-bit stereo WAV), written in run() ----
    std::atomic<bool> m_recReq{ false };   ///< Recording requested (set from the GUI thread).
    std::atomic<bool> m_wavOpen{ false };  ///< Whether the recording file is currently open (run thread only).
    QString           m_recWavPath;        ///< Requested recording path (set under #m_mutex).
    void             *m_wavFile = nullptr; ///< Recording file handle (FILE*, run thread only).

    unsigned long long m_wavDataBytes = 0; ///< Bytes written to the WAV data chunk so far (4 GB after 6.2 h).
    /**  Opens #m_wavFile at #m_recWavPath and writes a placeholder 44-byte WAV header.
     *
     * @param sampleRate  Sample rate to record at (written into the header, fixed up on close). (in)
     **/
    void recOpen( int sampleRate );
    /**  Appends captured samples to the open recording, converting to 16-bit stereo.
     *
     * @param src          Interleaved float samples, range roughly [-1, 1] (clipped to 16-bit on conversion). (in)
     * @param numFrames    Number of frames in `src`. (in)
     * @param numChannels  Number of interleaved channels in `src` (channel 2+ is ignored; mono is duplicated to
     *                     stereo). (in)
     **/
    void recWrite( const float *src, int numFrames, int numChannels );
    /** Finalises the WAV header (chunk sizes) and closes #m_wavFile. */
    void recClose();

    // ---- Tap tempo (manual override; see tapTempo()) ----
    QElapsedTimer       m_tapClock;           ///< Started in the constructor (thread-safe reads from both threads).
    qint64              m_tapTimes[8] = {};   ///< GUI-thread-only ring of tap timestamps (ms).
    int                 m_tapN = 0;           ///< Total taps registered in the current series.
    std::atomic<int>    m_tapIntervalMs{ 0 }; ///< Manually tapped interval in ms; 0 = no manual tempo override active.
    std::atomic<qint64> m_tapAnchorMs{ 0 };   ///< Phase anchor timestamp (the last tap), for beat-phase reconstruction.
    std::atomic<qint64> m_tapUntilMs{ 0 };    ///< Timestamp at which the manual tap-tempo override expires.
    // ---- External clock (externalBeat()): GUI thread writes, the analysis reads the atomics ----
    qint64              m_extTimes[8] = {};    ///< GUI-thread-only ring of external beat times (m_tapClock ms).
    int                 m_extN = 0;            ///< External beats in the current series.
    std::atomic<int>    m_extIntervalMs{ 0 };  ///< The external beat interval in ms; 0 = none.
    std::atomic<qint64> m_extAnchorMs{ 0 };    ///< The last external beat as heard (m_tapClock ms, delay added).
    std::atomic<qint64> m_extUntilMs{ 0 };     ///< When the external clock stops counting (2 s after its last beat).
    std::atomic<bool>   m_extPhase{ false };   ///< The external beats carry the phase too.
    const char         *m_extSource = nullptr; ///< Who keeps the time (GUI thread, for the log).
    bool                m_extWasOn = false;    ///< The analysis thread's view: the clock was in charge last block.
    /**  Lays a tapped tempo, or an external clock, over the analysis' own: tempo, beat phase, and a floor under the
     * rhythm strength.
     *
     * @param out  What is about to be published. (in,out)
     **/
    void followClock( AudioFeatures &out );

    // ---- Shared output ----
    mutable QMutex m_mutex;    ///< Guards #m_features (and the device-selection / recording-path fields above).
    AudioFeatures  m_features; ///< Latest published analysis result; see getFeatures().

    FeatureDelay       m_delay;            ///< The last second's published results, for setFeatureDelay() (#m_mutex).
    std::atomic<float> m_delaySecs{ 0.f }; ///< setFeatureDelay()'s value, for tapTempo() on the GUI thread.

    // ---- Lifecycle ----
    std::atomic<bool> m_running{ false }; ///< Set true at the start of run(); cleared by stop() to end the
                                          ///< capture/analysis loop.
private:
    /** Not copyable (CGVR template: copy constructor and assignment are always declared). */
    AudioAnalyzer( const AudioAnalyzer & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    AudioAnalyzer &operator=( const AudioAnalyzer & ) = delete;
};
