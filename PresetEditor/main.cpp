/*****************************************************************************\
 *                              main
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Entry point and CLI dispatch for the standalone Preset Editor.
 *
 *  PresetEditor — a standalone editor for the visualizer's preset XMLs, with a
 *  live preview of each texture/combine shader.  Independent of the main app.
 *
 *  main() first checks argv for one of several headless self-test/probe
 *  flags (each returns without ever opening the QMainWindow); if none match,
 *  it falls through to launching the normal windowed editor (EditorWindow).
 *
 *  Usage:
 *    PresetEditor.exe                         launch the editor GUI
 *    PresetEditor.exe --roundtrip in.xml out.xml   headless load+save (self-test)
 *    PresetEditor.exe --validate [preset.xml]      headless completeness check: every
 *                                             preset entry must carry every param its
 *                                             shader declares in Komplett.xml (checks
 *                                             all Presets/ *.xml if no file given)
 *    PresetEditor.exe --render tex.frag comb.frag out.png [W H]   grab one preview
 *                                             frame to a PNG (optional --geom/
 *                                             --stateBytes/--shadowExtent for scene3d,
 *                                             --param name=value, --expr name=formula,
 *                                             --time seconds, --images dir, "drone",
 *                                             --trans d to pin a transition's progress
 *                                             in [0,1] -- comb.frag should then be a
 *                                             folder-qualified "Transitions/X.frag")
 *    PresetEditor.exe --transcheck            verify every shader in Transitions/:
 *                                             exact A at d=0 / exact B at d=1 (and within
 *                                             1.5/255 of them at d=0.002 / 0.998) and
 *                                             no temporal jumps across the sweep
 *                                             (optional --only A,B)
 *    PresetEditor.exe --transprofile          measure how each registered transition
 *                                             distributes its change over the fade
 *                                             (core80, clock flicker, flash; optional
 *                                             --images dir, --photos A.jpg,B.jpg,
 *                                             --only A,B, --steps N, --out file.tsv,
 *                                             --scene Blit.frag for a still A, drone;
 *                                             Tools/transition_profile.py runs it)
 *    PresetEditor.exe --compile <files|\@list> compile every shader with the real driver
 *                                             (fullscreen fragments also linked against
 *                                             Engine/Fullscreen.vert); exit code = failures
 *    PresetEditor.exe --cfxcheck              verify the GL 4.3 compute-FX
 *                                             2D shaders don't render solid
 *                                             black (regression guard)
 *    PresetEditor.exe --features in.wav out.csv [--every N] [--tempo-trace FILE] [--section-trace FILE]
 *                                             [--drum-trace FILE] [--buildup-trace FILE]
 *                                             analyse a WAV at full speed and write what
 *                                             the shaders and the chain walk see, every
 *                                             N-th 10 ms block (default 5): the raw
 *                                             analyzer values and the app's conditioning
 *                                             (AudioConditioner: gate, slews, the
 *                                             integrated audioAdvance / audioPhase);
 *                                             --tempo-trace also writes the tempo's
 *                                             inputs per block (AudioAnalyzer::M_TempoTrace),
 *                                             --section-trace the section detector's per
 *                                             0.1-s frame (AudioAnalyzer::M_SectionTrace),
 *                                             --drum-trace the drum envelopes old and new
 *                                             per block (AudioAnalyzer::M_DrumTrace),
 *                                             --buildup-trace the build-up's inputs, old
 *                                             and new, per block (M_BuildUpTrace)
 *    PresetEditor.exe --features-raw in.wav out.bin [the trace options above]
 *                                             everything the analyser and the conditioner
 *                                             put out, every 10 ms block, as raw bytes, and
 *                                             the processor time they took: two builds
 *                                             compared bit for bit (Tools/analyzer_regress.py
 *                                             --against)
 *
 *  @author René Weller
 */

#include <QtWidgets/QApplication>
#include <QtGui/QSurfaceFormat>
#include <QtGui/QImage>
#include <QtGui/QColor>
#include <QtGui/QIcon>
#include <QtCore/QDir>
#include <QtCore/QFileInfo>
#include <QtCore/QTimer>
#include <QtCore/QElapsedTimer>
#include <QtCore/QFile>
#include <QtCore/QRegularExpression>
#include <QtGui/QOffscreenSurface>
#include <QtGui/QOpenGLContext>
#include <QtGui/QOpenGLExtraFunctions>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cmath>
#include <vector>
#include <algorithm>
#include <functional>
#include <memory>

#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN ///< windows.h without its rarely used parts (threadSeconds() needs only the basics).
#define NOMINMAX            ///< windows.h without its min/max macros, which would break std::min and std::max.
#include <windows.h>
#include <intrin.h>
#else
#include <time.h>
#endif

#include "EditorWindow.h"
#include "ShaderForgeMain.h"
#include "PreviewWidget.h"
#include "Preset.h"
#include "../Source/AudioAnalyzer.h"
#include "../Source/AudioConditioner.h"
#include "../Source/EffectShader.h"

/**  Shows the window of a command-line mode (render, checks, profiles) where nobody sees it.
 *
 * Such a run is a batch job on a machine someone is using: its window takes no focus, has no taskbar button and lies
 * off the screen -- the GL widget renders into its framebuffer and is grabbed all the same.  (Twenty probe renders in a
 * row kept popping up in front of the user, 17.10.2026; the checks still took the focus until 23.12.2026.)
 *
 * @param w  The widget, sized, not shown yet. (in,out)
 **/
static void showOffscreen( QWidget *w )
{
    w->setAttribute( Qt::WA_ShowWithoutActivating );
    w->setWindowFlags( Qt::Tool | Qt::FramelessWindowHint | Qt::WindowDoesNotAcceptFocus );
    w->move( -20000, -20000 );
    w->show();
}

/**  Locate the visualizer project root directory.
 *
 * @return
 *   Absolute path of the first ancestor of the exe dir or the current dir that contains both standard.vert and a
 *   presets folder; falls back to the current working directory if none is found.
 *
 * Find the project root (the folder holding standard.vert + Presets) by
 * searching up from the exe dir and the current dir.  Keeps the editor working
 * whether it's run from its own out-dir, the project root, or Release\.
 **/
static QString findRoot()
{
    QStringList cands;
    QDir        a( QCoreApplication::applicationDirPath() );
    for ( int i = 0; i < 6; ++i )
    {
        cands << a.absolutePath();
        if ( !a.cdUp() )
            break;
    }
    QDir c( QDir::currentPath() );
    for ( int i = 0; i < 6; ++i )
    {
        cands << c.absolutePath();
        if ( !c.cdUp() )
            break;
    }
    for ( const QString &p : cands )
        if ( QFileInfo::exists( p + "/standard.vert" )
             && ( QFileInfo::exists( p + "/Presets" ) || QFileInfo::exists( p + "/Configurations" ) ) )
            return p;
    return QDir::currentPath();
}

/**  Analyses a WAV file at full speed and writes, per row, what the shaders and the chain walk see.
 *
 * @param wav    16-bit PCM WAV file. (in)
 * @param csv    Output file (CSV with a header line). (in)
 * @param every  Write every N-th 10 ms analysis block (the conditioning runs on all of them). (in)
 *
 * @return
 *   0 on success, 1 if the WAV could not be read or the CSV not written.
 *
 * Each analysis block goes through the app's own AudioConditioner (calm motion, reactivity 1), so the columns are
 * the raw analyzer values and the conditioned ones a shader receives: the music gate, the slewed level, flux, kick
 * and key hue, and the integrated audioAdvance and audioPhase.  For judging how the music moves the picture --
 * a drone against a dance track -- without a window or a real-time run.
 **/
static int dumpFeatures( const QString &wav, const QString &csv, int every )
{
    // One analysis block is 480 samples (analyzeWavToTimeline): its length follows the file's sample rate.
    unsigned int                     rate = 48000;
    const std::vector<AudioFeatures> tl = AudioAnalyzer::analyzeWavToTimeline( wav, &rate );
    if ( tl.empty() )
        return 1;
    FILE *out = fopen( csv.toLocal8Bit().constData(), "w" );
    if ( !out )
    {
        fprintf( stderr, "features: cannot write %s\n", qPrintable( csv ) );
        return 1;
    }
    fputs(
        "t,presence,gate,level,level_c,arousal,arousal_c,valence,rhythm,bpm,flux,flux_c,spread,centroid,mode,"
        "chroma,chroma_c,hcdf,kick_c,onset_c,beat_c,buildup,swell_c,sections,section_id,known,drops,advance,"
        "rotphase,flip,ambient,phrase_pos,keyclarity,roughness,sharpness,novelty,valence_raw,sec_thr,spread_c,harm_c,harm_adv,"
        "pitch,melody,melody_conf,melody_note,tempo_ac,tempo_ac_conf,tempo_kick,tempo_kick_expl,"
        "beat_phase,beat_phase_c,beats,snare_c,hat_c,stereo_bal,bar_phase_c,drop_c,breath,"
        "calm,chord_p,strike_p,timbre_p,lean_c,centroid_c,rough_c,kick_v,snare_v,hat_v,tune_c,piece,turn_in,turn_rise,"
        "drop_in\n",
        out );
    AudioConditioner          cond;
    AudioConditioner::Context ctx;
    const float               dt = 480.f / static_cast<float>( rate > 0 ? rate : 48000 );
    for ( size_t i = 0; i < tl.size(); ++i )
    {
        const AudioFeatures &a = tl[i];
        ctx.globalTime = static_cast<float>( i ) * dt;
        const AudioFeatures c = cond.update( a, dt, ctx );
        if ( every > 1 && i % static_cast<size_t>( every ) != 0 )
            continue;
        fprintf(
            out,
            "%.2f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.1f,%.4f,%.4f,%.4f,%.4f,%.3f,%.4f,%.4f,%.3f,%.3f,%.3f,%.3f,"
            "%.3f,%.3f,%d,%d,%d,%d,%.4f,%.4f,%.0f,%.3f,%.3f,%.3f,%.3f,%.3f,%.4f,%.3f,%.3f,%.4f,%.3f,%.4f,"
            "%.4f,%.4f,%.3f,%.4f,%.1f,%.3f,%.1f,%.3f,%.4f,%.4f,%u,%.3f,%.3f,%.4f,%.4f,%.4f,%.4f,"
            "%.3f,%.4f,%.4f,%.4f,%.4f,%.4f,%.4f,%.4f,%.4f,%.4f,%.4f,%.1f,%.2f,%.1f,%.2f\n",
            ctx.globalTime, a.musicPresence, cond.gate(), a.overallLevel, c.overallLevel, a.arousal, c.arousal,
            c.valence, a.rhythmStrength, a.estimatedBPM > 0.004f ? 40.f + 160.f * a.estimatedBPM : 0.f, a.spectralFlux,
            c.spectralFlux, a.spectralSpread, a.spectralCentroid, a.musicalMode, a.chromaHue, c.chromaHue,
            a.harmonicChange, c.onsetKick, c.onsetStrength, c.beatDecay, c.buildUp, c.swell, a.sectionCount,
            a.sectionId, a.sectionKnown ? 1 : 0, a.dropCount, c.audioAdvance, c.audioRotPhase, a.audioFlip,
            a.ambientFactor, c.phrasePos, a.keyClarity, a.roughness, a.sharpness, a.sectionNovelty, a.valence,
            a.sectionThreshold, c.spectralSpread, c.harmonicChange, c.harmAdvance, a.dominantPitch, a.melodyPitch,
            a.melodyConf, a.melodyNote, a.tempoAc, a.tempoAcConf, a.tempoKick, a.tempoKickExplained, a.beatPhase,
            c.beatPhase, static_cast<unsigned>( a.beatCount ), c.onsetSnare, c.onsetHat, c.stereoBalance, c.barPhase,
            c.dropPulse, cond.breath(), c.calm, c.chordPulse, c.strikePulse, c.timbrePulse, c.centroidLean,
            c.spectralCentroid, c.roughness, c.kickVis, c.snareVis, c.hatVis, c.melodyLean, a.pieceKnown,
            a.turnIn, a.turnRise, a.dropIn );
    }
    fclose( out );
    fprintf( stderr, "features: %d rows -> %s\n", static_cast<int>( ( tl.size() + every - 1 ) / every ),
             qPrintable( csv ) );
    return 0;
}

/**  Reads a 16-bit PCM WAV file into memory.
 *
 * @param path      The file. (in)
 * @param pcm       Receives the interleaved samples, -1..1. (out)
 * @param channels  Receives the channels per frame. (out)
 * @param rate      Receives the sample rate in Hz. (out)
 *
 * @return
 *   False if the file cannot be read or is no 16-bit PCM.
 **/
static bool readWav( const QString &path, std::vector<float> &pcm, int &channels, int &rate )
{
    QFile f( path );
    if ( !f.open( QIODevice::ReadOnly ) )
        return false;
    const QByteArray b = f.readAll();
    const auto       u16 = [&b]( qsizetype at )
    { return static_cast<unsigned>( static_cast<unsigned char>( b[at] ) )
             | static_cast<unsigned>( static_cast<unsigned char>( b[at + 1] ) ) << 8; };
    const auto u32 = [&u16]( qsizetype at )
    { return u16( at ) | u16( at + 2 ) << 16; };
    unsigned format = 0, bits = 0;
    for ( qsizetype at = 12; at + 8 <= b.size(); )
    {
        const qsizetype len = u32( at + 4 ), body = at + 8;
        if ( b.mid( at, 4 ) == "fmt " && body + 16 <= b.size() )
        {
            format = u16( body );
            channels = static_cast<int>( u16( body + 2 ) );
            rate = static_cast<int>( u32( body + 4 ) );
            bits = u16( body + 14 );
        }
        else if ( b.mid( at, 4 ) == "data" )
        {
            if ( format != 1 || bits != 16 || channels < 1 || rate < 1 )
                return false;
            const qsizetype n = std::min( len, b.size() - body ) / 2;
            pcm.resize( static_cast<size_t>( n ) );
            for ( qsizetype i = 0; i < n; ++i )
                pcm[static_cast<size_t>( i )] = static_cast<short>( u16( body + 2 * i ) ) / 32768.f;
            return true;
        }
        at = body + len + ( len & 1 ); // chunks lie on even offsets
    }
    return false;
}

/**  Processor time this thread has used; what else runs on the machine does not count.
 *
 * @return
 *   Seconds.
 **/
static double threadSeconds()
{
#ifdef _WIN32
    // The thread's cycle counter: GetThreadTimes() moves in steps of a clock tick, 15.6 ms.  It counts in units of the
    // time stamp counter, whose rate is measured once against the performance counter.
    static const double Hz = []
    {
        LARGE_INTEGER f, a, b;
        QueryPerformanceFrequency( &f );
        QueryPerformanceCounter( &a );
        const unsigned long long c0 = __rdtsc();
        do
            QueryPerformanceCounter( &b );
        while ( b.QuadPart - a.QuadPart < f.QuadPart / 20 );
        return static_cast<double>( __rdtsc() - c0 ) * static_cast<double>( f.QuadPart )
               / static_cast<double>( b.QuadPart - a.QuadPart );
    }();
    ULONG64 cycles = 0;
    QueryThreadCycleTime( GetCurrentThread(), &cycles );
    return static_cast<double>( cycles ) / Hz;
#else
    struct timespec ts;
    clock_gettime( CLOCK_THREAD_CPUTIME_ID, &ts );
    return static_cast<double>( ts.tv_sec ) + 1e-9 * static_cast<double>( ts.tv_nsec );
#endif
}

/**  The signals of a conditioner that are not part of AudioFeatures, in the order of the raw dump's header.
 *
 * @param c    The conditioner, after an update(). (in)
 * @param out  Receives the values. (out)
 **/
static void directorSignals( const AudioConditioner &c, float ( &out )[17] )
{
    const float drops = static_cast<float>( c.fakeDropCount() );
    const float v[17] = { c.gate(), c.chasePhase(), c.downbeatTick() ? 1.f : 0.f, drops,
                          c.beatSmooth(), c.camZoom(), c.camRot(), c.camOffX(), c.camOffY(),
                          c.rewindBack(), c.rewindMix(), c.echoOverride(), c.breath(), c.letterbox(),
                          c.shockR(), c.shockAmp(), c.phraseSecsLeft() };
    std::copy( v, v + 17, out );
}

/**  Everything the analyser and the conditioner put out for a WAV, every 10 ms block, as raw bytes: two builds are
 * compared bit for bit with it (Tools/analyzer_regress.py --against), and it says what a block costs.
 *
 * @param wav   16-bit PCM WAV file. (in)
 * @param path  Output file. (in)
 *
 * @return
 *   0 on success, 1 if the WAV could not be read or the file not written.
 *
 * Two shows.  The first is the one --features prints: the analyser over the file, a conditioner in its default
 * context.  The second goes the way of the live show and the export and through the branches the first never enters:
 * the analyser fed block by block, following the preset's build-up, which changes; a new song; a feature delay switched
 * on and off; the event latch; and a conditioner whose frame time and context change all the time, half of it without
 * calm motion.
 *
 * The file: one line of text (sizeof( AudioFeatures ), the names of the director signals, blocks, rate), then per
 * block the structure as published and as conditioned with the director signals, for both shows.  The reader takes the
 * fields from AudioFeatures.h itself, so a new field is compared without being named anywhere.
 **/
static int dumpRaw( const QString &wav, const QString &path )
{
    std::vector<float> pcm;
    int                channels = 0, rate = 0;
    if ( !readWav( wav, pcm, channels, rate ) )
    {
        fprintf( stderr, "features: cannot read %s (16-bit PCM required)\n", qPrintable( wav ) );
        return 1;
    }
    constexpr int Block = 480;
    const int     frames = static_cast<int>( pcm.size() ) / channels;
    const int     blocks = ( frames + Block - 1 ) / Block;
    const float   dt = static_cast<float>( Block ) / static_cast<float>( rate );

    struct Shown
    {
        AudioFeatures raw, cond;
        float         director[17];
    };
    std::vector<Shown> plain( static_cast<size_t>( blocks ) ), eventful( static_cast<size_t>( blocks ) );

    // ---- the plain show, and what a block costs ----
    double                           t0 = threadSeconds();
    const std::vector<AudioFeatures> tl = AudioAnalyzer::analyzeSamples( pcm.data(), frames, channels, rate );
    const double                     analyser = threadSeconds() - t0;
    {
        AudioConditioner          cond;
        AudioConditioner::Context ctx;
        t0 = threadSeconds();
        for ( size_t i = 0; i < plain.size(); ++i )
        {
            ctx.globalTime = static_cast<float>( i ) * dt;
            plain[i].raw = tl[i];
            plain[i].cond = cond.update( tl[i], dt, ctx );
            directorSignals( cond, plain[i].director );
        }
    }
    const double conditioner = threadSeconds() - t0;

    // ---- the eventful show ----
    {
        AudioAnalyzer az;
        az.followPresetBuildUp();
        AudioConditioner cond;
        AudioEventLatch  latch;
        const auto       wave = []( int i, float period, float lo, float hi )
        { return lo + ( hi - lo ) * ( 0.5f + 0.5f * sinf( 6.2831853f * static_cast<float>( i ) / period ) ); };
        const auto second = [dt]( int i, float s )
        { return i == static_cast<int>( s / dt ); };
        for ( int i = 0; i < blocks; ++i )
        {
            for ( int round = 0; round < 4; ++round )
            {
                const float at = 60.f * static_cast<float>( round );
                if ( second( i, at + 12.f ) || second( i, at + 26.f ) )
                    AudioAnalyzer::setPresetBuildUpNew( second( i, at + 12.f ) );
                if ( second( i, at + 34.f ) )
                    az.newSong();
                if ( second( i, at + 41.f ) || second( i, at + 52.f ) )
                    az.setFeatureDelay( second( i, at + 41.f ) ? 0.2f : 0.f );
            }
            az.feedBlock( pcm.data() + static_cast<size_t>( i ) * Block * channels,
                          std::min( Block, frames - i * Block ), channels, rate );
            Shown &s = eventful[static_cast<size_t>( i )];
            s.raw = az.getFeatures();
            AudioFeatures f = s.raw;
            latch.apply( f );
            AudioConditioner::Context ctx;
            ctx.globalTime = static_cast<float>( i ) * dt;
            ctx.calm = ( i / 1500 ) % 2 != 0;
            ctx.calmPreset = ( i / 2100 ) % 2 != 0;
            ctx.meshUp = wave( i, 1900.f, 0.f, 1.f );
            ctx.trailDepth3D = wave( i, 1300.f, 0.f, 1.f );
            ctx.drumLight = wave( i, 2300.f, 0.f, 1.6f );
            ctx.dropFlash = wave( i, 1700.f, 0.f, 1.4f );
            ctx.reactivity = wave( i, 3100.f, 0.4f, 1.8f );
            ctx.latencyLead = wave( i, 4100.f, 0.f, 0.12f );
            ctx.ssmHead = wave( i, 777.f, 0.f, 1.f );
            ctx.ssmFill = wave( i, 5000.f, 0.f, 1.f );
            ctx.spectroHead = wave( i, 911.f, 0.f, 1.f );
            ctx.spectroFill = wave( i, 6000.f, 0.f, 1.f );
            ctx.cueBar = i % 187 == 186;
            static const float Pace[4] = { 1.f, 1.7f, 0.6f, 1.2f };
            float              step = dt * Pace[i % 4];
            if ( i % 997 == 996 ) // the picture frozen
                step = 0.f;
            else if ( i % 2003 == 2002 ) // a stall
                step = 0.25f;
            s.cond = cond.update( f, step, ctx );
            directorSignals( cond, s.director );
        }
        AudioAnalyzer::setPresetBuildUpNew( false );
    }

    FILE *out = fopen( path.toLocal8Bit().constData(), "wb" );
    if ( !out )
    {
        fprintf( stderr, "features: cannot write %s\n", qPrintable( path ) );
        return 1;
    }
    fprintf( out,
             "KAUDIO1 features=%d blocks=%d rate=%d shows=plain,eventful director=gate,chasePhase,downbeatTick,"
             "fakeDropCount,beatSmooth,camZoom,camRot,camOffX,camOffY,rewindBack,rewindMix,echoOverride,breath,"
             "letterbox,shockR,shockAmp,phraseSecsLeft\n",
             static_cast<int>( sizeof( AudioFeatures ) ), blocks, rate );
    for ( size_t i = 0; i < plain.size(); ++i )
        for ( const Shown *s : { &plain[i], &eventful[i] } )
        {
            fwrite( &s->raw, sizeof( AudioFeatures ), 1, out );
            fwrite( &s->cond, sizeof( AudioFeatures ), 1, out );
            fwrite( s->director, sizeof( float ), 17, out );
        }
    fclose( out );
    fprintf( stderr, "features: %d blocks, analyser %.2f us, conditioner %.2f us a block (processor time) -> %s\n",
             blocks, 1e6 * analyser / std::max( blocks, 1 ), 1e6 * conditioner / std::max( blocks, 1 ),
             qPrintable( path ) );
    return 0;
}

/**  Program entry point: dispatches to a headless CLI probe mode, or launches the windowed editor.
 *
 * @param argc  Argument count (as passed by the OS). (in)
 * @param argv  Argument values (as passed by the OS); argv[0] is the exe path. (in)
 *
 * @return
 *   Process exit code: 0 on success, non-zero (or a probe's own failure count) on failure; for the GUI/probe modes
 *   that run a Qt event loop this is QApplication::exec()'s return value.
 *
 * See the file-level comment above for the CLI contract. Every headless
 * branch below returns before a QApplication with a full GUI is ever shown
 * (the --render/--cfxcheck/--transcheck probes still run a QApplication
 * event loop to drive an offscreen-ish GL widget, but never construct the
 * EditorWindow).
 **/
int main( int argc, char *argv[] )
{
    // The editor's console is where a preset author reads every formula's compile ("Expr OK"); the main program
    // logs only a count per preset unless KALEIDO_EXPR_LOG is set.
    EffectShader::M_ExprLog = true;

    QStringList args;
    for ( int i = 1; i < argc; ++i )
        args << QString::fromLocal8Bit( argv[i] );

    // Headless feature dump: what the music hands the shaders (see dumpFeatures()).
    if ( ( args.value( 0 ) == "--features" || args.value( 0 ) == "--features-raw" ) && args.size() >= 3 )
    {
        QCoreApplication app( argc, argv );
        const int        at = static_cast<int>( args.indexOf( "--every" ) );
        const int        every = at > 0 && at + 1 < args.size() ? std::max( 1, args[at + 1].toInt() ) : 5;
        const struct
        {
            const char *option; // the option that names the file ...
            FILE      **file;   // ... and the analyser's hook it is for
        } traces[] = { { "--tempo-trace", &AudioAnalyzer::M_TempoTrace },
                       { "--section-trace", &AudioAnalyzer::M_SectionTrace },
                       { "--drum-trace", &AudioAnalyzer::M_DrumTrace },
                       { "--buildup-trace", &AudioAnalyzer::M_BuildUpTrace } };
        for ( const auto &t : traces )
        {
            const int k = static_cast<int>( args.indexOf( t.option ) );
            if ( k <= 0 || k + 1 >= args.size() )
                continue;
            *t.file = fopen( args[k + 1].toLocal8Bit().constData(), "wb" );
            if ( !*t.file )
            {
                fprintf( stderr, "features: cannot write %s\n", qPrintable( args[k + 1] ) );
                return 1;
            }
        }
        const int rc = args[0] == "--features" ? dumpFeatures( args[1], args[2], every ) : dumpRaw( args[1], args[2] );
        for ( const auto &t : traces )
            if ( *t.file )
                fclose( *t.file );
        return rc;
    }

    // Headless self-test: load a preset and write it back out (no GUI / GL).
    if ( args.value( 0 ) == "--roundtrip" && args.size() >= 3 )
    {
        QCoreApplication app( argc, argv );
        Preset           p;
        QString          err;
        if ( !Preset::load( args[1], p, &err ) )
        {
            fprintf( stderr, "load: %s\n", qPrintable( err ) );
            return 1;
        }
        if ( !p.save( args[2], &err ) )
        {
            fprintf( stderr, "save: %s\n", qPrintable( err ) );
            return 1;
        }
        fprintf( stderr, "roundtrip ok: %d entries\n", static_cast<int>( p.entries.size() ) );
        return 0;
    }

    // Headless completeness check: every preset entry should carry every
    // <bool>/<int>/<float>/<expr>/<interpolator> param its shader declares in
    // Komplett.xml (the exhaustive reference every shader is registered
    // against).  A param may legitimately carry a DIFFERENT value/range per
    // preset -- that is the point of per-preset tuning, not a bug -- but a
    // param that is entirely ABSENT silently rolls that uniform to GLSL's
    // zero default at runtime, which is a real bug (found this way once
    // already: TestShatter.xml's LavaLamp.frag entry was missing sizeP and
    // both <expr> lines every other preset has). This checks presence, never
    // equality, so deliberately different tuning across presets is not flagged.
    //   --validate                 checks every Presets/ *.xml (except
    //                               Komplett.xml itself)
    //   --validate <preset.xml>    checks just that one file
    if ( args.value( 0 ) == "--validate" )
    {
        QCoreApplication app( argc, argv );
        const QString    cfg_dir = presetsDir( findRoot() );
        Preset           komplett;
        QString          err;
        if ( !Preset::load( cfg_dir + "/Komplett.xml", komplett, &err ) )
        {
            fprintf( stderr, "validate: cannot load Komplett.xml: %s\n", qPrintable( err ) );
            return 1;
        }

        QStringList paths;
        if ( args.size() >= 2 )
            paths << args[1];
        else
            for ( const QString &f : QDir( cfg_dir ).entryList( { "*.xml" }, QDir::Files, QDir::Name ) )
                if ( f != "Komplett.xml" )
                    paths << ( cfg_dir + "/" + f );

        int gaps = 0, checked_files = 0;
        for ( const QString &path : paths )
        {
            Preset p;
            if ( !Preset::load( path, p, &err ) )
            {
                fprintf( stderr, "validate: %s: %s\n", qPrintable( path ), qPrintable( err ) );
                continue;
            }
            ++checked_files;
            for ( const PresetEntry &e : p.entries )
            {
                const PresetEntry *ref = nullptr;
                for ( const PresetEntry &k : komplett.entries )
                    if ( k.file == e.file && k.isCombine == e.isCombine
                         && k.isTransition == e.isTransition
                         // Folder-aware: Scene2D/X.frag and Scene3D/X.frag are
                         // DIFFERENT scenes sharing a bare name (CrystalGrowth)
                         // -- a bare-name match checked one against the other's
                         // params.  Empty folder (legacy) matches anything.
                         && ( k.folder.isEmpty() || e.folder.isEmpty()
                              || k.folder.compare( e.folder, Qt::CaseInsensitive ) == 0 ) )
                    {
                        ref = &k;
                        break;
                    }
                if ( !ref )
                    continue; // not (or no longer) in Komplett.xml -- nothing to compare against
                for ( const ShaderParam &kp : ref->params )
                {
                    // Audio-mapping overrides (<expr name="audioKick"> etc.)
                    // and camera-rig formulas (<expr name="rigRoll"> etc.)
                    // are deliberately PER-PRESET: absence means "raw engine
                    // value" / "rig off", the correct default -- not a
                    // completeness gap.  Requiring them everywhere would
                    // force every preset to copy Komplett's mapping.
                    if ( kp.kind == "expr" && ( kp.name.startsWith( "audio" ) || kp.name.startsWith( "rig" ) ) )
                        continue;
                    // Match on (name, kind): a shader can carry an <expr> AND
                    // a <float> of the same name (formula + declared clamp
                    // range) -- an entry that only has one of the two is
                    // still missing the other.
                    bool have = false;
                    for ( const ShaderParam &p2 : e.params )
                        if ( p2.name == kp.name && p2.kind == kp.kind )
                        {
                            have = true;
                            break;
                        }
                    if ( !have )
                    {
                        fprintf( stderr, "MISSING  %-20s %-28s '%s' (%s)\n",
                                 qPrintable( QFileInfo( path ).fileName() ), qPrintable( e.file ),
                                 qPrintable( kp.name ), qPrintable( kp.kind ) );
                        ++gaps;
                    }
                }
            }
        }
        if ( gaps )
            fprintf( stderr, "VALIDATE: %d missing param(s) across %d file(s)\n", gaps, checked_files );
        else
            fprintf( stderr, "VALIDATE: all %d file(s) complete vs. Komplett.xml\n", checked_files );
        return gaps ? 1 : 0;
    }

    // Shared GL/app setup for every remaining path below (--render,
    // --cfxcheck, --transcheck, and the normal windowed editor): the
    // --roundtrip and --validate modes above never reach this point since
    // they need no GL context at all.
    QSurfaceFormat fmt;
    // 4.3, matching the main app: several texture shaders (FractalFlame,
    // PixelSort/PixelMelt, SpectrumFilter, InkTank, ...) are
    // driven by a GL 4.3 compute pass (see ComputeFX). A 3.3 context made
    // ComputeFX::init() fail its capability check and step() return 0 -- so
    // those shaders rendered solid black here even with the dispatch below.
    fmt.setVersion( 4, 3 );
    fmt.setProfile( QSurfaceFormat::CoreProfile );
    fmt.setRenderableType( QSurfaceFormat::OpenGL );
    fmt.setSwapBehavior( QSurfaceFormat::DoubleBuffer );
    fmt.setDepthBufferSize( 24 );
    QSurfaceFormat::setDefaultFormat( fmt );

    QApplication  app( argc, argv );
    const QString root = findRoot();
    // Window/taskbar icon of the RUNNING app; the exe's own Explorer icon
    // comes from PresetEditor.rc (Qt doesn't read that resource itself).
    // Resolved against root, not the CWD: main() re-anchors the CWD below.
    app.setWindowIcon( QIcon( root + "/icon.ico" ) );

    // shader_setup.cpp / textfile.cpp resolve every path relative to the
    // process's CURRENT WORKING DIRECTORY, hard-coded in the "..\Engine\...",
    // "..\standard.vert", "..\Scene3D\..." style the whole engine's configs
    // already use.  The main app gets this for free because its exe lives one
    // level below root (Release\); PresetEditor.exe does not, and until a
    // scene3d shader was added, nothing in this app ever exercised a
    // CWD-relative path (PreviewWidget's own 2D loader resolves everything
    // against `root` explicitly).  Anchoring the CWD here, once, before any
    // shader ever loads, makes those same relative strings resolve correctly
    // regardless of where the exe was launched from.
    QDir::setCurrent( root + "/PresetEditor" );

    // Headless GLSL compile check (Tools/shadercheck.py runs it): every file
    // is compiled by the real driver, exactly as the app loads it (raw source,
    // no preprocessing), with its stage taken from the extension.  Fullscreen
    // fragment shaders (Scene2D, FX, Transitions, Engine) are also LINKED
    // against Engine/Fullscreen.vert like the app does -- that catches
    // in/out mismatches a lone compile does not.  Scene3D stages are compiled
    // only (their pipelines are assembled per preset entry).
    //   --compile <file> ...      files relative to the project root or absolute
    //   --compile @list.txt       one file per line (long lists)
    // Output: "COMPILE FAIL <file>" + the driver log per failure, then a
    // summary line; exit code = number of failed files (capped at 255).
    // Shader workshop (the app's ShaderForge, Source/ShaderForgeMain.h).  The app
    // forges with its own executable; this entry serves diagnosis runs.
    if ( shaderForgeIsCommand( argc, argv ) )
        return shaderForgeMain( argc, argv );

    if ( args.value( 0 ) == "--compile" )
    {
        QStringList files;
        for ( int i = 1; i < args.size(); ++i )
        {
            if ( args[i].startsWith( '@' ) )
            {
                QFile lf( args[i].mid( 1 ) );
                if ( lf.open( QIODevice::ReadOnly | QIODevice::Text ) )
                    for ( const QByteArray &l : lf.readAll().split( '\n' ) )
                        if ( !l.trimmed().isEmpty() )
                            files << QString::fromUtf8( l.trimmed() );
            }
            else
                files << args[i];
        }
        QOffscreenSurface surf;
        surf.setFormat( fmt );
        surf.create();
        QOpenGLContext ctx;
        ctx.setFormat( fmt );
        if ( !ctx.create() || !ctx.makeCurrent( &surf ) )
        {
            fprintf( stderr, "COMPILE: no GL %d.%d context\n", fmt.majorVersion(), fmt.minorVersion() );
            return 255;
        }
        QOpenGLExtraFunctions *gl = ctx.extraFunctions();
        auto                   read_all = []( const QString &path, QByteArray &out )
        {
            QFile f( path );
            if ( !f.open( QIODevice::ReadOnly ) )
                return false;
            out = f.readAll();
            return true;
        };
        auto shader_log = [gl]( GLuint s )
        {
            GLint n = 0;
            gl->glGetShaderiv( s, GL_INFO_LOG_LENGTH, &n );
            QByteArray b( n > 1 ? n : 1, '\0' );
            if ( n > 1 )
                gl->glGetShaderInfoLog( s, n, nullptr, b.data() );
            return QString::fromLocal8Bit( b.constData() ).trimmed();
        };
        auto compile = [&]( GLenum type, const QByteArray &src, QString *log ) -> GLuint
        {
            GLuint      s = gl->glCreateShader( type );
            const char *p = src.constData();
            const GLint len = static_cast<GLint>( src.size() );
            gl->glShaderSource( s, 1, &p, &len );
            gl->glCompileShader( s );
            GLint ok = 0;
            gl->glGetShaderiv( s, GL_COMPILE_STATUS, &ok );
            if ( !ok )
            {
                if ( log )
                    *log = shader_log( s );
                gl->glDeleteShader( s );
                return 0;
            }
            return s;
        };
        // The app's shared fullscreen vertex shader, for the link check.
        QByteArray vs_src;
        GLuint     fs_vert = 0;
        if ( read_all( root + "/Engine/Fullscreen.vert", vs_src ) )
            fs_vert = compile( GL_VERTEX_SHADER, vs_src, nullptr );

        int failed = 0, done = 0;
        for ( const QString &f : files )
        {
            const QString path = QFileInfo( f ).isAbsolute() ? f : root + "/" + f;
            const QString ext = QFileInfo( path ).suffix().toLower();
            GLenum        type = 0;
            if ( ext == "frag" )
                type = GL_FRAGMENT_SHADER;
            else if ( ext == "vert" )
                type = GL_VERTEX_SHADER;
            else if ( ext == "geom" )
                type = GL_GEOMETRY_SHADER;
            else if ( ext == "tesc" )
                type = GL_TESS_CONTROL_SHADER;
            else if ( ext == "tese" )
                type = GL_TESS_EVALUATION_SHADER;
            else if ( ext == "comp" )
                type = GL_COMPUTE_SHADER;
            else
                continue;
            QByteArray src;
            if ( !read_all( path, src ) )
            {
                fprintf( stderr, "COMPILE FAIL %s\n  cannot read\n", qPrintable( f ) );
                ++failed;
                continue;
            }
            ++done;
            QString       log;
            GLuint        s = compile( type, src, &log );
            const QString rel = QDir( root ).relativeFilePath( path ).replace( '\\', '/' );
            const bool    fullscreen = type == GL_FRAGMENT_SHADER && !rel.startsWith( "Scene3D/", Qt::CaseInsensitive );
            if ( s && fullscreen && fs_vert )
            {
                GLuint prog = gl->glCreateProgram();
                gl->glAttachShader( prog, fs_vert );
                gl->glAttachShader( prog, s );
                gl->glLinkProgram( prog );
                GLint ok = 0;
                gl->glGetProgramiv( prog, GL_LINK_STATUS, &ok );
                if ( !ok )
                {
                    GLint n = 0;
                    gl->glGetProgramiv( prog, GL_INFO_LOG_LENGTH, &n );
                    QByteArray b( n > 1 ? n : 1, '\0' );
                    if ( n > 1 )
                        gl->glGetProgramInfoLog( prog, n, nullptr, b.data() );
                    log = "link: " + QString::fromLocal8Bit( b.constData() ).trimmed();
                    gl->glDeleteShader( s );
                    s = 0;
                }
                gl->glDeleteProgram( prog );
            }
            if ( !s )
            {
                ++failed;
                fprintf( stderr, "COMPILE FAIL %s\n", qPrintable( rel ) );
                const QStringList lines = log.split( '\n' );
                for ( int i = 0; i < lines.size() && i < 6; ++i )
                    fprintf( stderr, "  %s\n", qPrintable( lines[i].trimmed() ) );
            }
            else
                gl->glDeleteShader( s );
        }
        fprintf( stderr, "COMPILE: %d file(s), %d failed\n", done, failed );
        return failed > 255 ? 255 : failed;
    }

    // Headless-ish preview grab: render one frame of a shader pair to a PNG.
    // Optional trailing arg "drone" switches the synthesized music profile.
    // Optional --geom/--stateBytes/--shadowExtent select the scene3d path
    // (tex.frag must then be a Scene3D/ file); their absence keeps the
    // texture shader on the original type="normal" path.
    // Optional --param name=value (repeatable) pins a texture-shader uniform
    // to an exact value -- the same mechanism the editor's live sliders use
    // (PreviewWidget::setParamOverrides) -- so a specific PRESET ENTRY's saved
    // range can actually be rendered and compared, not just guessed at from
    // the numbers.  Optional --time seconds pins the clock (setFixedTime) so
    // two renders at different param values are directly comparable.
    // Optional --expr name=formula (repeatable) injects a formula-layer entry
    // (PreviewWidget::setSceneExprs) -- for audio* names this exercises the
    // REAL override path (EffectShader::applyAudioFeatures + runGenerator's
    // audio pass on scene3d), so an A/B render with --expr audioKick=0 vs =6
    // proves the audio-mapping plumbing end to end.  Unlike --param this
    // reaches the scene3d path too.
    if ( args.value( 0 ) == "--render" && args.size() >= 4 )
    {
        PreviewWidget *w = new PreviewWidget( root );
        // Only the GUI (EditorWindow) normally listens to this signal, so a
        // headless --render run silently dropped every "missing X.vert" /
        // shader-compile-error message it carries -- a scene3d shader whose
        // fragment/vertex pair could not be found (e.g. --geom used with a
        // path-prefixed filename instead of the bare "X.frag" this CLI
        // expects; see setTextureShader()'s scene3d branch) rendered a plain
        // black frame with zero diagnostic output. Surface it on stderr here
        // so a bad --render invocation is loud instead of silently wrong.
        QObject::connect( w, &PreviewWidget::statusChanged, []( const QString &s )
        {
            fprintf( stderr, "%s\n", qPrintable( s ) );
        } );
        const int W = args.value( 4, "960" ).toInt();
        const int H = args.value( 5, "600" ).toInt();
        auto      flag_value = [&]( const QString &flag ) -> QString
        {
            int i = args.indexOf( flag );
            return ( i >= 0 && i + 1 < args.size() ) ? args[i + 1] : QString();
        };
        const QString geom = flag_value( "--geom" );
        // --images <dir>: bind real photos as tex0/tex1 instead of the
        // colourful procedural test card.  Essential for catalogue renders:
        // with the test card every imgPalette scene LOOKS rainbow-coloured
        // even though in the app it inherits the current photo's palette.
        const QString img_dir = flag_value( "--images" );
        if ( !img_dir.isEmpty() )
            w->setImageDirectory( img_dir );
        if ( !geom.isEmpty() )
            w->setTextureShader( args[1], "scene3d", geom,
                                 flag_value( "--stateBytes" ).toInt(),
                                 flag_value( "--shadowExtent" ).toDouble() );
        else
            w->setTextureShader( args[1] );
        w->setCombineShader( args[2] );
        // --trans d: pin the transition test bench to progress d in [0,1]
        // (0 = old scene fully visible, 1 = new scene) -- the same knob
        // --transcheck sweeps.  This is how the catalogue renders a
        // MID-transition frame of a Transitions/ shader; without it the
        // combine runs at the overlay's pinned interpolation=1.0 and a
        // transition would just show the untouched reference scene.
        const QString trans_arg = flag_value( "--trans" );
        if ( !trans_arg.isEmpty() )
            w->setTransTest( 0, trans_arg.toFloat() );
        if ( args.contains( "drone" ) )
            w->setMusicMode( PreviewWidget::DRONE );
        QVector<PreviewWidget::ParamOverride> overrides;
        for ( int i = 0; i < args.size(); ++i )
        {
            if ( args[i] != "--param" || i + 1 >= args.size() )
                continue;
            const QString kv = args[++i];
            const int     eq = kv.indexOf( '=' );
            if ( eq > 0 )
                overrides.push_back( { kv.left( eq ), kv.mid( eq + 1 ).toFloat(), false } );
        }
        if ( !overrides.isEmpty() )
            w->setParamOverrides( overrides );
        QVector<QPair<QString, QString>> exprs;
        for ( int i = 0; i < args.size(); ++i )
        {
            if ( args[i] != "--expr" || i + 1 >= args.size() )
                continue;
            const QString kv = args[++i];
            const int     eq = kv.indexOf( '=' );
            if ( eq > 0 )
                exprs.push_back( { kv.left( eq ), kv.mid( eq + 1 ) } );
        }
        if ( !exprs.isEmpty() )
            w->setSceneExprs( exprs );
        const QString time_arg = flag_value( "--time" );
        if ( !time_arg.isEmpty() )
            w->setFixedTime( time_arg.toFloat() );
        w->resize( W ? W : 960, H ? H : 600 );
        showOffscreen( w );
        const QString out = args[3];
        // A 3D scene compiles a compute generator + shadow map + OIT targets
        // on its first frame; give it longer than the 2D path's 1 s before
        // the grab.
        QTimer::singleShot( geom.isEmpty() ? 1000 : 2500, [w, out]()
        {
            QImage img = w->grabFramebuffer();
            img.save( out );
            QApplication::quit();
        } );
        return app.exec();
    }

    // Compute-FX regression guard: renders a fixed set of GL 4.3 compute-
    // driven 2D texture shaders and checks each ISN'T solid black. This is
    // exactly the failure mode fixed in this repo's history (the editor
    // requesting only a 3.3 context, and the 2D preview path never
    // dispatching the compute pass at all) -- a plain --render smoke test
    // wouldn't catch a silent regression back to either, since nothing
    // asserts on the pixels it grabs. One shader per sim family so a future
    // regression in any one of them (not just the one someone happens to
    // manually check) still fails CI.
    if ( args.value( 0 ) == "--cfxcheck" )
    {
        struct CfxCheckState
        {
            PreviewWidget *w;
            QStringList    shaders;
            int            idx = 0;
            int            fails = 0;
        };
        auto state = std::make_shared<CfxCheckState>();
        state->w = new PreviewWidget( root );
        state->shaders = { "FractalFlame.frag", "ParticleFlow.frag",
                           "SpectrumFilter.frag", "PixelMelt.frag" };
        state->w->resize( 320, 200 ); // small: only average brightness matters
        showOffscreen( state->w );

        auto step = std::make_shared<std::function<void()>>();
        *step = [state, step]()
        {
            if ( state->idx >= state->shaders.size() )
            {
                fprintf( stderr, "CFXCHECK: %d failure(s) of %d shader(s)\n",
                         state->fails, static_cast<int>( state->shaders.size() ) );
                qApp->exit( state->fails ? 1 : 0 );
                return;
            }
            const QString name = state->shaders[state->idx];
            state->w->setTextureShader( name );
            state->w->setCombineShader( "FxPlain.frag" );
            // Same warm-up window --render already gives a fresh compute-FX
            // shader (see its own comment above) before the first grab.
            QTimer::singleShot( 1200, [state, step, name]()
            {
                const QImage img = state->w->grabFramebuffer();
                double       sum = 0.0;
                int          n = 0;
                for ( int y = 0; y < img.height(); y += 7 )
                    for ( int x = 0; x < img.width(); x += 7 )
                    {
                        const QColor c = img.pixelColor( x, y );
                        sum += ( c.red() + c.green() + c.blue() ) / 3.0;
                        ++n;
                    }
                const double avg_luma = n ? sum / n : 0.0;
                const bool   ok = avg_luma > 3.0; // solid black averages ~0
                fprintf( stderr, "cfxcheck %-20s avgLuma=%6.2f  %s\n",
                         qPrintable( name ), avg_luma, ok ? "OK" : "FAIL (looks black)" );
                if ( !ok )
                    ++state->fails;
                ++state->idx;
                ( *step )();
            } );
        };
        ( *step )();
        return app.exec();
    }

    // Transition test bench: sweep every FxPlain style over d = 0..1 with
    // a PINNED clock (deterministic frames) and verify (a) endpoint identity —
    // exactly scene A at d=0, exactly scene B at d=1 — and (b) temporal
    // continuity: no single step may dwarf the style's own typical step.
    // This is exactly the harness that would have caught the corner leaks /
    // end snaps fixed in the diagonal/blinds/push/doors/pixelation styles.
    if ( args.value( 0 ) == "--transcheck" )
    {
        PreviewWidget *w = new PreviewWidget( root );
        w->setTextureShader( "Kaleidoscope.frag" );
        w->setCombineShader( "Transitions/Crossfade.frag" );
        w->setFixedTime( 8.f );
        w->resize( 640, 400 );
        showOffscreen( w );
        // Every Transitions/*.frag is swept through the preview's combine
        // slot (the interfaces are identical: tex0/tex1/interpolation).
        // Optional --core restricts the run to the 28 split-out FxPlain
        // styles (the fast CI set); default is the full folder.
        QStringList trans_files = QDir( root + "/Transitions" ).entryList( { "*.frag" }, QDir::Files, QDir::Name );
        // --only A,B: just these transitions (names without .frag), for the loop of change, measure, change.
        {
            const int io = args.indexOf( "--only" );
            if ( io >= 0 && io + 1 < args.size() )
            {
                const QStringList only = args[io + 1].split( ',', Qt::SkipEmptyParts );
                QStringList       kept;
                for ( const QString &f : trans_files )
                    if ( only.contains( QFileInfo( f ).completeBaseName() ) )
                        kept << f;
                trans_files = kept;
            }
        }
        QTimer::singleShot( 800, [w, trans_files]()
        {
            auto mean_diff = []( const QImage &ia, const QImage &ib ) -> double
            {
                QImage    x = ia.convertToFormat( QImage::Format_RGB888 );
                QImage    y = ib.convertToFormat( QImage::Format_RGB888 );
                double    s = 0.0;
                const int bytes = x.width() * 3;
                for ( int r = 0; r < x.height(); ++r )
                {
                    const uchar *pa = x.constScanLine( r );
                    const uchar *pb = y.constScanLine( r );
                    for ( int c = 0; c < bytes; ++c )
                        s += std::abs( static_cast<int>( pa[c] ) - static_cast<int>( pb[c] ) );
                }
                return s / ( static_cast<double>( x.height() ) * bytes ); // mean |diff| in 0..255
            };
            const int steps = 24;
            // Endpoint truth from the linear Crossfade: exact scene A at
            // d=0 and exact scene B at d=1, for every transition.
            w->setTransTest( 0, 0.f );
            QImage ref_a = w->grabFramebuffer();
            w->setTransTest( 0, 1.f );
            QImage ref_b = w->grabFramebuffer();
            int    fails = 0;
            fprintf(
                stderr,
                "TRANSCHECK  %d transition(s)  (endpoints and d = 0.002 / 0.998 <= 1.5/255; jump = maxStep/medianStep "
                "<= 6)\n",
                static_cast<int>( trans_files.size() ) );
            for ( const QString &tf : trans_files )
            {
                // Folder-qualified: a bare name would resolve through the
                // preview's Scene2D-first search order, and Scene2D carries
                // a VoronoiShatter.frag SCENE that shadows the transition.
                w->setCombineShader( "Transitions/" + tf );
                QImage              prev;
                std::vector<double> step_diffs;
                double              end_a = 0.0, end_b = 0.0, max_step = 0.0;
                for ( int i = 0; i <= steps; ++i )
                {
                    w->setTransTest( 0, static_cast<float>( i ) / steps );
                    QImage f = w->grabFramebuffer();
                    if ( i == 0 )
                        end_a = mean_diff( f, ref_a );
                    if ( i == steps )
                        end_b = mean_diff( f, ref_b );
                    if ( i > 0 )
                    {
                        double d = mean_diff( f, prev );
                        step_diffs.push_back( d );
                        if ( d > max_step )
                            max_step = d;
                    }
                    prev = f;
                }
                // Just inside the ends (04.12.2026): most transitions return scene A at d = 0 and scene B at d = 1
                // before they draw anything, so the ends themselves are always exact -- and a transition whose own
                // drawing (drops, a net, petals) stood there at a third of its size from the first frame of the fade
                // on passed.  At d = 0.002 a transition may have changed the picture by a fifth of a percent of its
                // whole change, far below the 1.5 levels; the bench with the event piece found 17 that had not.
                w->setTransTest( 0, 0.002f );
                const double near_a = mean_diff( w->grabFramebuffer(), ref_a );
                w->setTransTest( 0, 0.998f );
                const double near_b = mean_diff( w->grabFramebuffer(), ref_b );
                std::sort( step_diffs.begin(), step_diffs.end() );
                double med = step_diffs[step_diffs.size() / 2];
                double jump = ( med > 0.05 ) ? max_step / med : 0.0;
                bool   ok = end_a <= 1.5 && end_b <= 1.5 && near_a <= 1.5 && near_b <= 1.5 && jump <= 6.0;
                if ( !ok )
                    ++fails;
                fprintf( stderr,
                         "%-38s endA %5.2f  endB %5.2f  nearA %5.2f  nearB %5.2f  maxStep %6.2f  jump %5.1fx  %s\n",
                         qPrintable( tf ), end_a, end_b, near_a, near_b, max_step, jump, ok ? "OK" : "FAIL" );
            }
            if ( fails )
                fprintf( stderr, "TRANSCHECK: %d transition(s) FAILED\n", fails );
            else
                fprintf( stderr, "TRANSCHECK: all %d transitions OK\n", static_cast<int>( trans_files.size() ) );
            qApp->exit( fails ? 1 : 0 );
        } );
        return app.exec();
    }

    // Transition SPEED profile -- a measurement, not a pass/fail check.
    // "Some transitions are very, very fast" (user, 14.09.2026) is not a
    // property of the fade length alone: with a confident rhythm the
    // scheduler clamps every fade to four beats (2 s at 120 BPM), and a
    // transition that does all of its visible work in a tenth of its
    // progress is then over in 0.2 s while a linear cross-fade takes the
    // whole two.  This sweeps every <TransitionShader> registered in
    // Komplett.xml over d = 0..1 with a pinned clock and the entry's float
    // params at mid-range, and reports how the change is DISTRIBUTED:
    //   tv      total variation: sum of mean |frame step| (0..255 units)
    //   core80  shortest fraction of the fade carrying 80 % of tv; a linear
    //           cross-fade reads 0.80, "everything in a tenth" reads 0.10
    //   peak    largest single step as a share of tv
    //   flick   change from the CLOCK alone over one frame (1/30 s), worst
    //           of d = 0.25/0.5/0.75, minus Crossfade's at the same d (the
    //           scene's own motion) -- internal animation a longer fade
    //           cannot slow down
    //   flash   brightest mean luma of the sweep minus the brighter end
    //   steps   the per-step changes, for building a progress warp
    // Optional: --images <dir>, --steps N (default 40), --out <tsv>.
    if ( args.value( 0 ) == "--transprofile" )
    {
        auto flag = [&]( const QString &f ) -> QString
        {
            int i = args.indexOf( f );
            return ( i >= 0 && i + 1 < args.size() ) ? args[i + 1] : QString();
        };
        PreviewWidget *w = new PreviewWidget( root );
        if ( !flag( "--images" ).isEmpty() )
            w->setImageDirectory( flag( "--images" ) );
        // --photos A.jpg,B.jpg: the two photos by name (in --images, or absolute).  Without it the first two files of
        // the folder are taken, and a folder that gains a photo sorting earlier silently moves every row; a folder
        // that cannot be read (a path with a blank passed unquoted) silently measures the test card.  Both are
        // refused here: a profile on other pictures is not comparable with the thresholds tuned on these.
        {
            const QStringList pictures = { "*.jpg", "*.jpeg", "*.png", "*.bmp" };
            const QString     photos = flag( "--photos" );
            if ( !photos.isEmpty() )
            {
                QStringList paths;
                for ( const QString &f : photos.split( ',', Qt::SkipEmptyParts ) )
                {
                    const QString p = QFileInfo( f ).isAbsolute() ? f : QDir( flag( "--images" ) ).filePath( f );
                    if ( !QFileInfo::exists( p ) )
                    {
                        std::fprintf( stderr, "TRANSPROFILE: photo %s not found\n", qPrintable( p ) );
                        return 2;
                    }
                    paths << p;
                }
                if ( paths.size() != 2 )
                {
                    std::fprintf( stderr, "TRANSPROFILE: --photos takes two files, A,B\n" );
                    return 2;
                }
                w->setImageFiles( paths[0], paths[1] );
            }
            else if ( !flag( "--images" ).isEmpty()
                      && QDir( flag( "--images" ) ).entryList( pictures, QDir::Files ).size() < 2 )
            {
                std::fprintf( stderr, "TRANSPROFILE: no two photos in %s (is the path quoted?)\n",
                              qPrintable( flag( "--images" ) ) );
                return 2;
            }
        }
        // "drone": the synthetic profile without transients, so what remains
        // of flick is the transition's own clock-driven motion.
        if ( args.contains( "drone" ) )
            w->setMusicMode( PreviewWidget::DRONE );
        // --scene Blit.frag: a STILL photo as scene A, so flick is the
        // transition's motion alone and not the scene's own movement
        // leaking through wherever a wipe shows more of it than a mix does.
        w->setTextureShader( flag( "--scene" ).isEmpty() ? QString( "Kaleidoscope.frag" ) : flag( "--scene" ) );
        w->setCombineShader( "Transitions/Crossfade.frag" );
        w->setFixedTime( 8.f );
        w->resize( 480, 270 );
        showOffscreen( w );

        struct Entry
        {
            QString                               file;
            QVector<PreviewWidget::ParamOverride> ov;
        };
        auto entries = std::make_shared<std::vector<Entry>>();
        {
            QFile xf( presetsDir( root ) + "/Komplett.xml" );
            if ( xf.open( QIODevice::ReadOnly ) )
            {
                const QString            src = QString::fromUtf8( xf.readAll() );
                const QRegularExpression re_entry( "<TransitionShader\\b([^>]*)>(.*?)</TransitionShader>",
                                                   QRegularExpression::DotMatchesEverythingOption );
                const QRegularExpression re_file( "file=\"([^\"]+)\"" );
                const QRegularExpression re_float(
                    "<float\\s+name=\"([^\"]+)\"\\s+minValue=\"([^\"]+)\"\\s+maxValue=\"([^\"]+)\"" );
                auto it = re_entry.globalMatch( src );
                while ( it.hasNext() )
                {
                    const auto m = it.next();
                    const auto fm = re_file.match( m.captured( 1 ) );
                    if ( !fm.hasMatch() )
                        continue;
                    QString f = fm.captured( 1 );
                    f.replace( '\\', '/' );
                    Entry e;
                    e.file = f.section( '/', -1, -1, QString::SectionSkipEmpty );
                    auto pit = re_float.globalMatch( m.captured( 2 ) );
                    while ( pit.hasNext() )
                    {
                        const auto  pm = pit.next();
                        const float lo = pm.captured( 2 ).toFloat(), hi = pm.captured( 3 ).toFloat();
                        e.ov.push_back( { pm.captured( 1 ), 0.5f * ( lo + hi ), false } );
                    }
                    entries->push_back( e );
                }
            }
        }
        // --only A,B: just these transitions (names without .frag); the tool that keeps the table merges the rows.
        if ( !flag( "--only" ).isEmpty() )
        {
            const QStringList only = flag( "--only" ).split( ',', Qt::SkipEmptyParts );
            entries->erase( std::remove_if( entries->begin(), entries->end(),
                                            [&]( const Entry &e )
            { return !only.contains( QFileInfo( e.file ).completeBaseName() ); } ),
                            entries->end() );
        }
        const int     steps = std::max( 8, flag( "--steps" ).isEmpty() ? 40 : flag( "--steps" ).toInt() );
        const QString out_path = flag( "--out" );
        // --flicktime 8.0 samples ON the preview's kick (envelope peak), which
        // is how a kick-coupled transition shows itself; default is between beats.
        const float flick_t = flag( "--flicktime" ).isEmpty() ? 8.25f : flag( "--flicktime" ).toFloat();

        QTimer::singleShot( 800, [w, entries, steps, out_path, flick_t]()
        {
            auto mean_diff = []( const QImage &ia, const QImage &ib ) -> double
            {
                QImage    x = ia.convertToFormat( QImage::Format_RGB888 );
                QImage    y = ib.convertToFormat( QImage::Format_RGB888 );
                double    s = 0.0;
                const int bytes = x.width() * 3;
                for ( int r = 0; r < x.height(); ++r )
                {
                    const uchar *pa = x.constScanLine( r );
                    const uchar *pb = y.constScanLine( r );
                    for ( int c = 0; c < bytes; ++c )
                        s += std::abs( static_cast<int>( pa[c] ) - static_cast<int>( pb[c] ) );
                }
                return s / ( static_cast<double>( x.height() ) * bytes );
            };
            auto mean_luma = []( const QImage &ia ) -> double
            {
                QImage x = ia.convertToFormat( QImage::Format_RGB888 );
                double s = 0.0;
                long   n = 0;
                for ( int r = 0; r < x.height(); r += 3 )
                {
                    const uchar *p = x.constScanLine( r );
                    for ( int c = 0; c < x.width(); c += 3, ++n )
                        s += 0.299 * p[c * 3] + 0.587 * p[c * 3 + 1] + 0.114 * p[c * 3 + 2];
                }
                return n ? s / n : 0.0;
            };
            const float ds[3] = { 0.25f, 0.5f, 0.75f };
            auto        clock_flicker = [&]( double out3[3] )
            {
                for ( int k = 0; k < 3; ++k )
                {
                    w->setTransTest( 0, ds[k] );
                    // Between two beats of the preview's synthetic 120-BPM
                    // profile (beat phase 0.5): at t = 8.0 exactly the kick
                    // envelope is at its peak and falls by a third in one
                    // frame, which reads as "flicker" in every kick-coupled
                    // transition and says nothing about its speed.
                    w->setFixedTime( flick_t );
                    QImage a = w->grabFramebuffer();
                    w->setFixedTime( flick_t + 1.f / 30.f );
                    QImage b = w->grabFramebuffer();
                    out3[k] = mean_diff( a, b );
                }
                w->setFixedTime( 8.f );
            };

            FILE *out = out_path.isEmpty() ? stdout : std::fopen( qPrintable( out_path ), "w" );
            if ( !out )
                out = stdout;
            std::fprintf( out, "name\ttv\tcore80\tpeak\tflick\tflash\tsteps\n" );

            // Baseline: the scene's own motion as seen through a plain cross-fade.
            double base[3] = { 0.0, 0.0, 0.0 };
            w->setParamOverrides( {} );
            w->setCombineShader( "Transitions/Crossfade.frag" );
            clock_flicker( base );

            for ( const Entry &e : *entries )
            {
                w->setParamOverrides( e.ov );
                w->setCombineShader( "Transitions/" + e.file );
                w->setFixedTime( 8.f );
                std::vector<double> st;
                QImage              prev;
                double              luma_a = 0.0, luma_b = 0.0, luma_max = 0.0;
                for ( int i = 0; i <= steps; ++i )
                {
                    w->setTransTest( 0, static_cast<float>( i ) / steps );
                    QImage       f = w->grabFramebuffer();
                    const double l = mean_luma( f );
                    if ( i == 0 )
                        luma_a = l;
                    if ( i == steps )
                        luma_b = l;
                    luma_max = std::max( luma_max, l );
                    if ( i > 0 )
                        st.push_back( mean_diff( f, prev ) );
                    prev = f;
                }
                double tv = 0.0, mx = 0.0;
                for ( double v : st )
                {
                    tv += v;
                    mx = std::max( mx, v );
                }
                // Shortest contiguous window carrying 80 % of the total.
                int best = steps;
                for ( int a = 0; a < steps; ++a )
                {
                    double s = 0.0;
                    for ( int b = a; b < steps; ++b )
                    {
                        s += st[b];
                        if ( s >= 0.8 * tv )
                        {
                            best = std::min( best, b - a + 1 );
                            break;
                        }
                    }
                }
                double fl[3];
                clock_flicker( fl );
                double flick = 0.0;
                for ( int k = 0; k < 3; ++k )
                    flick = std::max( flick, fl[k] - base[k] );
                QString list;
                for ( size_t i = 0; i < st.size(); ++i )
                    list += ( i ? "," : "" ) + QString::number( st[i], 'f', 3 );
                std::fprintf( out, "%s\t%.2f\t%.3f\t%.3f\t%.2f\t%.1f\t%s\n",
                              qPrintable( e.file ), tv, tv > 0.05 ? static_cast<double>( best ) / steps : 1.0,
                              tv > 0.05 ? mx / tv : 0.0, flick,
                              luma_max - std::max( luma_a, luma_b ), qPrintable( list ) );
                std::fflush( out );
            }
            if ( out != stdout )
                std::fclose( out );
            std::fprintf( stderr, "TRANSPROFILE: %d transition(s)\n", static_cast<int>( entries->size() ) );
            qApp->exit( 0 );
        } );
        return app.exec();
    }

    // Default mode: none of the headless CLI flags matched above, so launch
    // the normal windowed editor.
    EditorWindow win( root );
    win.show();
    return app.exec();
}
