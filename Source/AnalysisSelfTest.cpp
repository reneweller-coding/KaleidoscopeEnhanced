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

} // namespace

void analysisChecks( CheckFn check )
{
    hoursChecks( check );
}
