/*****************************************************************************\
 *                              AudioAnalyzer
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of AudioAnalyzer: WASAPI loopback capture, the row of analysis stages (processBlock), and
 *  offline/replay/recording helpers.
 *
 *  @author René Weller
 */

#include "AudioAnalyzer.h"
#include "CueReceiver.h"

// Windows / WASAPI headers
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <functiondiscoverykeys_devpkey.h>
#include <combaseapi.h>
#elif defined( KALEIDO_HAVE_PULSE )
// Linux (and a macOS with PulseAudio installed): the loopback counterpart.
// KALEIDO_HAVE_PULSE is set by the CMake build when libpulse-simple is found.
#include <pulse/simple.h>
#include <pulse/error.h>
#endif

#include <cmath>
#include <algorithm>
#include <cstring>
#include <cstdio>
#include <cstdlib>
#include <chrono>

#include <QtCore/QElapsedTimer>

/** Constructs the analyzer: starts the tap clock and reads which build-up is asked for. */
AudioAnalyzer::AudioAnalyzer( QObject *parent )
    : QThread( parent )
{
    m_tapClock.start(); // tap-tempo clock (read from both threads, set once)
    // Which build-up is published (docs/engine-internals.md (71)): KALEIDO_OLD_BUILDUP=1 the one of before
    // 27.11.2026, 0 the new one; unset the old one -- the new one is far better on the EDM builds of the score-cued
    // demos but not on every demo (the Cinematic and Ritual crescendos, two breakdowns), so it waits for the user.
    {
        constexpr bool NewByDefault = false;
        m_buildUpEnv = qEnvironmentVariableIsSet( "KALEIDO_OLD_BUILDUP" );
        m_oldBuildUp = qEnvironmentVariableIsSet( "KALEIDO_OLD_BUILDUP" )
                           ? qEnvironmentVariableIntValue( "KALEIDO_OLD_BUILDUP" ) != 0
                           : !NewByDefault;
    }
}

/** Stops capture and waits for the thread to finish. */
AudioAnalyzer::~AudioAnalyzer()
{
    stop();
    wait();
}

/** Requests the capture/analysis loop in run() to exit (does not block; see the destructor's wait()). */
void AudioAnalyzer::stop()
{
    m_running = false;
}

/** Returns a thread-safe copy of the latest published AudioFeatures -- or, with a delay set (setFeatureDelay()), of
 * the one that much audio time older. */
AudioFeatures AudioAnalyzer::getFeatures() const
{
    QMutexLocker lk( &m_mutex );
    return m_delay.active() ? m_delay.delayed() : m_features;
}

AudioFeatures AudioAnalyzer::liveFeatures() const
{
    QMutexLocker lk( &m_mutex );
    return m_features;
}

void AudioAnalyzer::setFeatureDelay( float secs )
{
    QMutexLocker lk( &m_mutex );
    const bool   first = !m_delay.started();
    m_delay.setTarget( secs, first );
    if ( first )
        m_delay.setSilenceFirst( true );
    m_delaySecs.store( m_delay.target() );
}

// ---------------------------------------------------------------------------
// Device enumeration + accessors (runtime audio-source selection)
// ---------------------------------------------------------------------------
/** (Re)populates m_devices with every active render (output/loopback) and capture (input) endpoint. */
void AudioAnalyzer::enumerateDevices( IMMDeviceEnumerator *pEnum )
{
#ifndef _WIN32
    // Endpoint enumeration is a WASAPI concept and this is only ever called
    // from the WASAPI capture loop, which does not exist here. The device
    // list stays empty, which is what the web remote's picker already shows
    // when no endpoints are found.
    (void)pEnum;
    return;
#else
    QList<AudioDevice> devs;
    auto               add_flow = [&]( EDataFlow flow, bool isCap )
    {
        IMMDeviceCollection *coll = nullptr;
        if ( FAILED( pEnum->EnumAudioEndpoints( flow, DEVICE_STATE_ACTIVE, &coll ) ) || !coll )
            return;
        UINT n = 0;
        coll->GetCount( &n );
        for ( UINT i = 0; i < n; ++i )
        {
            IMMDevice *d = nullptr;
            if ( FAILED( coll->Item( i, &d ) ) || !d )
                continue;
            LPWSTR  id = nullptr;
            QString qid, qname;
            if ( SUCCEEDED( d->GetId( &id ) ) && id )
            {
                qid = QString::fromWCharArray( id );
                CoTaskMemFree( id );
            }
            IPropertyStore *ps = nullptr;
            if ( SUCCEEDED( d->OpenPropertyStore( STGM_READ, &ps ) ) && ps )
            {
                PROPVARIANT v;
                PropVariantInit( &v );
                if ( SUCCEEDED( ps->GetValue( PKEY_Device_FriendlyName, &v ) ) && v.vt == VT_LPWSTR )
                    qname = QString::fromWCharArray( v.pwszVal );
                PropVariantClear( &v );
                ps->Release();
            }
            if ( !qid.isEmpty() )
            {
                AudioDevice ad;
                ad.id = qid;
                ad.name = qname.isEmpty() ? qid : qname;
                ad.isCapture = isCap;
                devs.append( ad );
            }
            d->Release();
        }
        coll->Release();
    };
    add_flow( eRender, false ); // outputs (loopback)
    add_flow( eCapture, true ); // inputs (mic / line-in)

    QMutexLocker lk( &m_mutex );
    m_devices = devs;
#endif
}

/** Returns a thread-safe copy of the current selectable-device list. */
QList<AudioDevice> AudioAnalyzer::devices() const
{
    QMutexLocker lk( &m_mutex );
    return m_devices;
}

/** Returns the friendly name of the source currently being captured. */
QString AudioAnalyzer::currentDeviceName() const
{
    QMutexLocker lk( &m_mutex );
    return m_curDeviceName;
}

// ---------------------------------------------------------------------------
// Audio recording: capture the loopback (the music) to a 16-bit stereo WAV.
// open / write / close all happen on the capture (run) thread.
// ---------------------------------------------------------------------------
/**  Writes one little-endian 32-bit value to a raw file (WAV header/chunk-size helper).
 *
 * @param f  The open file. (in)
 * @param v  The value. (in)
 **/
static void wr32( FILE *f, unsigned int v )
{
    fwrite( &v, 4, 1, f );
}
/**  Writes one little-endian 16-bit value to a raw file (WAV header helper).
 *
 * @param f  The open file. (in)
 * @param v  The value. (in)
 **/
static void wr16( FILE *f, unsigned short v )
{
    fwrite( &v, 2, 1, f );
}

/**  Opens m_wavFile at the requested path and writes a placeholder 44-byte PCM16 stereo WAV header.
 *
 * The sample rate goes into the header as given; the RIFF/data chunk sizes
 * are written as 0 here and fixed up on close by recClose(). Parameters are
 * documented on the declaration in AudioAnalyzer.h.
 **/
void AudioAnalyzer::recOpen( int sampleRate )
{
    QString p;
    {
        QMutexLocker lk( &m_mutex );
        p = m_recWavPath;
    }
    FILE *f = fopen( p.toLocal8Bit().constData(), "wb" );
    if ( !f )
        return;
    // 44-byte WAV header, 16-bit stereo, placeholder sizes (fixed up on close).
    fwrite( "RIFF", 1, 4, f );
    wr32( f, 0 );
    fwrite( "WAVE", 1, 4, f );
    fwrite( "fmt ", 1, 4, f );
    wr32( f, 16 );
    wr16( f, 1 );
    wr16( f, 2 );
    wr32( f, static_cast<unsigned>( sampleRate ) );
    wr32( f, static_cast<unsigned>( sampleRate * 4 ) );
    wr16( f, 4 );
    wr16( f, 16 );
    fwrite( "data", 1, 4, f );
    wr32( f, 0 );
    m_wavFile = f;
    m_wavDataBytes = 0;
    m_wavOpen = true;
}

/**  Converts and appends captured samples to the currently open recording as interleaved 16-bit stereo PCM.
 *
 * Takes the first two interleaved channels of `src` (channel 2+ ignored,
 * mono mirrored to both outputs), scales by 32767 with clipping and writes
 * them as little-endian shorts. Parameters are documented on the declaration
 * in AudioAnalyzer.h.
 **/
void AudioAnalyzer::recWrite( const float *src, int numFrames, int numChannels )
{
    FILE *f = static_cast<FILE *>( m_wavFile );
    if ( !f )
        return;
    for ( int i = 0; i < numFrames; ++i )
    {
        float l = src[i * numChannels + 0];
        float r = ( numChannels > 1 ) ? src[i * numChannels + 1] : l;
        short sl = static_cast<short>( std::max( -32768.f, std::min( 32767.f, l * 32767.f ) ) );
        short sr = static_cast<short>( std::max( -32768.f, std::min( 32767.f, r * 32767.f ) ) );
        wr16( f, static_cast<unsigned short>( sl ) );
        wr16( f, static_cast<unsigned short>( sr ) );
    }
    m_wavDataBytes += static_cast<unsigned long long>( numFrames ) * 4;
}

/** Finalises the WAV header's chunk sizes and closes the recording file. */
void AudioAnalyzer::recClose()
{
    FILE *f = static_cast<FILE *>( m_wavFile );
    if ( !f )
        return;
    // A WAV's sizes are 32 bits wide, full after 6.2 h of stereo at 48 kHz: a longer recording says the most it can,
    // where its header used to name what was left after the wrap.
    const unsigned int size = static_cast<unsigned int>( std::min( m_wavDataBytes, 0xFFFFFFFFull - 39 ) );
    fseek( f, 4, SEEK_SET );
    wr32( f, 36 + size ); // RIFF chunk size
    fseek( f, 40, SEEK_SET );
    wr32( f, size ); // data chunk size
    fclose( f );
    m_wavFile = nullptr;
    m_wavOpen = false;
}

/**  Requests that the capture thread start recording to a WAV file (opened lazily on the next captured block).
 *
 * Stores the destination path under m_mutex and raises m_recReq; the
 * capture loop opens the 16-bit stereo WAV itself. Parameters are documented
 * on the declaration in AudioAnalyzer.h.
 **/
void AudioAnalyzer::startRecording( const QString &wavPath )
{
    {
        QMutexLocker lk( &m_mutex );
        m_recWavPath = wavPath;
    }
    m_recReq = true;
}

/** Requests recording to stop and blocks (up to ~500 ms) until the capture thread has flushed and closed the file. */
void AudioAnalyzer::stopRecording()
{
    m_recReq = false;
    // Wait briefly for the capture thread to flush + close the file.
    for ( int i = 0; i < 100 && m_wavOpen; ++i )
        QThread::msleep( 5 );
}

/**  Requests that the capture loop switch to a different audio source.
 *
 * An empty id reverts to the default loopback device; otherwise the endpoint
 * id and its input/output kind are stored under m_mutex and
 * m_deviceChangeReq asks the capture loop to re-initialise. Parameters are
 * documented on the declaration in AudioAnalyzer.h.
 **/
void AudioAnalyzer::requestDevice( const QString &id, bool isCapture )
{
    {
        QMutexLocker lk( &m_mutex );
        if ( id.isEmpty() )
        {
            m_useReqDevice = false;
            m_reqDeviceId.clear();
        }
        else
        {
            m_useReqDevice = true;
            m_reqDeviceId = id;
            m_reqIsCapture = isCapture;
        }
    }
    m_reqUnavailable = false;
    m_deviceChangeReq = true; // ask the capture loop to re-initialise now
}

void AudioAnalyzer::defaultDeviceChanged()
{
    // A stream opened with IMMDevice::Activate does not follow the default device: after switching from the
    // speakers to the headphones it kept capturing the speakers -- now silent -- for good.
    if ( m_onDefault )
        m_deviceChangeReq = true;
}

void AudioAnalyzer::deviceListChanged()
{
    // The device the user chose came back (headphones plugged in again, an HDMI display woke up): return to it.
    if ( m_reqUnavailable.exchange( false ) )
        m_deviceChangeReq = true;
}

QString AudioAnalyzer::requestedDevice( bool &isCapture ) const
{
    QMutexLocker lk( &m_mutex );
    isCapture = m_useReqDevice && m_reqIsCapture;
    return m_useReqDevice ? m_reqDeviceId : QString();
}

/**  The FIR of the half-band decimator: a Blackman-windowed sinc cut at a quarter of the input rate.
 *
 * @return
 *   The 47 taps, summing to 1.
 *
 * 47 taps put the stop band (above 0.27 of the input rate, i.e. 26 kHz of 96) below -70 dB, far under what the
 * analysis resolves, and the pass band flat to 20 kHz.
 **/
static const std::vector<float> &halfbandTaps()
{
    static const std::vector<float> taps = []
    {
        const int          n = 47, mid = n / 2;
        std::vector<float> t( n );
        double             sum = 0.0;
        for ( int i = 0; i < n; ++i )
        {
            const int    k = i - mid;
            const double sinc = k == 0 ? 0.5 : std::sin( 3.14159265358979 * 0.5 * k ) / ( 3.14159265358979 * k );
            const double w = 0.42 - 0.5 * std::cos( 2.0 * 3.14159265358979 * i / ( n - 1 ) )
                             + 0.08 * std::cos( 4.0 * 3.14159265358979 * i / ( n - 1 ) );
            t[i] = static_cast<float>( sinc * w );
            sum += t[i];
        }
        for ( float &x : t )
            x = static_cast<float>( x / sum );
        return t;
    }();
    return taps;
}

/**  Gains of one speaker into the stereo downmix (ITU-style: centre and surrounds at -3 dB, LFE at -6 dB).
 *
 * @param bit  The speaker's bit in a WAVEFORMATEXTENSIBLE channel mask. (in)
 * @param l    Gain into the left channel. (out)
 * @param r    Gain into the right channel. (out)
 **/
static void speakerGains( unsigned bit, float &l, float &r )
{
    switch ( bit )
    {
        case 0x1: l = 1.f, r = 0.f; break; // front left
        case 0x2: l = 0.f, r = 1.f; break; // front right
        case 0x4: l = r = 0.7071f; break;  // front centre
        case 0x8: l = r = 0.5f; break;     // LFE: the kick lives there in upmixes
        case 0x10:
        case 0x200:
        case 0x40: l = 0.7071f, r = 0.f; break; // back / side / front-left-of-centre
        case 0x20:
        case 0x400:
        case 0x80: l = 0.f, r = 0.7071f; break; // their right partners
        default: l = r = 0.5f; break;           // centre back, height speakers
    }
}

void AudioAnalyzer::ingest( const float *data, int numFrames, int numChannels, int sampleRate, bool record,
                            unsigned speakerMask )
{
    if ( !data || numFrames <= 0 || numChannels <= 0 )
        return;
    const float *p = data;
    int          ch = numChannels;
    int          frames = numFrames;
    int          rate = sampleRate;

    // 1. Non-finite or wild samples (a driver glitch, a broken file) would poison every smoothed feature for good:
    //    NaN never leaves an exponential average again. Made safe in a copy, reported once a minute at most.
    {
        const int n = frames * ch;
        int       bad = 0;
        for ( int i = 0; i < n; ++i )
            if ( !std::isfinite( p[i] ) || std::fabs( p[i] ) > 4.f )
                ++bad;
        if ( bad )
        {
            m_fixBuf.assign( p, p + n );
            for ( float &x : m_fixBuf )
                x = std::isfinite( x ) ? std::max( -4.f, std::min( 4.f, x ) ) : 0.f;
            p = m_fixBuf.data();
            m_badSamples += bad;
        }
        if ( m_blocksSinceBadLog < ( 1 << 30 ) )
            ++m_blocksSinceBadLog;
        if ( m_blocksSinceBadLog > 6000 && m_badSamples > 0 ) // ~a minute of blocks
        {
            fprintf( stderr, "AUDIO: %lld broken sample(s) (NaN, infinity or beyond +-4) replaced\n", m_badSamples );
            m_badSamples = 0;
            m_blocksSinceBadLog = 0;
        }
    }

    // 2. More than two channels (5.1/7.1 over HDMI): mixed down to stereo. The analysis reads interleaved
    //    stereo -- handed six channels as "two", it read them with the wrong stride, i.e. garbage.
    if ( ch > 2 )
    {
        if ( m_mixChannels != ch || m_mixMask != speakerMask )
        {
            m_mixChannels = ch;
            m_mixMask = speakerMask;
            // without a mask the usual order of that count: 3 = FL FR FC, 4 = quad, 5 = FL FR FC BL BR,
            // 6 = 5.1, 7 = 6.1, 8 = 7.1
            unsigned mask = speakerMask;
            if ( !mask )
                mask = ch == 3 ? 0x7u : ch == 4 ? 0x33u
                                    : ch == 5   ? 0x37u
                                    : ch == 6   ? 0x3Fu
                                    : ch == 7   ? 0x13Fu
                                                : 0x63Fu;
            m_mixGains.assign( static_cast<size_t>( ch ) * 2, 0.5f );
            int c = 0;
            for ( unsigned bit = 1; bit && c < ch; bit <<= 1 )
                if ( mask & bit )
                {
                    speakerGains( bit, m_mixGains[c * 2], m_mixGains[c * 2 + 1] );
                    ++c;
                }
        }
        m_mixBuf.resize( static_cast<size_t>( frames ) * 2 );
        for ( int i = 0; i < frames; ++i )
        {
            float        l = 0.f, r = 0.f;
            const float *f = p + static_cast<size_t>( i ) * ch;
            for ( int c = 0; c < ch; ++c )
            {
                l += f[c] * m_mixGains[c * 2];
                r += f[c] * m_mixGains[c * 2 + 1];
            }
            m_mixBuf[i * 2] = l;
            m_mixBuf[i * 2 + 1] = r;
        }
        p = m_mixBuf.data();
        ch = 2;
    }

    // 3. 88.2 kHz and up: halved until the rate is where the analysis was tuned (44.1/48 kHz). There the 2048-point
    //    FFT is 43 ms and 23 Hz a bin; at 192 kHz it was 11 ms and 94 Hz, too coarse for the bass and the chroma.
    const std::vector<float> &taps = halfbandTaps();
    const int                 nt = static_cast<int>( taps.size() );
    for ( int stage = 0; rate >= 88200 && stage < 3; ++stage )
    {
        HalfbandDecimator  &d = m_decim[stage];
        std::vector<float> &out = m_decOut[stage];
        if ( static_cast<int>( d.hist.size() ) != nt * ch )
        {
            d.hist.assign( static_cast<size_t>( nt ) * ch, 0.f );
            d.phase = 0;
        }
        out.clear();
        out.reserve( static_cast<size_t>( frames / 2 + 1 ) * ch );
        for ( int i = 0; i < frames; ++i )
        {
            // shift one frame in (the history is short: 47 frames)
            std::memmove( d.hist.data(), d.hist.data() + ch, sizeof( float ) * ( nt - 1 ) * ch );
            for ( int c = 0; c < ch; ++c )
                d.hist[( nt - 1 ) * ch + c] = p[static_cast<size_t>( i ) * ch + c];
            if ( d.phase == 0 )
                for ( int c = 0; c < ch; ++c )
                {
                    float acc = 0.f;
                    for ( int k = 0; k < nt; ++k )
                        acc += taps[k] * d.hist[k * ch + c];
                    out.push_back( acc );
                }
            d.phase ^= 1;
        }
        p = out.data();
        frames = static_cast<int>( out.size() ) / ch;
        rate /= 2;
    }
    if ( frames <= 0 )
        return;

    processBlock( p, frames, ch, rate );

    if ( record )
    {
        // Recording: open on the first request, then append what was analysed (stereo, the analysis rate).
        if ( m_recReq && !m_wavFile )
            recOpen( rate );
        if ( m_wavFile )
            recWrite( p, frames, ch );
    }
}

/**  TAP TEMPO (key 't', GUI thread): registers one tap; the median inter-tap interval overrides tempo + beat phase
 * for ~45 s.
 *
 * A pause > 2.5 s starts a fresh series. The override is applied at publish
 * time in processBlock() (see the "Manual TAP tempo" block near the end).
 **/
float AudioAnalyzer::tapTempo()
{
    qint64 now = m_tapClock.elapsed();
    if ( m_tapN > 0 && now - m_tapTimes[( m_tapN - 1 ) & 7] > 2500 )
        m_tapN = 0; // series broken
    m_tapTimes[m_tapN & 7] = now;
    ++m_tapN;

    int cnt = std::min( m_tapN, 8 );
    if ( cnt < 2 )
    {
        fprintf( stderr, "TAP: weiter tippen...\n" );
        return 0.f;
    }

    // Median of the (up to 7) intervals between the last taps.
    float iv[7];
    int   n = 0;
    for ( int i = cnt - 1; i >= 1; --i )
    {
        qint64 a = m_tapTimes[( m_tapN - i - 1 ) & 7];
        qint64 b = m_tapTimes[( m_tapN - i ) & 7];
        iv[n++] = static_cast<float>( b - a );
    }
    std::sort( iv, iv + n );
    float med = iv[n / 2];
    med = std::max( 250.f, std::min( med, 1500.f ) ); // 40..240 BPM
    m_tapIntervalMs = static_cast<int>( med + 0.5f );
    // The tapper hears the music late by the feature delay (setFeatureDelay()): this beat passed the loopback that
    // much earlier.  0 without a delay, as it always was.
    m_tapAnchorMs = now - static_cast<qint64>( m_delaySecs.load() * 1000.f + 0.5f );
    m_tapUntilMs = now + 45000;
    fprintf( stderr, "TAP tempo: %.1f BPM (%d taps)\n", 60000.f / med, cnt );
    return 60000.f / med;
}

bool  AudioAnalyzer::M_ExternalClock = true;
float AudioAnalyzer::M_ClockDelay = 0.06f;
FILE *AudioAnalyzer::M_TempoTrace = nullptr;
FILE *AudioAnalyzer::M_SectionTrace = nullptr;
FILE *AudioAnalyzer::M_DrumTrace = nullptr;
FILE *AudioAnalyzer::M_BuildUpTrace = nullptr;

void AudioAnalyzer::externalBeat( const char *source, qint64 refMs, float bpm, bool phase )
{
    if ( !M_ExternalClock )
        return;
    const qint64 t = refMs - m_tapClock.msecsSinceReference(); // this beat on the analysis' own clock
    float        iv = 0.f;
    if ( bpm > 1.f )
        iv = 60000.f / bpm;
    else
    {
        // From the beats' spacing: the median of the last intervals (a beat missed or doubled does not move it).
        if ( m_extN > 0 && t - m_extTimes[( m_extN - 1 ) & 7] > 2000 )
            m_extN = 0; // a pause: a new series
        if ( m_extN > 0 && t - m_extTimes[( m_extN - 1 ) & 7] < 60 )
            return; // the same beat twice
        m_extTimes[m_extN & 7] = t;
        ++m_extN;
        const int cnt = std::min( m_extN, 8 );
        if ( cnt < 3 )
            return;
        float ivs[7];
        int   n = 0;
        for ( int i = cnt - 1; i >= 1; --i )
            ivs[n++] = static_cast<float>( m_extTimes[( m_extN - i ) & 7] - m_extTimes[( m_extN - i - 1 ) & 7] );
        std::sort( ivs, ivs + n );
        iv = ivs[n / 2];
    }
    iv = std::max( 250.f, std::min( iv, 1500.f ) ); // 40..240 BPM, as the tap
    m_extIntervalMs = static_cast<int>( iv + 0.5f );
    m_extPhase = phase;
    m_extAnchorMs = t + static_cast<qint64>( M_ClockDelay * 1000.f + 0.5f );
    m_extUntilMs = t + 2000;
    if ( m_extSource != source )
    {
        m_extSource = source;
        fprintf( stderr, "CLOCK: %s sets the tempo%s (%.1f BPM)\n", source, phase ? " and the beat phase" : "",
                 60000.f / iv );
    }
}

/** Definition of the static offline-WAV path flag (see AudioAnalyzer::M_OfflineWav in the header). */
QString AudioAnalyzer::M_OfflineWav;

/**  Offline analysis (CLI -w): feeds a 16-bit PCM WAV through processBlock() in 480-frame chunks, paced to real time.
 *
 * Block-for-block identical to live capture (all smoothing constants are
 * per-block), but deterministic and immune to whatever the system happens to
 * be playing.  Used to test/calibrate the classifiers. Takes the path of a
 * 16-bit PCM WAV file (parameter documented on the declaration in
 * AudioAnalyzer.h).
 **/
void AudioAnalyzer::analyzeWavOffline( const QString &path )
{
    FILE *f = fopen( path.toLocal8Bit().constData(), "rb" );
    if ( !f )
    {
        fprintf( stderr, "OFFLINE: cannot open %s\n", qPrintable( path ) );
        return;
    }

    // Minimal RIFF parse: find fmt + data chunks (16-bit PCM only).
    char           id[5] = { 0 };
    unsigned int   sz = 0;
    unsigned short fmt_tag = 0, channels = 0, bits = 0;
    unsigned int   sample_rate = 48000;
    long           data_pos = 0;
    unsigned int   data_len = 0;
    fseek( f, 12, SEEK_SET ); // skip RIFF....WAVE
    while ( fread( id, 1, 4, f ) == 4 && fread( &sz, 4, 1, f ) == 1 )
    {
        if ( strncmp( id, "fmt ", 4 ) == 0 )
        {
            unsigned char buf[16];
            fread( buf, 1, 16, f );
            fmt_tag = *reinterpret_cast<unsigned short *>( buf + 0 );
            channels = *reinterpret_cast<unsigned short *>( buf + 2 );
            sample_rate = *reinterpret_cast<unsigned int *>( buf + 4 );
            bits = *reinterpret_cast<unsigned short *>( buf + 14 );
            if ( sz > 16 )
                fseek( f, sz - 16, SEEK_CUR );
        }
        else if ( strncmp( id, "data", 4 ) == 0 )
        {
            data_pos = ftell( f );
            data_len = sz;
            break;
        }
        else
            fseek( f, sz, SEEK_CUR );
    }
    if ( fmt_tag != 1 || bits != 16 || channels < 1 || data_pos == 0 )
    {
        fprintf( stderr, "OFFLINE: unsupported WAV (PCM16 required)\n" );
        fclose( f );
        return;
    }

    fprintf( stderr, "OFFLINE: %s  %u Hz, %u ch, %.1f s\n", qPrintable( path ),
             sample_rate, channels, data_len / static_cast<float>( sample_rate * channels * 2 ) );

    const int chunk = 480; // = one live capture block
    short    *pcm = new short[chunk * channels];
    float    *conv = new float[chunk * channels];
    fseek( f, data_pos, SEEK_SET );
    unsigned int  remain = data_len / ( channels * 2 );
    QElapsedTimer clock;
    clock.start();
    qint64 fed = 0; // frames delivered so far
    while ( remain > 0 && m_running )
    {
        int n = ( remain < static_cast<unsigned int>( chunk ) ) ? static_cast<int>( remain ) : chunk;
        if ( fread( pcm, 2 * channels, n, f ) != static_cast<size_t>( n ) )
            break;
        for ( int i = 0; i < n * channels; ++i )
            conv[i] = pcm[i] / 32768.f;
        // The live input stage, recording included (-x batch render: the mux gets the music).
        ingest( conv, n, channels, static_cast<int>( sample_rate ), true );

        remain -= n;

        // Pace to the wall clock: the render loop (and an -x recording) runs
        // in real time, so the features must arrive at capture speed too.
        // KALEIDO_OFFLINE_FAST=1 drops the pacing. Everything in processBlock
        // is per-BLOCK (EMAs, ring buffers, counters), so the analysis output
        // is identical either way -- only the visuals, which depend on wall
        // clock, are meaningless. That makes sweeping a few dozen tracks for
        // classifier tuning minutes instead of hours.
        static const bool Fast = qEnvironmentVariableIsSet( "KALEIDO_OFFLINE_FAST" );
        fed += n;
        // A cue file (-k) is timed by the WAV itself: this is how far it has played.
        ScoreCueFile::instance().setClock( static_cast<double>( fed ) / sample_rate );
        if ( !Fast )
        {
            qint64 ahead = fed * 1000 / sample_rate - clock.elapsed();
            if ( ahead > 2 )
                msleep( static_cast<unsigned long>( ahead ) );
        }
    }
    if ( m_wavFile )
        recClose(); // finalise a still-open WAV
    delete[] pcm;
    delete[] conv;
    fclose( f );
    fprintf( stderr, "OFFLINE: done\n" );
}

/** Instant replay: writes the last `seconds` of the rolling PCM ring (see ReplaySeconds) as a 16-bit stereo WAV. */
bool AudioAnalyzer::dumpReplayWav( const QString &path, float seconds )
{
    QMutexLocker rl( &m_replayMx );
    if ( m_replayCount == 0 || m_replayRing.empty() )
        return false;

    size_t       want_frames = static_cast<size_t>( seconds * m_replayRate );
    size_t       have_frames = std::min( want_frames, m_replayCount );
    const size_t cap = m_replayRing.size();

    FILE *f = fopen( path.toLocal8Bit().constData(), "wb" );
    if ( !f )
        return false;

    unsigned int   data_len = static_cast<unsigned int>( have_frames * 2 * 2 );
    unsigned int   riff_len = 36 + data_len;
    unsigned short fmt = 1, ch = 2, bits = 16, align = 4;
    unsigned int   rate = static_cast<unsigned int>( m_replayRate ), bytes_sec = rate * align;
    fwrite( "RIFF", 1, 4, f );
    fwrite( &riff_len, 4, 1, f );
    fwrite( "WAVEfmt ", 1, 8, f );
    unsigned int fmt_len = 16;
    fwrite( &fmt_len, 4, 1, f );
    fwrite( &fmt, 2, 1, f );
    fwrite( &ch, 2, 1, f );
    fwrite( &rate, 4, 1, f );
    fwrite( &bytes_sec, 4, 1, f );
    fwrite( &align, 2, 1, f );
    fwrite( &bits, 2, 1, f );
    fwrite( "data", 1, 4, f );
    fwrite( &data_len, 4, 1, f );

    // Oldest wanted sample sits have_frames*2 behind the write cursor.
    size_t start = ( m_replayPos + cap - have_frames * 2 ) % cap;
    for ( size_t i = 0; i < have_frames * 2; ++i )
        fwrite( &m_replayRing[( start + i ) % cap], 2, 1, f );
    fclose( f );
    return true;
}

/**  Offline (Preset-Editor) analysis: runs the full pipeline at full speed, returning one AudioFeatures snapshot per
 * 10 ms block.
 *
 * A local, never-started AudioAnalyzer instance (`az`) keeps this completely
 * independent of any live capture. Takes the path of a 16-bit PCM WAV file
 * and returns an empty timeline if it cannot be read (parameters and return
 * value documented on the declaration in AudioAnalyzer.h).
 **/
std::vector<AudioFeatures> AudioAnalyzer::analyzeSamples( const float *data, int frames, int channels, int sampleRate,
                                                          long long counted )
{
    std::vector<AudioFeatures> timeline;
    AudioAnalyzer              az; // never start()ed: pure DSP state
    az.m_running = true;           // processBlock guards check this
    if ( counted > 0 )
    {
        az.m_frame.time = static_cast<double>( counted ) / sampleRate;
        az.m_grid.startAt( counted, sampleRate );
    }
    const int chunk = 480;
    timeline.reserve( static_cast<size_t>( frames / chunk + 1 ) );
    for ( int at = 0; at < frames; at += chunk )
    {
        const int n = frames - at < chunk ? frames - at : chunk;
        az.ingest( data + static_cast<size_t>( at ) * channels, n, channels, sampleRate, false );
        timeline.push_back( az.getFeatures() );
    }
    return timeline;
}

void AudioAnalyzer::feedBlock( const float *data, int frames, int channels, int sampleRate )
{
    m_running = true; // processBlock guards check this; a never-started analyzer has no thread to stop
    ingest( data, frames, channels, sampleRate, false );
}

std::vector<AudioFeatures> AudioAnalyzer::analyzeWavToTimeline( const QString &path, unsigned int *sampleRate )
{
    std::vector<AudioFeatures> timeline;

    FILE *f = fopen( path.toLocal8Bit().constData(), "rb" );
    if ( !f )
    {
        fprintf( stderr, "TIMELINE: cannot open %s\n", qPrintable( path ) );
        return timeline;
    }

    char           id[5] = { 0 };
    unsigned int   sz = 0;
    unsigned short fmt_tag = 0, channels = 0, bits = 0;
    unsigned int   sample_rate = 48000;
    long           data_pos = 0;
    unsigned int   data_len = 0;
    fseek( f, 12, SEEK_SET );
    while ( fread( id, 1, 4, f ) == 4 && fread( &sz, 4, 1, f ) == 1 )
    {
        if ( strncmp( id, "fmt ", 4 ) == 0 )
        {
            unsigned char buf[16];
            fread( buf, 1, 16, f );
            fmt_tag = *reinterpret_cast<unsigned short *>( buf + 0 );
            channels = *reinterpret_cast<unsigned short *>( buf + 2 );
            sample_rate = *reinterpret_cast<unsigned int *>( buf + 4 );
            bits = *reinterpret_cast<unsigned short *>( buf + 14 );
            if ( sz > 16 )
                fseek( f, sz - 16, SEEK_CUR );
        }
        else if ( strncmp( id, "data", 4 ) == 0 )
        {
            data_pos = ftell( f );
            data_len = sz;
            break;
        }
        else
            fseek( f, sz, SEEK_CUR );
    }
    if ( fmt_tag != 1 || bits != 16 || channels < 1 || data_pos == 0 )
    {
        fprintf( stderr, "TIMELINE: unsupported WAV (PCM16 required)\n" );
        fclose( f );
        return timeline;
    }
    if ( sampleRate )
        *sampleRate = sample_rate;

    AudioAnalyzer az;    // never start()ed: pure DSP state
    az.m_running = true; // processBlock guards check this

    const int chunk = 480;
    short    *pcm = new short[chunk * channels];
    float    *conv = new float[chunk * channels];
    fseek( f, data_pos, SEEK_SET );
    unsigned int remain = data_len / ( channels * 2 );
    timeline.reserve( remain / chunk + 1 );
    while ( remain > 0 )
    {
        int n = ( remain < static_cast<unsigned int>( chunk ) ) ? static_cast<int>( remain ) : chunk;
        if ( fread( pcm, 2 * channels, n, f ) != static_cast<size_t>( n ) )
            break;
        for ( int i = 0; i < n * channels; ++i )
            conv[i] = pcm[i] / 32768.f;
        az.ingest( conv, n, channels, static_cast<int>( sample_rate ), false );
        timeline.push_back( az.getFeatures() );
        remain -= n;
    }
    delete[] pcm;
    delete[] conv;
    fclose( f );
    fprintf( stderr, "TIMELINE: %d blocks (%.1f s)\n", static_cast<int>( timeline.size() ),
             timeline.size() * static_cast<double>( chunk ) / ( sample_rate ? sample_rate : 48000u ) );
    return timeline;
}

#ifdef _WIN32
/** @class EndpointWatcher
 *
 * Windows' notifications about audio endpoints, passed on to the analyzer as requests.
 *
 * WASAPI reports a changed default device, and devices coming and going, only to a registered
 * IMMNotificationClient. The callbacks arrive on a system thread and must return quickly, so each one only sets a
 * request flag; the capture loop reconnects on its own thread.
 **/
class EndpointWatcher : public IMMNotificationClient
{
public:
    /**  A watcher for one analyzer.
     *
     * @param owner  The analyzer told about changes (outlives the registration). (in)
     **/
    explicit EndpointWatcher( AudioAnalyzer *owner )
        : m_owner( owner )
    {
    }
    /**  COM reference counting.
     *
     * @return
     *   The new count.
     **/
    ULONG STDMETHODCALLTYPE AddRef() override { return static_cast<ULONG>( InterlockedIncrement( &m_ref ) ); }
    /**  COM reference counting: the last release deletes the watcher.
     *
     * @return
     *   The new count.
     **/
    ULONG STDMETHODCALLTYPE Release() override
    {
        const LONG r = InterlockedDecrement( &m_ref );
        if ( r == 0 )
            delete this;
        return static_cast<ULONG>( r );
    }
    /**  COM interface query: IUnknown and IMMNotificationClient.
     *
     * @param riid  The interface asked for. (in)
     * @param ppv   Receives the interface or null. (out)
     *
     * @return
     *   S_OK or E_NOINTERFACE.
     **/
    HRESULT STDMETHODCALLTYPE QueryInterface( REFIID riid, void **ppv ) override
    {
        if ( riid == __uuidof( IUnknown ) || riid == __uuidof( IMMNotificationClient ) )
        {
            *ppv = static_cast<IMMNotificationClient *>( this );
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }
    /**  The default device of a flow and role changed: the console render default is what loopback captures.
     *
     * @param flow  Render or capture. (in)
     * @param role  Console, multimedia or communications. (in)
     *
     * @return
     *   S_OK.
     **/
    HRESULT STDMETHODCALLTYPE OnDefaultDeviceChanged( EDataFlow flow, ERole role, LPCWSTR ) override
    {
        if ( flow == eRender && role == eConsole )
            m_owner->defaultDeviceChanged();
        return S_OK;
    }
    /**  A device was added.
     *
     * @return
     *   S_OK.
     **/
    HRESULT STDMETHODCALLTYPE OnDeviceAdded( LPCWSTR ) override
    {
        m_owner->deviceListChanged();
        return S_OK;
    }
    /**  A device was removed.
     *
     * @return
     *   S_OK.
     **/
    HRESULT STDMETHODCALLTYPE OnDeviceRemoved( LPCWSTR ) override
    {
        m_owner->deviceListChanged();
        return S_OK;
    }
    /**  A device changed state (enabled, disabled, unplugged).
     *
     * @return
     *   S_OK.
     **/
    HRESULT STDMETHODCALLTYPE OnDeviceStateChanged( LPCWSTR, DWORD ) override
    {
        m_owner->deviceListChanged();
        return S_OK;
    }
    /**  A device property changed: of no interest here.
     *
     * @return
     *   S_OK.
     **/
    HRESULT STDMETHODCALLTYPE OnPropertyValueChanged( LPCWSTR, const PROPERTYKEY ) override { return S_OK; }

private:
    AudioAnalyzer *m_owner;   ///< The analyzer told about changes.
    LONG           m_ref = 1; ///< COM reference count.
    /** Only deleted through Release(). */
    virtual ~EndpointWatcher() = default;
    /** Not copyable (CGVR template: copy constructor and assignment are always declared). */
    EndpointWatcher( const EndpointWatcher & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    EndpointWatcher &operator=( const EndpointWatcher & ) = delete;
};
#endif

/**  QThread entry point: the WASAPI loopback capture loop (or, if M_OfflineWav is set, delegates to
 * analyzeWavOffline() and returns).
 *
 * Contains an outer reconnect loop: if the capture device is invalidated (the
 * user switches the default output, unplugs headphones, an HDMI display
 * sleeps, …), the per-device COM objects are released and the default (or
 * requested) endpoint is re-acquired, so audio reactivity recovers
 * automatically instead of dying.
 **/
void AudioAnalyzer::run()
{
    m_running = true;

    // Offline mode: analyze the given WAV deterministically, then finish.
    // NOTE: rand() is seeded further down, AFTER this early return -- offline
    // analysis is deliberately relied on elsewhere as a byte-for-byte
    // reproducible oracle (see processblock-fp-sensitivity), so this path
    // must keep processBlock()'s rand()-driven kaleidoscope-side rerolls at
    // their fixed default sequence.
    if ( !M_OfflineWav.isEmpty() )
    {
        analyzeWavOffline( M_OfflineWav );
        return;
    }

    // MSVC's rand()/srand() keep PER-THREAD state (verified empirically: a
    // background thread's rand() sequence is identical run after run unless
    // THAT thread calls srand() itself) -- main()'s srand() only seeds the
    // main/render thread. processBlock() rolls the kaleidoscope side-count
    // and a drop-gate coin flip via rand() and runs entirely on THIS thread,
    // so without its own seed those two picks would replay identically on
    // every launch even after main()'s fix.
    // KALEIDO_SEED pins the randomness to a fixed value.  Without it a
    // before/after comparison of two runs is worthless: the scenes roll their
    // parameters and seeds anew per run, and unchanged control scenes varied
    // by a factor of two in the measurement -- more than the effect that was
    // to be shown.  Meant for measurement runs only; not set in normal use,
    // which therefore stays seeded from the clock.
    {
        const char *seed_env = getenv( "KALEIDO_SEED" );
        srand( seed_env ? static_cast<unsigned>( strtoul( seed_env, nullptr, 10 ) )
                        : static_cast<unsigned>( std::chrono::high_resolution_clock::now()
                                                     .time_since_epoch()
                                                     .count() ) );
    }

#ifdef _WIN32
    // --- COM init for this thread ---
    HRESULT hr = CoInitializeEx( nullptr, COINIT_MULTITHREADED );
    if ( FAILED( hr ) )
    {
        m_running = false;
        return;
    }

    IMMDeviceEnumerator *p_enum = nullptr;
    hr = CoCreateInstance( __uuidof( MMDeviceEnumerator ), nullptr, CLSCTX_ALL,
                           __uuidof( IMMDeviceEnumerator ), reinterpret_cast<void **>( &p_enum ) );
    if ( FAILED( hr ) )
    {
        CoUninitialize();
        m_running = false;
        return;
    }

    // Temporary float conversion buffer (max 4096 frames × 8 channels), and the
    // silence a stopped player is fed as (see below).
    static float conv_buf[4096 * 8];
    static float silent_buf[4096 * 8] = {};

    // Told about a new default device and devices coming and going.
    EndpointWatcher *watcher = new EndpointWatcher( this );
    p_enum->RegisterEndpointNotificationCallback( watcher );

    // Outer reconnect loop.  If the capture device is invalidated (unplugged
    // headphones, an HDMI display going to sleep) or the default output moves
    // elsewhere (EndpointWatcher), the per-device objects are released and the
    // default -- or the chosen device, once it is back -- is re-acquired, so
    // audio reactivity recovers automatically instead of dying.
    while ( m_running )
    {
        IMMDevice           *p_device = nullptr;
        IAudioClient        *p_client = nullptr;
        IAudioCaptureClient *p_capture = nullptr;
        WAVEFORMATEX        *pwfx = nullptr;

        auto device_cleanup = [&]()
        {
            if ( p_capture )
            {
                p_capture->Release();
                p_capture = nullptr;
            }
            if ( p_client )
            {
                p_client->Stop();
                p_client->Release();
                p_client = nullptr;
            }
            if ( pwfx )
            {
                CoTaskMemFree( pwfx );
                pwfx = nullptr;
            }
            if ( p_device )
            {
                p_device->Release();
                p_device = nullptr;
            }
        };

        // Refresh the selectable-device list (cheap; keeps it current across
        // plug/unplug), and read the runtime selection.
        enumerateDevices( p_enum );
        QString req_id;
        bool    req_cap = false;
        bool    use_req = false;
        {
            QMutexLocker lk( &m_mutex );
            use_req = m_useReqDevice;
            req_id = m_reqDeviceId;
            req_cap = m_reqIsCapture;
        }
        m_deviceChangeReq = false;

        // The selected endpoint, or the default render endpoint (loopback) if none.
        // Loopback only applies to OUTPUT endpoints; an input device (mic/line-in)
        // is captured normally.
        bool       is_capture_endpoint = false;
        const bool try_req = use_req && !req_id.isEmpty() && !m_reqUnavailable;
        if ( try_req )
        {
            hr = p_enum->GetDevice( reinterpret_cast<LPCWSTR>( req_id.utf16() ), &p_device );
            is_capture_endpoint = req_cap;
        }
        else
        {
            hr = p_enum->GetDefaultAudioEndpoint( eRender, eConsole, &p_device );
            is_capture_endpoint = false;
        }
        m_onDefault = !try_req;
        if ( SUCCEEDED( hr ) )
            hr = p_device->Activate( __uuidof( IAudioClient ), CLSCTX_ALL, nullptr,
                                     reinterpret_cast<void **>( &p_client ) );
        if ( SUCCEEDED( hr ) )
            hr = p_client->GetMixFormat( &pwfx );
        if ( SUCCEEDED( hr ) )
        {
            REFERENCE_TIME buffer_duration = 200000; // 100ns units → 20 ms
            DWORD          stream_flags = is_capture_endpoint ? 0 : AUDCLNT_STREAMFLAGS_LOOPBACK;
            hr = p_client->Initialize( AUDCLNT_SHAREMODE_SHARED, stream_flags,
                                       buffer_duration, 0, pwfx, nullptr );
        }
        if ( SUCCEEDED( hr ) )
            hr = p_client->GetService( __uuidof( IAudioCaptureClient ), reinterpret_cast<void **>( &p_capture ) );
        if ( SUCCEEDED( hr ) )
            hr = p_client->Start();

        if ( FAILED( hr ) )
        {
            // Setup failed.  If a *selected* device failed, the default stands in
            // -- but the choice is kept: when the device list changes (it is
            // plugged in again) deviceListChanged() tries it once more.
            device_cleanup();
            if ( try_req )
            {
                m_reqUnavailable = true;
                continue; // straight to the default
            }
            msleep( 500 );
            continue;
        }

        // Publish the friendly name of what we're now capturing. Left EMPTY
        // for the default device on purpose -- a language-neutral sentinel
        // (this used to be the literal display string "Standard-Ausgabe
        // (Loopback)", which broke the moment that label became
        // translatable: drawAudioMenu()'s "is this the default entry"
        // check compared against it directly, so an English UI would never
        // have matched). currentDeviceName() has exactly one consumer
        // (GLwidget::drawAudioMenu()), which now checks isEmpty() instead.
        {
            QMutexLocker lk( &m_mutex );
            m_curDeviceName.clear();
            if ( try_req )
                for ( const AudioDevice &ad : m_devices )
                    if ( ad.id == req_id )
                    {
                        m_curDeviceName = ad.name;
                        break;
                    }
        }

        const int      sample_rate = pwfx->nSamplesPerSec;
        const int      num_channels = pwfx->nChannels;
        const unsigned speaker_mask =
            pwfx->wFormatTag == WAVE_FORMAT_EXTENSIBLE
                ? static_cast<unsigned>( reinterpret_cast<WAVEFORMATEXTENSIBLE *>( pwfx )->dwChannelMask )
                : 0u;
        // Detect IEEE float vs PCM16 format
        const bool is_float = ( pwfx->wFormatTag == WAVE_FORMAT_IEEE_FLOAT )
                              || ( pwfx->wFormatTag == WAVE_FORMAT_EXTENSIBLE
                                   && reinterpret_cast<WAVEFORMATEXTENSIBLE *>( pwfx )->SubFormat
                                          == KSDATAFORMAT_SUBTYPE_IEEE_FLOAT );

        bool device_lost = false;
        // When the next block of fed silence is due (see below); real packets push it on.
        auto silence_due = std::chrono::steady_clock::now() + std::chrono::milliseconds( 30 );
        while ( m_running && !device_lost )
        {
            if ( m_deviceChangeReq )
            {
                device_lost = true;
                break;
            } // runtime source switch

            UINT32 packet_size = 0;
            hr = p_capture->GetNextPacketSize( &packet_size );
            if ( FAILED( hr ) )
            {
                device_lost = true;
                break;
            } // e.g. AUDCLNT_E_DEVICE_INVALIDATED

            bool got_packet = false;
            while ( packet_size > 0 && m_running )
            {
                BYTE  *p_data = nullptr;
                UINT32 num_frames = 0;
                DWORD  flags = 0;

                hr = p_capture->GetBuffer( &p_data, &num_frames, &flags, nullptr, nullptr );
                if ( FAILED( hr ) )
                {
                    device_lost = true;
                    break;
                }

                const int frames_ok = std::min( static_cast<int>( num_frames ),
                                                4096 * 8 / std::max( 1, num_channels ) );
                if ( frames_ok > 0 )
                {
                    got_packet = true;
                    const int    total_samples = frames_ok * num_channels;
                    const float *src = nullptr;

                    // A paused player sends packets marked SILENT. They used to be skipped -- so the
                    // analysis froze on its last music block: the picture kept pulsing through the
                    // pause, the track-change detector (which waits for 0.6 s of silence) never armed,
                    // and a recording lost the pause. They are silence, and silence goes in.
                    if ( flags & AUDCLNT_BUFFERFLAGS_SILENT )
                        src = silent_buf;
                    else if ( is_float )
                    {
                        src = reinterpret_cast<const float *>( p_data );
                    }
                    else
                    {
                        // PCM 16-bit → float
                        const int16_t *pcm = reinterpret_cast<const int16_t *>( p_data );
                        for ( int i = 0; i < total_samples; ++i )
                            conv_buf[i] = pcm[i] / 32768.f;
                        src = conv_buf;
                    }

                    // The input stage: safe samples, stereo, a sane rate -- then the analysis and the recording.
                    ingest( src, frames_ok, num_channels, sample_rate, true, speaker_mask );
                }

                p_capture->ReleaseBuffer( num_frames );
                hr = p_capture->GetNextPacketSize( &packet_size );
                if ( FAILED( hr ) )
                {
                    device_lost = true;
                    break;
                }
            }

            // Nothing playing at all: with no render stream WASAPI delivers no
            // packets, not even silent ones. After 30 ms without any, the silence
            // the speakers are making is fed in, one 10-ms block per 10 ms of wall
            // time, so the features fall to rest and a restart counts as a new
            // track. A stall does not catch up (at most 20 blocks at once).
            {
                const auto now = std::chrono::steady_clock::now();
                if ( got_packet )
                    silence_due = now + std::chrono::milliseconds( 30 );
                else if ( now >= silence_due )
                {
                    const int block = std::max( 1, sample_rate / 100 );
                    int       fed = 0;
                    while ( silence_due <= now && fed < 20 && block * num_channels <= 4096 * 8 )
                    {
                        ingest( silent_buf, block, num_channels, sample_rate, true, speaker_mask );
                        silence_due += std::chrono::milliseconds( 10 );
                        ++fed;
                    }
                    if ( silence_due <= now )
                        silence_due = now + std::chrono::milliseconds( 10 );
                }
            }

            if ( m_wavFile && !m_recReq )
                recClose(); // finalise the WAV when stopped

            msleep( 10 ); // poll every 10 ms
        }

        if ( m_wavFile )
            recClose(); // finalise if recording when the device drops / app stops
        device_cleanup();
        if ( device_lost && m_running )
            msleep( 300 ); // brief pause before attempting to reconnect
    }

    if ( p_enum )
    {
        p_enum->UnregisterEndpointNotificationCallback( watcher );
        p_enum->Release();
    }
    watcher->Release();
    CoUninitialize();
#elif defined( KALEIDO_HAVE_PULSE )
    // --- PulseAudio monitor capture ---------------------------------------
    // The counterpart to WASAPI loopback is recording the default sink's
    // MONITOR source: what the speakers are playing, not what a microphone
    // hears. PulseAudio resolves "@DEFAULT_MONITOR@" to it, and PipeWire's
    // pulse server answers to the same name, so one path covers both.
    //
    // Block size is not free to choose: every smoothing constant downstream is
    // tuned PER BLOCK, not per second (see processBlock), so 480 frames at
    // 48 kHz reproduces the same ~10 ms cadence WASAPI delivers and the offline
    // WAV path feeds. Getting this wrong would retune the whole analyser.
    const int    kRate = 48000, kCh = 2, kFrames = 480;
    static float pulseBuf[kFrames * kCh];

    pa_sample_spec ss;
    ss.format = PA_SAMPLE_FLOAT32NE;
    ss.rate = kRate;
    ss.channels = kCh;

    pa_buffer_attr attr;
    memset( &attr, 0xFF, sizeof( attr ) ); // 0xFF.. = -1 = server default
    attr.fragsize = kFrames * kCh * sizeof( float );
    attr.maxlength = attr.fragsize * 4;

    // Another source than the default sink's monitor -- the monitor of a second output, a line input; `pactl list
    // short sources` names them -- is chosen with PULSE_SOURCE, libpulse's own convention: it applies when the
    // stream names no device, so then none is named.  (Moving the stream in pavucontrol works too, for the session.)
    const char *pulse_source = getenv( "PULSE_SOURCE" );
    const bool  named_source = pulse_source && *pulse_source;

    // Outer reconnect loop, with the same intent as the WASAPI one: a server
    // restart or a change of default sink must not kill audio reactivity for
    // the rest of the session.
    while ( m_running )
    {
        int        err = 0;
        pa_simple *rec = pa_simple_new( nullptr, "Kaleidoscope", PA_STREAM_RECORD,
                                        named_source ? nullptr : "@DEFAULT_MONITOR@", "loopback",
                                        &ss, nullptr, &attr, &err );
        if ( !rec )
        {
            fprintf( stderr, "AUDIO: no monitor source (%s); retrying\n", pa_strerror( err ) );
            msleep( 1000 );
            continue;
        }
        fprintf( stderr, "AUDIO: capturing %s, %d Hz, %d ch\n",
                 named_source ? pulse_source : "@DEFAULT_MONITOR@", kRate, kCh );

        while ( m_running )
        {
            // Blocking read, but a monitor source always delivers -- silence is
            // still samples -- so this returns about every 10 ms and stop()
            // stays responsive without a poll.
            if ( pa_simple_read( rec, pulseBuf, sizeof( pulseBuf ), &err ) < 0 )
            {
                fprintf( stderr, "AUDIO: capture dropped (%s)\n", pa_strerror( err ) );
                break; // fall out and reopen
            }
            ingest( pulseBuf, kFrames, kCh, kRate, true ); // the same input stage as WASAPI, recording included
        }

        if ( m_wavFile )
            recClose();
        pa_simple_free( rec );
        if ( m_running )
            msleep( 300 );
    }
#else
    // No loopback backend on this platform (macOS without PulseAudio: CoreAudio
    // cannot tap system output at all without a virtual device such as
    // BlackHole). Offline analysis (-w / -x) is unaffected and still exact.
    fprintf( stderr, "AUDIO: no loopback capture backend on this platform;\n"
                     " the visuals run untriggered. Use -w <file.wav> for audio.\n" );
    while ( m_running )
        msleep( 200 );
#endif
}

void AudioAnalyzer::beginSong()
{
    m_frame.newSong = true;
    m_grid.newSong();
    m_levels.newSong();
    m_sections.newSong();
    m_groove.newSong();
    m_phrase.newSong();
    m_layers.newSong();
    m_songs.newSong();
}

void AudioAnalyzer::keepReplay( const AudioFrame &frame )
{
    // ---- Instant-replay ring: keep the last ~32 s of PCM (stereo s16) ----
    QMutexLocker rl( &m_replayMx );
    if ( m_replayRing.empty() || m_replayRate != frame.sampleRate )
    {
        m_replayRate = frame.sampleRate;
        m_replayRing.assign( static_cast<size_t>( frame.sampleRate ) * 2 * ReplaySeconds, 0 );
        m_replayPos = m_replayCount = 0;
    }
    const size_t       cap = m_replayRing.size();
    size_t             pos = m_replayPos;
    const float *const data = frame.data;
    const int          frames = frame.frames, channels = frame.channels;
    for ( int i = 0; i < frames; ++i )
    {
        float l = data[i * channels];
        float r = ( channels > 1 ) ? data[i * channels + 1] : l;
        m_replayRing[pos] = static_cast<short>( std::max( -1.f, std::min( 1.f, l ) ) * 32000.f );
        m_replayRing[pos + 1] = static_cast<short>( std::max( -1.f, std::min( 1.f, r ) ) * 32000.f );
        pos += 2;
        if ( pos >= cap ) // always even, as cap is: the same as % cap, without a division per sample
            pos = 0;
    }
    m_replayPos = pos;
    m_replayCount = std::min( m_replayCount + static_cast<size_t>( frame.frames ),
                              static_cast<size_t>( frame.sampleRate ) * ReplaySeconds );
}

void AudioAnalyzer::processBlock( const float *data, int numFrames,
                                  int numChannels, int sampleRate )
{
    AudioFrame &frame = m_frame;
    frame.begin( data, numFrames, numChannels, sampleRate );
    if ( m_newSongRequested.exchange( false ) )
        beginSong();
    keepReplay( frame );

    // The stages.  Each works with what the ones before it have left in the frame -- and in a dozen places with what
    // a later one left there in the last block (they say so where they read it): the order is part of the result.
    m_levels.process( frame );
    m_beats.process( frame );
    if ( frame.out.trackChange )
        beginSong();
    m_grid.process( frame, M_TempoTrace );
    m_mood.process( frame );
    m_spectrum.process( frame );
    m_hits.process( frame, M_DrumTrace );
    m_sections.process( frame, M_SectionTrace );
    m_harmony.process( frame );
    m_gate.process( frame );
    if ( m_drops.process( frame, wantsNewBuildUp(), M_BuildUpTrace ) )
        m_sections.holdOff();

    followClock( frame.out );
    listen( frame );
    m_songs.process( frame );

    QMutexLocker lk( &m_mutex );
    m_features = frame.out;
    // The latency setting below zero (setFeatureDelay()): this block's result goes into the ring the reader takes
    // the delayed one from.  Without a delay the ring keeps nothing and getFeatures() reads m_features as before.
    m_delay.push( m_features, sampleRate > 0 ? static_cast<double>( numFrames ) / sampleRate : 0.0 );
}

void AudioAnalyzer::listen( AudioFrame &frame )
{
    m_groove.process( frame );
    m_phrase.process( frame, m_groove );
    m_layers.process( frame );
    m_bass.process( frame );
    m_melody.process( frame );
    m_stereo.process( frame );
    m_wave.process( frame );
}

bool AudioAnalyzer::wantsNewBuildUp() const
{
    if ( !m_buildUpEnv && m_followPresetBuildUp.load() )
        return M_PresetBuildUpNew.load();
    return !m_oldBuildUp;
}

void AudioAnalyzer::followClock( AudioFeatures &out )
{
    // Manual TAP tempo (key 't'): override tempo + phase while active.  The
    // host's beat-phase PLL then locks onto the tapped grid; the raised
    // rhythmStrength floor engages the tempo-locked pulse and 4-beat fades.
    int    tap_iv = m_tapIntervalMs.load();
    qint64 until = m_tapUntilMs.load();
    if ( tap_iv > 0 && m_tapClock.elapsed() < until )
    {
        float bpm = 60000.f / static_cast<float>( tap_iv );
        out.estimatedBPM = std::max( 0.f, std::min( ( bpm - 40.f ) / 160.f, 1.f ) );
        double ph = static_cast<double>( m_tapClock.elapsed() - m_tapAnchorMs.load() )
                    / static_cast<double>( tap_iv );
        out.beatPhase = static_cast<float>( ph - std::floor( ph ) );
        out.rhythmStrength = std::max( out.rhythmStrength, 0.85f );
    }
    else
    {
        // An external clock (externalBeat()): the same, for as long as its beats keep coming.
        const int  ext_iv = m_extIntervalMs.load();
        const bool ext_on = ext_iv > 0 && m_tapClock.elapsed() < m_extUntilMs.load();
        if ( ext_on )
        {
            const float bpm = 60000.f / static_cast<float>( ext_iv );
            out.estimatedBPM = std::max( 0.f, std::min( ( bpm - 40.f ) / 160.f, 1.f ) );
            if ( m_extPhase.load() )
            {
                const double ph = static_cast<double>( m_tapClock.elapsed() - m_extAnchorMs.load() )
                                  / static_cast<double>( ext_iv );
                out.beatPhase = static_cast<float>( ph - std::floor( ph ) );
            }
            out.rhythmStrength = std::max( out.rhythmStrength, 0.85f );
        }
        if ( m_extWasOn && !ext_on )
            fprintf( stderr, "CLOCK: the external beats stopped -- the analysis keeps the time again\n" );
        m_extWasOn = ext_on;
    }
}
