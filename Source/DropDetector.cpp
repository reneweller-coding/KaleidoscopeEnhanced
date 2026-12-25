/*****************************************************************************\
 *                              DropDetector
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the build-up, drop and stop detection.
 *
 *  @author René Weller
 */

#include "DropDetector.h"

#include <algorithm>
#include <cmath>

bool DropDetector::process( AudioFrame &frame, bool newBuildUp, FILE *trace )
{
    // BUILD-UP: the music climbing toward a climax shows as a RISING onset
    // density (faster hits), a RISING spectral centroid (the classic filter
    // sweep), a swelling level and snare rolls.  Each is measured as a fast
    // EMA pulling above a slow one (bias-corrected — zero-init lesson from
    // the section detector).  DROP: the bass back at its groove level after a
    // breakdown, or after a short vacuum at a build-up's end (drop()).
    buildUp( frame );
    bass( frame );
    buildUpNew( frame, trace );
    const bool dropped = drop( frame );
    stop( frame );

    // Which build-up goes out: the caller's choice (the environment's, else the active preset's).  A change of the
    // preset cross-fades in a second (a block is 10 ms); at the ends exactly one of the two signals is published,
    // bit for bit.
    const float target = newBuildUp ? 1.f : 0.f;
    if ( m_buildUpMix < 0.f )
        m_buildUpMix = target;
    else
        m_buildUpMix += std::max( -0.01f, std::min( 0.01f, target - m_buildUpMix ) );
    frame.out.buildUp = m_buildUpMix <= 0.f   ? m_sBuildUp
                        : m_buildUpMix >= 1.f ? m_sBuildUpNew
                                              : m_sBuildUp + ( m_sBuildUpNew - m_sBuildUp ) * m_buildUpMix;
    return dropped;
}

void DropDetector::buildUp( const AudioFrame &frame )
{
    float a_bias = 1.f / static_cast<float>( m_bldWarm + 1 );
    ++m_bldWarm;
    const float a_f = std::max( 0.0067f, a_bias ); // tau ~1.5 s at 100 blocks/s
    const float a_s = std::max( 0.001f, a_bias );  // tau ~10 s
    m_bldFastOnset += a_f * ( frame.onsetRate - m_bldFastOnset );
    m_bldSlowOnset += a_s * ( frame.onsetRate - m_bldSlowOnset );
    m_bldFastCent += a_f * ( frame.out.spectralCentroid - m_bldFastCent );
    m_bldSlowCent += a_s * ( frame.out.spectralCentroid - m_bldSlowCent );
    m_bldFastLvl += a_f * ( frame.out.rawLevel - m_bldFastLvl );
    m_bldSlowLvl += a_s * ( frame.out.rawLevel - m_bldSlowLvl );
    // Snare rolls re-trigger the mid-group onset envelope so fast that its
    // MEAN stays high — a leaky average of it is a fine roll detector.
    m_bldSnareRoll += 0.03f * ( std::min( frame.hits[1] * 1.5f, 1.f ) - m_bldSnareRoll );

    float onset_rise = std::max( 0.f, m_bldFastOnset - m_bldSlowOnset ); // onsets/s
    float cent_rise = std::max( 0.f, m_bldFastCent - m_bldSlowCent );
    float lvl_rise = std::max( 0.f, m_bldFastLvl / ( m_bldSlowLvl + 1e-4f ) - 1.f );
    float raw = onset_rise * 0.45f // +2 onsets/s over baseline -> 0.9
                + cent_rise * 3.0f // a full filter sweep -> ~0.6
                + std::min( lvl_rise, 1.f ) * 0.5f
                + m_bldSnareRoll * 0.6f;
    raw = std::min( raw, 1.f ) * frame.out.musicPresence;  // no build-ups in speech
    float b_speed = ( raw > m_sBuildUp ) ? 0.02f : 0.008f; // rise ~0.5 s, fall ~1.2 s
    m_sBuildUp += b_speed * ( raw - m_sBuildUp );
}

void DropDetector::bass( const AudioFrame &frame )
{
    // The bass of the lowest eight bands (40..180 Hz) as power: what the drop detector watches.
    float bass_p = 0.f;
    for ( int b = 0; b < 8; ++b )
        bass_p += frame.bands[b] * frame.bands[b];

    // In seconds, not blocks: a 480-sample block is 10.9 ms at 44.1 kHz, and the 6.2-s gap before a drop of
    // a 44.1-kHz track counted as 5.7 s.
    const float block = frame.seconds;
    const float a_fast = 1.f - std::exp( -block / 0.06f );
    const float a_slow = 1.f - std::exp( -block / 2.f );
    m_dropBassFast += a_fast * ( bass_p - m_dropBassFast );
    m_dropBassSlow += a_slow * ( bass_p - m_dropBassSlow );
    m_bassDb = 10.f * std::log10( m_dropBassFast + 1e-12f );
    const float slow_db = 10.f * std::log10( m_dropBassSlow + 1e-12f );
    // The groove level: the loudest 2-s bass of the last 45 s, kept as the maxima of 90 half-second slots.
    if ( m_dropSlotSecs == 0.f )
        m_dropSlots[m_dropSlot] = slow_db;
    else
        m_dropSlots[m_dropSlot] = std::max( m_dropSlots[m_dropSlot], slow_db );
    m_dropSlotSecs += block;
    if ( m_dropSlotSecs >= 0.5f )
    {
        m_dropSlotSecs = 0.f;
        m_dropSlot = ( m_dropSlot + 1 ) % DropSlots;
        m_dropSlots[m_dropSlot] = -300.f;
    }
    m_grooveDb = -300.f;
    for ( int i = 0; i < DropSlots; ++i )
        m_grooveDb = std::max( m_grooveDb, m_dropSlots[i] );
}

void DropDetector::buildUpNew( const AudioFrame &frame, FILE *trace )
{
    const int   NB = AudioFeatures::SpectrumBands;
    const float block = frame.seconds;

    // ---- The build-up, new (27.11.2026; docs/engine-internals.md (71), Tools/buildup_lab.py) ----
    // Measured against the 43 demos' score cues, the signal of buildUp() read 0.53 AUC between the builds and the
    // grooves (chance) and FELL inside the builds (corr. with time -0.09): its fast-over-slow rises fire
    // where something new comes in and fade while the build goes on.  What separates a build in the demos
    // is what the production literature names (Solberg 2014; Butler 2006; the drop detection of Yadati et
    // al. 2014 starts from the same section contrast): the groove's low end taken out (the bass under its
    // groove level, the drop detector's own measure) while the top rises -- the filter opening, the noise
    // riser (the centroid and the 2.9-16 kHz share above the bass, 1-s over 6-s average).  The gap alone
    // also reads a breakdown, so it is weighted by the rise: gap * (Base + (1 - Base) * rise); a build that
    // keeps its bass (Psytrance) counts by the rise alone, both of them, at half weight.  The old signal
    // still arms the drop detector (its numbers stay those of engine-internals (62)).

    // Its inputs above the bass (bands 8..31, so that the bass leaving is no brightening): their
    // power, its mean band index (the centroid) and the top's share (bands 20..31, 2.9-16 kHz) in dB.
    float p_all = 0.f, p_idx = 0.f, p_hi = 0.f;
    for ( int b = 8; b < NB; ++b )
    {
        const float p = frame.bands[b] * frame.bands[b];
        p_all += p;
        p_idx += p * static_cast<float>( b );
        if ( b >= 20 )
            p_hi += p;
    }
    const float cent = p_idx / ( p_all + 1e-12f );
    const float hi_rel = 10.f * std::log10( ( p_hi + 1e-12f ) / ( p_all + 1e-12f ) );

    constexpr float GapLo = 6.f, GapHi = 30.f, CentScale = 1.5f, HiScale = 3.f, Base = 0.2f;
    constexpr float NoGap = 0.5f;
    if ( p_all > 1e-10f )
    {
        if ( !m_bldNewInit )
        {
            m_bldCentF = m_bldCentS = cent;
            m_bldHiF = m_bldHiS = hi_rel;
            m_bldNewInit = true;
        }
        const float a_tf = 1.f - std::exp( -block / 1.f );
        const float a_ts = 1.f - std::exp( -block / 6.f );
        m_bldCentF += a_tf * ( cent - m_bldCentF );
        m_bldCentS += a_ts * ( cent - m_bldCentS );
        m_bldHiF += a_tf * ( hi_rel - m_bldHiF );
        m_bldHiS += a_ts * ( hi_rel - m_bldHiS );
    }
    float gap = 0.f, c_rise = 0.f, h_rise = 0.f, raw_new = 0.f;
    if ( m_bldNewInit )
    {
        gap = std::min( std::max( ( m_grooveDb - m_bassDb - GapLo ) / ( GapHi - GapLo ), 0.f ), 1.f );
        c_rise = std::min( std::max( ( m_bldCentF - m_bldCentS ) / CentScale, 0.f ), 1.f );
        h_rise = std::min( std::max( ( m_bldHiF - m_bldHiS ) / HiScale, 0.f ), 1.f );
        raw_new = std::max( gap * ( Base + ( 1.f - Base ) * std::max( c_rise, h_rise ) ),
                            NoGap * std::min( c_rise, h_rise ) )
                  * frame.out.musicPresence;
        const float a_up = 1.f - std::exp( -block / 0.5f ); // rise ~0.5 s, fall ~1.2 s, as before
        const float a_dn = 1.f - std::exp( -block / 1.2f );
        m_sBuildUpNew += ( raw_new > m_sBuildUpNew ? a_up : a_dn ) * ( raw_new - m_sBuildUpNew );
    }
    if ( trace )
    {
        const float rec[12] = { static_cast<float>( m_bldWarm ) * block,
                                frame.out.musicPresence,
                                m_bassDb,
                                m_grooveDb,
                                cent,
                                hi_rel,
                                gap,
                                c_rise,
                                h_rise,
                                raw_new,
                                m_sBuildUpNew,
                                m_sBuildUp };
        fwrite( rec, sizeof( float ), 12, trace );
    }
}

bool DropDetector::drop( AudioFrame &frame )
{
    // ---- Drop: the bass back at its groove level (22.10.2026) ----
    // A drop is the moment the bass comes back to the level it had in the groove: after a breakdown, or after
    // the short vacuum at a build-up's end.  The two paths before it (the bass slamming back to 1.45 x a slow
    // average that froze in the gap, and the level mix coming back after >= 6 s under its 8-s mean) were
    // measured against the generators' 43 demos with score cues (Tools/analyser_vs_cues.py) and seven real
    // tracks labelled by their bass envelope.  They found 6 of the 30 cue drops and none of the 8 real ones,
    // with 19 false drops: the level path fired where a break ENDED -- at the build-up after it, or as the
    // music thinned toward the break -- and the slam path wanted a build-up the breakbeat demos never measure.
    // What a drop is, in the numbers: the bass back by 20-48 dB within a tenth of a second, to its groove
    // level (the loudest 2-s bass of the last 45 s), after 30-75 dB of gap.
    //
    //   A  after a gap -- the bass 30 dB under the groove for >= 6 s (a breakdown, often with the build-up
    //      inside it: the gap counts until the bass is back in full);
    //   B  after a vacuum -- the bass 45 dB under the groove for >= 0.25 s while a build-up is armed (the
    //      beats struck out right before the drop, the build-up itself running with the bass).
    //
    // Both end on the same frame: the fast bass (tau 60 ms) within 3 dB of the groove level, so the hit lands
    // 40-100 ms after the drop.  Prototyped in Python on the same 32 bands (the scratch scripts of the round):
    // 16 of the 30 cue drops on the beat (+-0.3 s; the other 14 have no bass return -- a cinematic climax, a
    // ritual groove's peak) with 12 false, 10 of the 11 real and synthetic ones with 2 false, none in four
    // ambient pieces.  Not before 30 s (the intro's first bass reads as a return); at most one every 8 s.
    const float block = frame.seconds, fast_db = m_bassDb, groove = m_grooveDb;
    bool        dropped = false;
    const bool  warm = m_bldWarm > 3000;
    if ( m_sBuildUp > 0.45f && warm )
        m_dropArmed = 800.f; // ~8 s
    if ( m_dropArmed > 0.f )
        m_dropArmed -= 1.f;
    const bool back = fast_db > groove - 3.f;
    bool       after_gap = false, after_vacuum = false;
    if ( !m_dropInGap )
    {
        if ( fast_db < groove - 30.f )
        {
            m_dropInGap = true;
            m_dropGapSecs = 0.f;
        }
    }
    else
    {
        m_dropGapSecs += block;
        if ( back )
        {
            m_dropInGap = false;
            after_gap = m_dropGapSecs >= 6.f;
        }
    }
    if ( !m_dropInVacuum )
    {
        if ( fast_db < groove - 45.f && m_dropArmed > 0.f )
        {
            m_dropInVacuum = true;
            m_dropVacuumSecs = 0.f;
        }
    }
    else
    {
        m_dropVacuumSecs += block;
        m_dropArmed = std::max( m_dropArmed, 200.f ); // a vacuum keeps the arming alive
        if ( back )
        {
            m_dropInVacuum = false;
            after_vacuum = m_dropVacuumSecs >= 0.25f;
        }
    }
    if ( m_dropCooldown > 0 )
        --m_dropCooldown;
    if ( ( after_gap || after_vacuum ) && warm && m_dropCooldown == 0 )
    {
        m_dropPulse = 1.f;
        ++m_dropCount;
        m_dropCooldown = 800; // >= 8 s apart
        m_dropArmed = 0.f;
        dropped = true;
        fprintf( stderr, "DROP #%d (bass back to %.1f dB of the groove after %s %.1f s, t=%.1fs)\n",
                 m_dropCount, fast_db - groove, after_gap ? "a gap of" : "a vacuum of",
                 after_gap ? m_dropGapSecs : m_dropVacuumSecs, static_cast<float>( m_bldWarm ) * 0.01f );
    }
    m_dropPulse *= 0.985f; // ~1.5 s tail
    frame.out.dropPulse = m_dropPulse;
    frame.out.dropCount = m_dropCount;
    return dropped;
}

void DropDetector::stop( AudioFrame &frame )
{
    // DJ-STOP detection: the WHOLE spectrum collapses for 0.1..3 s in running
    // beat music, then slams back.  (drop() watches only the
    // BASS; a stop is sudden total silence of everything, no build-up.)
    // While the stop runs the host freezes the motion (breakHold); the return
    // fires breakSlam (a camera hit + audioDrop pulse for the shaders).
    m_lvlFast += 0.15f * ( frame.out.rawLevel - m_lvlFast ); // ~60 ms
    if ( !m_stopActive )
        m_lvlSlow += 0.004f * ( frame.out.rawLevel - m_lvlSlow ); // frozen in the gap
    bool beat_music = frame.out.musicPresence > 0.5f && frame.rhythm > 0.35f
                      && frame.out.ambientFactor < 0.6f && m_lvlSlow > 0.02f;
    if ( !m_stopActive )
    {
        // A stop is a collapse OUT OF running music: inside a silence already armed as a track end (a stop that
        // ran past 3 s let go) a new one would claim the restart -- the tempo autocorrelation keeps rhythm up
        // for its 4 s window, so beat_music still holds there.
        if ( beat_music && !frame.wasSilent && m_lvlFast < 0.15f * m_lvlSlow )
        {
            if ( ++m_stopBlocks >= 8 ) // ~80 ms of collapse
            {
                m_stopActive = true;
                m_stopBlocks = 0;
                fprintf( stderr, "BREAK: stop detected (t=%.1fs)\n",
                         static_cast<float>( m_bldWarm ) * 0.01f );
            }
        }
        else
            m_stopBlocks = 0;
    }
    else
    {
        ++m_stopBlocks;
        if ( m_lvlFast > 0.55f * m_lvlSlow ) // music slams back
        {
            m_stopActive = false;
            if ( m_stopBlocks <= 300 ) // <= 3 s: a DJ stop
            {
                m_breakSlam = 1.f;
                fprintf( stderr, "BREAK: slam-back after %.2fs (t=%.1fs)\n",
                         m_stopBlocks * 0.01f, static_cast<float>( m_bldWarm ) * 0.01f );
            }
            m_stopBlocks = 0;
        }
        else if ( m_stopBlocks > 300 ) // too long: track end
        {
            m_stopActive = false;
            m_stopBlocks = 0;
        }
    }
    m_breakSlam *= 0.985f; // ~1 s tail
    frame.out.breakHold = m_stopActive ? 1.f : 0.f;
    frame.out.breakSlam = m_breakSlam;
}
