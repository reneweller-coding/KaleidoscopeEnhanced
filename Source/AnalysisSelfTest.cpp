/*****************************************************************************\
 *                              AnalysisSelfTest
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the analysis' self test (AnalysisSelfTest.h).
 *
 *  @author René Weller
 */

#include "AnalysisSelfTest.h"
#include "AudioAnalyzer.h"
#include "AudioConditioner.h"
#include "LoopClock.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <numeric>
#include <vector>

namespace
{

/** Sample rate of the made-up music, in Hz. */
constexpr int Rate = 48000;
/** A full turn, in radians. */
constexpr double TwoPi = 6.283185307179586;

/**  Kicks on every beat: a decaying low sine with a click, over a quiet tone.
 *
 * @param bpm      Tempo. (in)
 * @param seconds  Length in seconds. (in)
 *
 * @return
 *   Mono samples at #Rate.
 **/
std::vector<float> steadyKicks( double bpm, double seconds )
{
    std::vector<float> pcm( static_cast<size_t>( Rate * seconds ) );
    const double       beat = 60.0 / bpm;
    for ( size_t i = 0; i < pcm.size(); ++i )
    {
        const double t = static_cast<double>( i ) / Rate, since = std::fmod( t, beat );
        double       v = 0.12 * std::sin( TwoPi * 660.0 * t );
        v += 0.8 * std::exp( -since * 18.0 ) * std::sin( TwoPi * 55.0 * since );
        if ( since < 0.004 )
            v += 0.5 * ( ( ( i * 2654435761u ) >> 16 ) % 2000 / 1000.0 - 1.0 );
        pcm[i] = static_cast<float>( v );
    }
    return pcm;
}

/**  A show runs for days (25.12.2026): kicks, tempo and beat must read the same after hours as in the first minute.
 *
 * The analyser counted its sample frames in a float.  From 2^29 frames on (3.1 h at 48 kHz) a block of 480 counted as
 * 512, so every interval between two kicks read 6.7 % too long and the kicks' tempo too slow; from 2^33 on (49.7 h) the
 * count stood still, every interval read 0, and the kicks had no tempo at all.
 *
 * @param check  Counts and prints the outcomes. (in)
 **/
void hoursChecks( CheckFn check )
{
    printf( "\nthe analyser after hours of a show (BeatGrid, TempoTracker)\n" );
    const std::vector<float> pcm = steadyKicks( 128.0, 20.0 );
    const int                frames = static_cast<int>( pcm.size() );
    const auto               first = AudioAnalyzer::analyzeSamples( pcm.data(), frames, 1, Rate );
    for ( const int hours : { 4, 60 } )
    {
        const long long counted = static_cast<long long>( hours ) * 3600 * Rate;
        const auto      late = AudioAnalyzer::analyzeSamples( pcm.data(), frames, 1, Rate, counted );
        size_t          differ = first.size() == late.size() ? 0 : 1;
        for ( size_t i = 0; i < first.size() && i < late.size(); ++i )
        {
            const AudioFeatures &a = first[i], &b = late[i];
            float                turn = a.beatPhase - b.beatPhase;
            turn -= std::round( turn );
            differ += a.tempoKick != b.tempoKick || a.tempoKickExplained != b.tempoKickExplained
                      || a.rhythmStrength != b.rhythmStrength || a.estimatedBPM != b.estimatedBPM
                      || std::fabs( turn ) > 1e-4f;
        }
        char what[96], detail[128];
        snprintf( what, sizeof( what ),
                  "after %d hours the kicks, the tempo and the beat are those of the first minute", hours );
        snprintf( detail, sizeof( detail ), "%zu of %zu blocks differ, the kicks read %.1f BPM, at the start %.1f",
                  differ, first.size(), late.back().tempoKick, first.back().tempoKick );
        check( differ == 0 && first.back().tempoKick > 126.f && first.back().tempoKick < 130.f, what, detail );
    }

    // The phrase counts its beats from the last drop (AudioConditioner): ten hours without one must not bend it.  In
    // a float the beats of a step are rounded ever coarser; these ten hours came out 6.6 s wrong.
    {
        AudioConditioner          cond;
        AudioConditioner::Context ctx;
        AudioFeatures             in, out; // steady music at 120 BPM: a phrase is 16 s
        in.estimatedBPM = 0.5f;
        in.musicPresence = 1.f;
        const float dt = 0.1f;
        for ( int i = 0; i < 100; ++i ) // the music gate opens
            out = cond.update( in, dt, ctx );
        const double start = out.phraseSecsLeft;
        const int    steps = 10 * 3600 * 10 + 37;
        for ( int i = 0; i < steps; ++i )
            out = cond.update( in, dt, ctx );
        double off = start - steps * 0.1 - out.phraseSecsLeft;
        off -= 16.0 * std::round( off / 16.0 );
        char detail[64];
        snprintf( detail, sizeof( detail ), "%.3f s off", off );
        check( std::fabs( off ) < 0.05, "after ten hours without a drop the phrase still ends when it should", detail );
    }
}

/** A hit of the made-up drums. */
struct HitS
{
    double at = 0.0; ///< Seconds.
    int    drum = 0; ///< 0 kick, 1 snare, 2 hat.
};

/**  Noise that is the same in every run.
 *
 * @param i  Which value. (in)
 *
 * @return
 *   -1..1.
 **/
double noise( size_t i )
{
    unsigned int x = static_cast<unsigned int>( i ) * 2654435761u;
    x ^= x >> 15;
    x *= 2246822519u;
    x ^= x >> 13;
    return ( x % 20001u ) / 10000.0 - 1.0;
}

/**  A kick (a low sine that sinks), a snare (noise around 1 kHz with a body) and a hat (noise without its lows), over a
 * quiet chord.
 *
 * @param hits     What is played, in the order of time. (in)
 * @param seconds  Length in seconds. (in)
 *
 * @return
 *   Mono samples at #Rate.
 **/
std::vector<float> drums( const std::vector<HitS> &hits, double seconds )
{
    std::vector<float> pcm( static_cast<size_t>( Rate * seconds ) );
    for ( size_t i = 0; i < pcm.size(); ++i )
    {
        const double t = static_cast<double>( i ) / Rate;
        pcm[i] = static_cast<float>( 0.02 * ( std::sin( TwoPi * 220.0 * t ) + std::sin( TwoPi * 277.2 * t ) ) );
    }
    for ( const HitS &h : hits )
    {
        double low = 0.0, band = 0.0; // the filters of the noise
        for ( size_t i = static_cast<size_t>( h.at * Rate ), k = 0; k < Rate / 4 && i < pcm.size(); ++i, ++k )
        {
            const double t = static_cast<double>( k ) / Rate, n = noise( i );
            low += 0.35 * ( n - low );
            band += 0.06 * ( low - band );
            const double sound[] = {
                0.8 * std::exp( -t * 20.0 ) * std::sin( TwoPi * ( 50.0 * t + 1.6 * ( 1.0 - std::exp( -t * 40.0 ) ) ) ),
                0.5 * std::exp( -t * 25.0 ) * ( ( low - band ) + 0.4 * std::sin( TwoPi * 330.0 * t ) ),
                0.25 * std::exp( -t * 60.0 ) * ( n - low ) };
            pcm[i] += static_cast<float>( sound[h.drum] );
        }
    }
    return pcm;
}

/**  Words spoken to a beat: a buzz at a voice's pitch through two resonances that swells and sinks, with pauses.  As
 * from a mouth no two are equally loud, long and exact (up to 20 ms); the gate has always taken words that repeat like
 * a machine for music.
 *
 * @param step     Seconds from word to word. (in)
 * @param seconds  Length in seconds. (in)
 *
 * @return
 *   Mono samples at #Rate.
 **/
std::vector<float> wordsToABeat( double step, double seconds )
{
    // The four words' pitch, length and first two formants; the last one is short.
    static constexpr double Word[4][4] = { { 118.0, 0.26, 640.0, 1200.0 },
                                           { 131.0, 0.20, 400.0, 1900.0 },
                                           { 112.0, 0.30, 520.0, 900.0 },
                                           { 104.0, 0.14, 310.0, 2200.0 } };
    std::vector<float>      pcm( static_cast<size_t>( Rate * seconds ) );
    double                  turn = 0.0, state[2][2] = {};
    for ( size_t i = 0; i < pcm.size(); ++i )
    {
        const double t = static_cast<double>( i ) / Rate;
        const size_t n = static_cast<size_t>( t / step );
        const auto  &w = Word[n % 4];
        const double since = std::fmod( t, step ) - 0.02 * ( 1.0 + noise( 3 * n ) ),
                     length = w[1] * ( 1.0 + 0.3 * noise( 3 * n + 1 ) );
        const double open = since > 0.0 && since < length ? std::sin( 0.5 * TwoPi * since / length ) : 0.0;
        turn += w[0] * ( 1.0 - 0.25 * since ) / Rate;
        double v = 0.0;
        for ( int f = 0; f < 2; ++f ) // a resonance of each formant, 90 Hz wide, on the pulses of the voice
        {
            const double r = std::exp( -0.5 * TwoPi * 90.0 / Rate );
            const double pulse = 1.0 - 2.0 * ( turn - std::floor( turn ) );
            const double y = pulse + 2.0 * r * std::cos( TwoPi * w[2 + f] / Rate ) * state[f][0] - r * r * state[f][1];
            state[f][1] = state[f][0];
            state[f][0] = y;
            v += y * ( 1.0 - r ) * ( f ? 0.5 : 1.0 );
        }
        pcm[i] = static_cast<float>( 0.25 * ( 0.65 + 0.35 * noise( 3 * n + 2 ) ) * open * open * v
                                     + 0.0005 * noise( i ) );
    }
    return pcm;
}

/**  Music or speech (SpeechGate): drums alone are music, words spoken to a beat are not.
 *
 * @param check  Counts and prints the outcomes. (in)
 **/
void speechChecks( CheckFn check )
{
    printf( "\nmusic or speech (SpeechGate)\n" );
    struct Heard
    {
        float least = 1.f, most = 0.f; ///< The gate's lowest and highest value once ten seconds have been heard.
        float sure = 0.f;              ///< The pattern's confidence at the end.
    };
    const auto hear = []( const std::vector<float> &pcm )
    {
        const auto heard = AudioAnalyzer::analyzeSamples( pcm.data(), static_cast<int>( pcm.size() ), 1, Rate );
        Heard      h;
        for ( size_t i = 1000; i < heard.size(); ++i )
        {
            h.least = std::min( h.least, heard[i].musicPresence );
            h.most = std::max( h.most, heard[i].musicPresence );
        }
        h.sure = heard.back().grooveConf;
        return h;
    };
    const auto strokes = []( const char *const( &pattern )[3], double bpm )
    {
        std::vector<HitS> hits;
        for ( int j = 0; j * 15.0 / bpm < 23.5; ++j )
            for ( int d = 0; d < 3; ++d )
                if ( pattern[d][j % 16] == 'x' )
                    hits.push_back( { j * 15.0 / bpm, d } );
        std::vector<float> pcm = drums( hits, 24.0 );
        for ( size_t i = 0; i < pcm.size(); ++i ) // (without the chord that drums() lays under them)
        {
            const double t = static_cast<double>( i ) / Rate;
            pcm[i] -= static_cast<float>( 0.02 * ( std::sin( TwoPi * 220.0 * t ) + std::sin( TwoPi * 277.2 * t ) ) );
        }
        return pcm;
    };
    char  detail[96];
    Heard h = hear( strokes( { "x......x..x.....", "....x.......x...", "x.x.x.x.x.x.x.x." }, 124.0 ) );
    snprintf( detail, sizeof( detail ), "at least %.2f after ten seconds", h.least );
    check( h.least > 0.6f, "kick, snare and hats alone are music", detail );
    h = hear( strokes( { "................", "x..x..x...x.x...", "................" }, 100.0 ) );
    snprintf( detail, sizeof( detail ), "at least %.2f", h.least );
    check( h.least > 0.45f, "and so are strokes without a kick, in the voice's own range", detail );
    h = hear( wordsToABeat( 0.45, 24.0 ) );
    snprintf( detail, sizeof( detail ), "at most %.2f, the pattern's confidence %.2f", h.most, h.sure );
    // (Their own repeating may lift them for a moment; taken for strokes they would stand at 0.5 and more.)
    check( h.most < 0.45f && h.sure > 0.7f, "words spoken to a beat are speech, however sure their pattern", detail );
}

/**  The clocks that shaders get (LoopClock.h): starting over may not show, and before that nothing may change.
 *
 * @param check  Counts and prints the outcomes. (in)
 **/
void loopChecks( CheckFn check )
{
    printf( "\nclocks that start over (LoopClock)\n" );
    bool   same = true;
    double off = 0.0;
    for ( double t = 0.0; t < 6000.0; t += 7.3 )
        same = same && loopClock( t ) == static_cast<float>( t )
               && loopDrift( 0.05 * t, 1000.0 ) == static_cast<float>( 0.05 * t );
    // The slowest and the fastest rates in use, three days long, against the sine in double.
    for ( double t = 1.0; t < 3.0 * 86400.0; t += 977.7 )
        for ( const double rate : { 0.029, 0.37, 0.715, 1.0, 5.1 } )
            off = std::max(
                off, std::fabs( std::sin( rate * static_cast<double>( loopClock( t ) ) ) - std::sin( rate * t ) ) );
    char detail[64];
    snprintf( detail, sizeof( detail ), "%.4f off at most", off );
    check( same, "for the first hour and a half they are the plain clock", "bit for bit" );
    check( off < 0.002, "after three days what turns with them stands where it should", detail );
}

/**  The pattern of the bar (GrooveTracker, AudioConditioner's Groove): what it learns, that the ramps arrive with the
 * hits, that a fill is told and a drone has none.
 *
 * @param check  Counts and prints the outcomes. (in)
 **/
void grooveChecks( CheckFn check )
{
    printf( "\nthe pattern of the bar (GrooveTracker)\n" );
    static constexpr int     Places = AudioFeatures::GroovePlaces, Bars = 14;
    static constexpr double  Bpm = 124.0, Step = 15.0 / Bpm, Bar = 16.0 * Step, Fps = 60.0;
    static const char *const Pattern[3] = { "x......x..x.....", "....x.......x...", "x.x.x.x.x.x.x.x." };
    std::vector<HitS>        hits;
    const auto               bars = [&hits]( int from, int to )
    {
        for ( int j = from * Places; j < to * Places; ++j )
            for ( int d = 0; d < 3; ++d )
                if ( Pattern[d][j % Places] == 'x' )
                    hits.push_back( { j * Step, d } );
    };
    // Fourteen bars, one of snares only, three as before, silence.
    bars( 0, Bars );
    for ( int j = 0; j < Places; ++j )
        hits.push_back( { Bars * Bar + j * Step, 1 } );
    bars( Bars + 1, Bars + 4 );
    const std::vector<float> pcm = drums( hits, ( Bars + 4 ) * Bar );
    std::vector<float>       all = pcm;
    all.resize( all.size() + 4 * Rate, 0.f );
    const auto heard = AudioAnalyzer::analyzeSamples( all.data(), static_cast<int>( all.size() ), 1, Rate );

    AudioConditioner           cond;
    AudioConditioner::Context  ctx;
    std::vector<AudioFeatures> seen;
    float                      steepest = 0.f;
    for ( int i = 0;; ++i )
    {
        const size_t block = static_cast<size_t>( i / Fps * 100.0 );
        if ( block >= heard.size() )
            break;
        seen.push_back( cond.update( heard[block], static_cast<float>( 1.0 / Fps ), ctx ) );
        for ( int d = 0; d < 3 && i > 0; ++d )
            steepest = std::max( steepest, std::fabs( seen[i].grooveRamp[d] - seen[i - 1].grooveRamp[d] ) );
    }
    const auto at = [&seen]( double t ) -> const AudioFeatures &
    { return seen[std::min( static_cast<size_t>( t * Fps + 0.5 ), seen.size() - 1 )]; };
    char detail[192];

    // The pattern as it was played, place 0 on whichever beat it lies.
    const AudioFeatures &known = at( Bars * Bar - 0.1 );
    float                worst = 1.f;
    int                  turn = 0;
    for ( int r = 0; r < Places; r += 4 )
    {
        float far = 0.f;
        for ( int j = 0; j < Places; ++j )
            for ( int d = 0; d < 3; ++d )
                far = std::max( far, std::fabs( known.groove[( j + r ) % Places][d] - ( Pattern[d][j] == 'x' ) ) );
        if ( far < worst )
        {
            worst = far;
            turn = r;
        }
    }
    const float place = known.grooveBar * Places - static_cast<float>( turn );
    snprintf( detail, sizeof( detail ), "%.2f BPM, no place further off than %.2f, confidence %.2f, the bar at %.1f",
              known.grooveBpm, worst, known.grooveConf, place - Places * std::floor( place / Places ) );
    check( std::fabs( known.grooveBpm - Bpm ) < 0.3 && worst < 0.5f && known.grooveConf > 0.8f
               && std::fabs( place - Places * std::floor( place / Places ) - 15.2f ) < 0.6f,
           "a bar of kick, snare and hats is learnt as it is played", detail );
    snprintf( detail, sizeof( detail ), "density %.2f of 0.56, syncopation %.2f of 0.45, swing %.2f of 0",
              known.grooveDensity, known.grooveSyncopation, known.grooveSwing );
    check( std::fabs( known.grooveDensity - 0.5625f ) < 0.08f && std::fabs( known.grooveSyncopation - 0.4545f ) < 0.08f
               && known.grooveSwing < 0.15f,
           "how dense, syncopated and straight it is", detail );

    // The ramps: at every hit of the last four bars before the fill at their height, and nowhere else.
    float low = 1.f, late = 0.f;
    int   tops = 0, played = 0;
    for ( int d = 0; d < 3; ++d )
        for ( size_t i = static_cast<size_t>( ( Bars - 4 ) * Bar * Fps ); i < Bars * Bar * Fps; ++i )
        {
            const float a = seen[i - 1].grooveRamp[d], b = seen[i].grooveRamp[d], c = seen[i + 1].grooveRamp[d];
            tops += b > a && b >= c && b > 0.5f;
        }
    for ( const HitS &h : hits )
        if ( h.at > ( Bars - 4 ) * Bar - 0.01 && h.at < Bars * Bar - 0.01 )
        {
            size_t best = static_cast<size_t>( h.at * Fps + 0.5 );
            for ( size_t i = best - 4; i <= best + 4; ++i )
                if ( seen[i].grooveRamp[h.drum] > seen[best].grooveRamp[h.drum] )
                    best = i;
            low = std::min( low, seen[best].grooveRamp[h.drum] );
            late = std::max( late, std::fabs( static_cast<float>( best / Fps - h.at ) ) );
            ++played;
        }
    snprintf( detail, sizeof( detail ),
              "%d ramps for %d hits, the lowest %.2f, the furthest off %.0f ms, %.1f a second", tops, played, low,
              1000.f * late, steepest * Fps );
    check( std::abs( tops - played ) <= 3 && low > 0.85f && late < 0.034f && steepest * Fps < 11.6f,
           "the ramps to the next hits arrive with them", detail );

    // The bar of snares: departed while it lasts, and at rest before it and two bars later.
    float before = 0.f, fill = 0.f;
    for ( double t = ( Bars - 4 ) * Bar; t < Bars * Bar; t += 1.0 / Fps )
        before = std::max( before, at( t ).grooveDepart );
    for ( double t = Bars * Bar; t < ( Bars + 1.2 ) * Bar; t += 1.0 / Fps )
        fill = std::max( fill, at( t ).grooveDepart );
    const float after = at( ( Bars + 3.5 ) * Bar ).grooveDepart;
    snprintf( detail, sizeof( detail ), "%.2f before, %.2f in it, %.2f two bars later", before, fill, after );
    check( before < 0.1f && fill > 0.7f && after < 0.1f, "a bar of snares is told as a departure", detail );

    // Silence, and a drone with wind: nothing is due.
    const AudioFeatures &rest = seen.back();
    float                left = 0.f;
    for ( int d = 0; d < 3; ++d )
        left = std::max( { left, rest.grooveRamp[d], rest.grooveSure[d], rest.groove[0][d], rest.groove[4][d] } );
    std::vector<float> drone( static_cast<size_t>( Rate * 24.0 ) );
    double             wind = 0.0;
    for ( size_t i = 0; i < drone.size(); ++i )
    {
        const double t = static_cast<double>( i ) / Rate;
        wind += 0.05 * ( noise( i ) - wind );
        drone[i] = static_cast<float>( 0.2 * std::sin( TwoPi * 82.4 * t ) + 0.15 * std::sin( TwoPi * 123.6 * t )
                                       + 0.1 * std::sin( TwoPi * 331.0 * t ) * ( 1.0 + std::sin( TwoPi * 0.13 * t ) )
                                       + 0.3 * wind * ( 1.0 + 0.7 * std::sin( TwoPi * 0.21 * t ) ) );
    }
    AudioConditioner calm;
    float            most = 0.f, sure = 0.f;
    for ( AudioFeatures &a : AudioAnalyzer::analyzeSamples( drone.data(), static_cast<int>( drone.size() ), 1, Rate ) )
    {
        a.musicPresence = 1.f;
        const AudioFeatures f = calm.update( a, 0.01f, ctx );
        for ( int d = 0; d < 3; ++d )
            most = std::max( most, f.grooveRamp[d] );
        sure = std::max( sure, f.grooveConf );
    }
    snprintf( detail, sizeof( detail ),
              "%.2f after four seconds of silence; a drone's ramps reach %.2f, its confidence %.2f", left, most, sure );
    check( left < 0.05f && most < 0.05f && sure < 0.4f, "silence and a drone have no pattern", detail );

    // Triplets.
    std::vector<HitS> swung;
    for ( int j = 0; j < 28; ++j )
    {
        swung.push_back( { 2.0 * j * 30.0 / Bpm, j % 2 } );
        swung.push_back( { 2.0 * j * 30.0 / Bpm, 2 } );
        swung.push_back( { ( 2.0 * j + 4.0 / 3.0 ) * 30.0 / Bpm, 2 } );
    }
    const std::vector<float> three = drums( swung, 28.0 * 60.0 / Bpm );
    const float              swing =
        AudioAnalyzer::analyzeSamples( three.data(), static_cast<int>( three.size() ), 1, Rate ).back().grooveSwing;
    snprintf( detail, sizeof( detail ), "%.2f of 1", swing );
    check( swing > 0.8f, "hats in triplets swing", detail );
}

/**  The phrase finds its place (PhraseFinder): a piece that begins in the middle of its eight bars.
 *
 * Kick, snare and hats, a chord every two bars, and with every phrase a voice that comes or goes.  The clock that was
 * there before counts from the first beat it hears; this one has to find out, and the bar with it.
 *
 * @param check  Counts and prints the outcomes. (in)
 **/
void phraseChecks( CheckFn check )
{
    printf( "\nthe phrase finds its place (PhraseFinder)\n" );
    static constexpr double  Bpm = 128.0, Beat = 60.0 / Bpm;
    static constexpr int     Before = 13, Beats = Before + 4 * 32; // it begins three bars and a beat before a phrase
    static const char *const Pattern[3] = { "x......x..x.....", "....x.......x...", "x.x.x.x.x.x.x.x." };
    static const double      Chord[4][3] = {
        { 220.0, 261.6, 329.6 }, { 174.6, 220.0, 261.6 }, { 196.0, 261.6, 329.6 }, { 196.0, 246.9, 293.7 } };
    std::vector<HitS> hits;
    for ( int j = 0; j < 4 * Beats; ++j )
        for ( int d = 0; d < 3; ++d )
            if ( Pattern[d][( j - 4 * Before + 64 * 16 ) % 16] == 'x' )
                hits.push_back( { j * Beat / 4.0, d } );
    std::vector<float> pcm = drums( hits, Beats * Beat );
    for ( size_t i = 0; i < pcm.size(); ++i )
    {
        const double t = static_cast<double>( i ) / Rate;
        const int    beat = static_cast<int>( t / Beat ) - Before + 32; // 0: a phrase begins
        double       v = 0.0;
        for ( const double hz : Chord[( beat / 8 ) % 4] )
            v += 0.05 * std::sin( TwoPi * hz * t );
        if ( ( beat / 32 ) % 2 == 0 ) // the voice
            for ( int k = 1; k < 9; ++k )
                v += 0.05 / k * std::sin( TwoPi * 110.0 * k * t );
        pcm[i] += static_cast<float>( v );
    }
    const auto heard = AudioAnalyzer::analyzeSamples( pcm.data(), static_cast<int>( pcm.size() ), 1, Rate );

    AudioConditioner          led, counted; // the second one as it was: it does not hear the finder
    AudioConditioner::Context ctx;
    AudioFeatures             shown, before;
    float                     last = 0.f;
    int                       back = 0;
    const auto                off = []( double beats )
    { return beats - 32.0 * std::round( beats / 32.0 ); };
    for ( AudioFeatures a : heard )
    {
        a.musicPresence = 1.f;
        shown = led.update( a, 0.01f, ctx );
        a.phraseConf = 0.f;
        before = counted.update( a, 0.01f, ctx );
        const float step = shown.phrasePos - last;
        back += step < 0.f && step > -0.5f;
        last = shown.phrasePos;
    }
    const double truth = pcm.size() / static_cast<double>( Rate ) / Beat - Before; // the piece ends with a phrase
    const double found = off( heard.back().phraseBeat - truth ), at = off( 32.0 * shown.phrasePos - truth );
    char         detail[160];
    snprintf( detail, sizeof( detail ), "%.2f beats off, sure to %.2f; the clock before it: %.1f", found,
              heard.back().phraseConf, off( 32.0 * before.phrasePos - truth ) );
    check( std::fabs( found ) < 0.3 && heard.back().phraseConf > 0.5f, "it hears where the eight bars begin", detail );
    snprintf( detail, sizeof( detail ), "%.2f beats off, %d steps back; %.1f s to the next phrase", at, back,
              shown.phraseSecsLeft );
    check( std::fabs( at ) < 0.6 && back == 0, "and the phrase the shaders see has glided there", detail );

    // The bar's first beat is the pattern's place 0 now.
    float worst = 0.f;
    for ( int j = 0; j < AudioFeatures::GroovePlaces; ++j )
        for ( int d = 0; d < 3; ++d )
            worst = std::max( worst, std::fabs( shown.groove[j][d] - ( Pattern[d][j] == 'x' ) ) );
    snprintf( detail, sizeof( detail ), "no place further off than %.2f", worst );
    check( worst < 0.5f, "the pattern of the bar begins with the bar", detail );
}

/**  The layers of the sound (SoundLayers): a hum, a chord and a hiss that come and go at paces of their own.
 *
 * @param check  Counts and prints the outcomes. (in)
 **/
void layerChecks( CheckFn check )
{
    printf( "\nthe layers of the sound (SoundLayers)\n" );
    static constexpr double Seconds = 90.0;
    static constexpr double Rounds[3] = { 11.0, 17.0, 7.0 }; // seconds of a swell
    const auto              swell = []( int source, double t )
    { return 0.5 - 0.5 * std::cos( TwoPi * t / Rounds[source] ); };
    std::vector<float> pcm( static_cast<size_t>( Rate * ( Seconds + 5.0 ) ), 0.f );
    double             low = 0.0;
    for ( size_t i = 0; i < static_cast<size_t>( Rate * Seconds ); ++i )
    {
        const double t = static_cast<double>( i ) / Rate, n = noise( i );
        low += 0.45 * ( n - low );
        const double            source[3] = { std::sin( TwoPi * 65.4 * t ) + 0.4 * std::sin( TwoPi * 130.8 * t ),
                                              std::sin( TwoPi * 440.0 * t ) + std::sin( TwoPi * 554.4 * t )
                                                  + std::sin( TwoPi * 659.3 * t ),
                                              n - low };
        static constexpr double Loud[3] = { 0.2, 0.06, 0.1 };
        for ( int k = 0; k < 3; ++k )
            pcm[i] += static_cast<float>( Loud[k] * source[k] * std::pow( 10.0, 1.5 * ( swell( k, t ) - 1.0 ) ) );
    }
    const auto heard = AudioAnalyzer::analyzeSamples( pcm.data(), static_cast<int>( pcm.size() ), 1, Rate );

    // Which layer goes with which source, over the last 45 seconds of sound.
    static constexpr int      Places = AudioFeatures::SoundLayerPlaces;
    AudioConditioner::Context ctx;
    AudioConditioner          cond;
    double                    x[Places] = {}, xx[Places] = {}, y[3] = {}, yy[3] = {}, xy[Places][3] = {}, n = 0.0;
    AudioFeatures             sounding, shown;
    float                     last[Places] = {}, steepest = 0.f;
    for ( size_t b = 0; b < heard.size(); ++b )
    {
        AudioFeatures a = heard[b];
        a.musicPresence = 1.f;
        shown = cond.update( a, 0.01f, ctx );
        for ( int k = 0; k < Places; ++k )
        {
            steepest = std::max( steepest, std::fabs( shown.soundLayerLevel[k] - last[k] ) * 100.f );
            last[k] = shown.soundLayerLevel[k];
        }
        const double t = 0.01 * static_cast<double>( b );
        if ( t < Seconds - 45.0 || t > Seconds - 0.2 )
            continue;
        sounding = shown;
        n += 1.0;
        for ( int j = 0; j < 3; ++j )
        {
            const double v = swell( j, t - 0.35 );
            y[j] += v;
            yy[j] += v * v;
            for ( int k = 0; k < Places; ++k )
                xy[k][j] += v * shown.soundLayerLevel[k];
        }
        for ( int k = 0; k < Places; ++k )
        {
            x[k] += shown.soundLayerLevel[k];
            xx[k] += shown.soundLayerLevel[k] * shown.soundLayerLevel[k];
        }
    }
    double r[3] = {};
    int    of[3] = {};
    for ( int j = 0; j < 3; ++j )
        for ( int k = 0; k < Places; ++k )
        {
            const double a = xx[k] - x[k] * x[k] / n, b = yy[j] - y[j] * y[j] / n;
            const double c = a > 1e-6 ? ( xy[k][j] - x[k] * y[j] / n ) / std::sqrt( a * b ) : 0.0;
            if ( c > r[j] )
            {
                r[j] = c;
                of[j] = k;
            }
        }
    char detail[192];
    snprintf( detail, sizeof( detail ),
              "hum %.2f by layer %d, chord %.2f by %d, hiss %.2f by %d; %.1f a second at most", r[0], of[0], r[1],
              of[1], r[2], of[2], steepest );
    check( r[0] > 0.8 && r[1] > 0.8 && r[2] > 0.8 && of[0] != of[1] && of[1] != of[2] && of[0] != of[2]
               && steepest < 3.01f,
           "each of three sounds has a layer that swells with it", detail );
    const float *bright = sounding.soundLayerBright, *tonal = sounding.soundLayerTonal;
    snprintf( detail, sizeof( detail ), "they lie at %.2f, %.2f, %.2f; tonal %.2f, %.2f, %.2f", bright[of[0]],
              bright[of[1]], bright[of[2]], tonal[of[0]], tonal[of[1]], tonal[of[2]] );
    check( bright[of[0]] < 0.25f && bright[of[1]] > 0.35f && bright[of[1]] < 0.6f && bright[of[2]] > 0.7f
               && tonal[of[0]] > 0.7f && tonal[of[1]] > 0.7f && tonal[of[2]] < 0.4f,
           "low, middle and high, two of tones and one of noise", detail );
    const float left = std::accumulate( shown.soundLayerLevel, shown.soundLayerLevel + Places, 0.f );
    snprintf( detail, sizeof( detail ), "%.3f left after five seconds of silence", left );
    check( left < 0.02f, "in silence there are none", detail );
}

/**  The bass's note (BassLine): four notes, each for two beats, under a kick on every beat.
 *
 * @param check  Counts and prints the outcomes. (in)
 **/
void bassChecks( CheckFn check )
{
    printf( "\nthe bass's note (BassLine)\n" );
    static constexpr double Beat = 0.5, Seconds = 24.0;
    static constexpr double Notes[4] = { 55.0, 65.4, 73.4, 49.0 };
    std::vector<HitS>       kicks;
    for ( int j = 0; j < static_cast<int>( Seconds / Beat ); ++j )
        kicks.push_back( { j * Beat, 0 } );
    std::vector<float> pcm = drums( kicks, Seconds );
    for ( size_t i = 0; i < pcm.size(); ++i )
    {
        const double t = static_cast<double>( i ) / Rate, on = std::fmod( t, 2.0 * Beat );
        const double hz = Notes[static_cast<int>( t / ( 2.0 * Beat ) ) % 4];
        double       v = 0.0;
        for ( int k = 1; k < 5; ++k )
            v += 0.3 / k * std::sin( TwoPi * hz * k * t );
        pcm[i] = 0.7f * pcm[i] + static_cast<float>( v * std::min( 1.0, on / 0.005 ) );
    }
    const size_t sounding = pcm.size();
    pcm.resize( sounding + 6 * Rate, 0.f );
    int                       right = 0, all = 0;
    AudioConditioner          cond;
    AudioConditioner::Context ctx;
    AudioFeatures             shown;
    float                     lowest = 0.f, highest = 0.f, sure = 0.f;
    const auto heard = AudioAnalyzer::analyzeSamples( pcm.data(), static_cast<int>( pcm.size() ), 1, Rate );
    for ( size_t b = 0; b < heard.size(); ++b )
    {
        AudioFeatures a = heard[b];
        a.musicPresence = 1.f;
        shown = cond.update( a, 0.01f, ctx );
        const double t = 0.01 * static_cast<double>( b + 1 );
        if ( t < 4.0 || t > Seconds )
            continue;
        lowest = std::min( lowest, shown.bassLean );
        highest = std::max( highest, shown.bassLean );
        sure = a.bassConf;
        if ( std::fmod( t, 2.0 * Beat ) < 0.3 ) // it has to hold, and it glides
            continue;
        const double hz = Notes[static_cast<int>( t / ( 2.0 * Beat ) ) % 4];
        right += std::fabs( 3.0 * a.bassPitch - std::log2( hz / 31.0 ) ) < 0.5 / 12.0;
        ++all;
    }
    char detail[160];
    snprintf( detail, sizeof( detail ), "%.0f %% of the time, sure to %.2f; it leans from %.2f to %.2f",
              100.0 * right / all, sure, lowest, highest );
    check( right > 0.9 * all && sure > 0.85f && lowest < -0.3f && highest > 0.3f,
           "under a kick the bass's note is read", detail );
    snprintf( detail, sizeof( detail ), "leans %.3f, sure to %.3f after six seconds of silence", shown.bassLean,
              shown.bassConf );
    check( std::fabs( shown.bassLean ) < 0.02f && shown.bassConf < 0.05f, "without one it rests", detail );
}

} // namespace

void analysisChecks( CheckFn check )
{
    hoursChecks( check );
    loopChecks( check );
    speechChecks( check );
    grooveChecks( check );
    phraseChecks( check );
    layerChecks( check );
    bassChecks( check );
}
