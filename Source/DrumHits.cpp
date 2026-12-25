/*****************************************************************************\
 *                              DrumHits
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the per-instrument onsets.
 *
 *  @author René Weller
 */

#include "DrumHits.h"

#include <algorithm>
#include <cstdlib>
#include <string>

DrumHits::DrumHits()
{
    // Which drums keep the band groups' envelope.  Unset: kick and snare (on a real kit the separator's snare
    // found fewer snares and its kick answered the piano more -- docs/engine-internals.md (70)), the hat
    // from the separator.  KALEIDO_OLD_DRUMS=1 (or all): all three as before 27.11.2026; 0 (or none): all three
    // from the separator; otherwise the drums named (kick, snare, hat, any order) keep the old one.
    const char        *old_drums = getenv( "KALEIDO_OLD_DRUMS" );
    const std::string  v = old_drums ? old_drums : "";
    const bool         all = v == "1" || v == "all";
    const bool         none = v == "0" || v == "none";
    static const char *Names[3] = { "kick", "snare", "hat" };
    static const bool  Default[3] = { true, true, false };
    for ( int d = 0; d < 3; ++d )
        m_oldDrum[d] = !old_drums ? Default[d] : all || ( !none && v.find( Names[d] ) != std::string::npos );
    m_oldDrums = m_oldDrum[0] && m_oldDrum[1] && m_oldDrum[2];
}

void DrumHits::process( AudioFrame &frame, FILE *trace )
{
    // Instrument-separated onsets: the same spike test as the global
    // onset (BeatDetector::pulse()), but per band group, each against its own running average.
    for ( int g = 0; g < 3; ++g )
    {
        const float odf = frame.groupOdf[g];
        if ( m_onsetCoolGrp[g] > 0 )
        {
            --m_onsetCoolGrp[g];
        }
        else if ( odf > m_onsetAvgGrp[g] * 2.2f + 0.060f )
        {
            float str = std::min( odf / ( m_onsetAvgGrp[g] * 2.2f + 1e-4f ) - 1.f, 1.f );
            m_onsetEnvGrp[g] = std::max( m_onsetEnvGrp[g], str );
            m_onsetCoolGrp[g] = 12; // >= 120 ms between hits
        }
        m_onsetAvgGrp[g] = 0.95f * m_onsetAvgGrp[g] + 0.05f * odf;
        m_onsetEnvGrp[g] *= 0.93f; // ~150 ms decay
    }
    std::copy( m_onsetEnvGrp, m_onsetEnvGrp + 3, frame.hits );

    // The drums the shaders see (27.11.2026): the band groups above follow whatever rises in their bands
    // -- in the screening music the bass line drove the "kick" and the lead's sixteenths the "snare" and
    // the "hat".  The separator decomposes the percussive onset spectrum onto drum templates instead
    // (DrumSeparator.h).  The groups stay for the analysis' own readers (sections, build-up), unchanged.
    if ( !m_oldDrums )
        m_drums.process( frame.mags, AudioFrame::FFTSize, frame.sampleRate );

    float *const drum_out[3] = { &frame.out.onsetKick, &frame.out.onsetSnare, &frame.out.onsetHat };
    for ( int d = 0; d < 3; ++d )
        *drum_out[d] = m_oldDrum[d] ? m_onsetEnvGrp[d] : m_drums.envelope( d );
    if ( trace )
    {
        float rec[16];
        rec[0] = static_cast<float>( frame.time );
        for ( int d = 0; d < 3; ++d )
        {
            rec[1 + d] = m_onsetEnvGrp[d];
            rec[4 + d] = m_drums.envelope( d );
            rec[7 + d] = m_drums.odf( d );
            rec[10 + d] = m_drums.activation( d );
            rec[13 + d] = m_drums.hit( d ) ? 1.f : 0.f;
        }
        fwrite( rec, sizeof( float ), 16, trace );
    }
}
