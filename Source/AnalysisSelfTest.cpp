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

#include <algorithm>
#include <cmath>
#include <cstdio>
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
    auto heard = AudioAnalyzer::analyzeSamples( all.data(), static_cast<int>( all.size() ), 1, Rate );
    for ( AudioFeatures &a : heard ) // (drums on their own read as speech: this is not about the gate)
        a.musicPresence = 1.f;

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
    check( left < 0.03f && most < 0.05f && sure < 0.4f, "silence and a drone have no pattern", detail );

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

} // namespace

void analysisChecks( CheckFn check )
{
    hoursChecks( check );
    grooveChecks( check );
}
