/*****************************************************************************\
 *                              BandLevels
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the six bands, the level, the gain and the descriptors read from them.
 *
 *  @author René Weller
 */

#include "BandLevels.h"
#include "AudioDsp.h"

#include <algorithm>
#include <cmath>

void BandLevels::process( AudioFrame &frame )
{
    split( frame );
    describe( frame );
    normalise( frame );
    change( frame );
}

void BandLevels::split( AudioFrame &frame )
{
    // ---- 5 one-pole LP coefficients ----
    // One-pole IIR: y[n] = a*y[n-1] + (1-a)*x[n]
    // Band extraction by subtraction of adjacent LP outputs.
    const float a60 = onePole( 60.f, frame.sampleRate );
    const float a150 = onePole( 150.f, frame.sampleRate );
    const float a500 = onePole( 500.f, frame.sampleRate );
    const float a2k = onePole( 2000.f, frame.sampleRate );
    const float a6k = onePole( 6000.f, frame.sampleRate );

    // ---- Ambient-adaptive smoothing (one-pole attack / release) ----
    // Beat mode: fast release (≈0.88-0.93) – visuals snap with each kick.
    // Ambient mode: very slow release (≈0.985-0.99) – majestic long swell.
    // The ambientFactor (0=beat, 1=ambient) blends the two coefficients.
    // At 100 update cycles/sec: release=0.99 → ~37% decay in ~100 frames ≈ 1 s.
    const float af = frame.out.ambientFactor; // 0=beat, 1=ambient: the last block's

    // Attack coefficients (same for both modes – fast rise is always desired)
    const float atk_sub = 0.80f;
    const float atk_bass = 0.70f;
    const float atk_low = 0.65f;
    const float atk_mid = 0.60f;
    const float atk_upp = 0.55f;
    const float atk_high = 0.50f;

    // Release coefficients: lerp between beat-mode and ambient-mode values
    auto lerp_rel = [&]( float beat, float amb )
    { return beat + af * ( amb - beat ); };
    const float rel_sub = lerp_rel( 0.94f, 0.993f );
    const float rel_bass = lerp_rel( 0.93f, 0.990f );
    const float rel_low = lerp_rel( 0.92f, 0.990f );
    const float rel_mid = lerp_rel( 0.91f, 0.988f );
    const float rel_upp = lerp_rel( 0.89f, 0.987f );
    const float rel_high = lerp_rel( 0.88f, 0.985f ); // slightly faster so shimmer can breathe

    // ---- Per-sample IIR pass: accumulate squared band energies + ZCR ----
    float acc_sub = 0.f, acc_bass = 0.f, acc_low = 0.f;
    float acc_mid = 0.f, acc_upp = 0.f, acc_high = 0.f;
    int   crossings = 0;
    float prev_mono = 0.f;
    // The filters' states in locals: a member would have to go through memory at every sample.
    float lp60 = m_lp60, lp150 = m_lp150, lp500 = m_lp500, lp2k = m_lp2k, lp6k = m_lp6k;

    for ( const float mono : frame.mono )
    {
        // Zero-crossing rate: count sign changes (Temporal feature from paper)
        if ( ( mono > 0.f && prev_mono < 0.f ) || ( mono < 0.f && prev_mono > 0.f ) )
            ++crossings;
        prev_mono = mono;

        // Feed 5 LP filters in parallel (same input, different cutoffs)
        lp60 = a60 * lp60 + ( 1.f - a60 ) * mono;
        lp150 = a150 * lp150 + ( 1.f - a150 ) * mono;
        lp500 = a500 * lp500 + ( 1.f - a500 ) * mono;
        lp2k = a2k * lp2k + ( 1.f - a2k ) * mono;
        lp6k = a6k * lp6k + ( 1.f - a6k ) * mono;

        // Extract 6 bands by subtraction of adjacent LP outputs
        float v_sub = lp60;          // 20–60 Hz   sub-bass rumble
        float v_bass = lp150 - lp60; // 60–150 Hz  drone body / kick
        float v_low = lp500 - lp150; // 150–500 Hz harmonic warmth
        float v_mid = lp2k - lp500;  // 500–2k Hz  melody / texture
        float v_upp = lp6k - lp2k;   // 2k–6k Hz   metallic / scrape
        float v_high = mono - lp6k;  // 6k+ Hz     air / shimmer

        // Accumulate squared amplitudes for RMS calculation
        acc_sub += v_sub * v_sub;
        acc_bass += v_bass * v_bass;
        acc_low += v_low * v_low;
        acc_mid += v_mid * v_mid;
        acc_upp += v_upp * v_upp;
        acc_high += v_high * v_high;
    }
    m_lp60 = lp60;
    m_lp150 = lp150;
    m_lp500 = lp500;
    m_lp2k = lp2k;
    m_lp6k = lp6k;

    // ---- RMS per band ----
    const float inv = ( frame.frames > 0 ) ? 1.f / static_cast<float>( frame.frames ) : 0.f;
    const float r_sub = std::sqrt( acc_sub * inv );
    const float r_bass = std::sqrt( acc_bass * inv );
    const float r_low = std::sqrt( acc_low * inv );
    const float r_mid = std::sqrt( acc_mid * inv );
    const float r_upp = std::sqrt( acc_upp * inv );
    const float r_high = std::sqrt( acc_high * inv );

    // ---- Asymmetric attack/release smoothing per band ----
    auto smooth = []( float &s, float v, float atk, float rel )
    {
        float a = ( v > s ) ? atk : rel;
        s = a * s + ( 1.f - a ) * v;
    };
    smooth( m_sSubBass, r_sub, atk_sub, rel_sub );
    smooth( m_sBass, r_bass, atk_bass, rel_bass );
    smooth( m_sLowMid, r_low, atk_low, rel_low );
    smooth( m_sMid, r_mid, atk_mid, rel_mid );
    smooth( m_sUpperMid, r_upp, atk_upp, rel_upp );
    smooth( m_sHigh, r_high, atk_high, rel_high );

    // ---- Logarithmic (dB) normalisation for shader outputs ----
    // Human hearing is logarithmic. dB mapping gives far better perceived
    // dynamic range for driving visual parameters.
    //   dB = 20 * log10(rms + ε)
    //   Map [-60 dB .. 0 dB] → [0 .. 1]
    auto to_norm = []( float rms ) -> float
    {
        const float d_b = 20.f * std::log10( rms + 1e-5f );
        return std::max( 0.f, std::min( 1.f, ( d_b + 60.f ) / 60.f ) );
    };

    float sub_bass = to_norm( m_sSubBass );
    float bass = to_norm( m_sBass );
    float low_mid = to_norm( m_sLowMid );
    float mid = to_norm( m_sMid );
    float upper_mid = to_norm( m_sUpperMid );
    float high = to_norm( m_sHigh );

    // Overall level: perceptually weighted mix (bass-heavy, as drones tend to be)
    float level = sub_bass * 0.15f
                  + bass * 0.30f
                  + low_mid * 0.25f
                  + mid * 0.15f
                  + upper_mid * 0.10f
                  + high * 0.05f;

    const float rms[AudioFrame::BandCount] = { r_sub, r_bass, r_low, r_mid, r_upp, r_high };
    const float smoothed[AudioFrame::BandCount] = { m_sSubBass, m_sBass, m_sLowMid, m_sMid, m_sUpperMid, m_sHigh };
    const float bands[AudioFrame::BandCount] = { sub_bass, bass, low_mid, mid, upper_mid, high };
    std::copy( rms, rms + AudioFrame::BandCount, frame.rms );
    std::copy( smoothed, smoothed + AudioFrame::BandCount, frame.smooth );
    std::copy( bands, bands + AudioFrame::BandCount, frame.band );
    frame.out.rawLevel = level;

    // ---- Zero-Crossing Rate (ZCR) ----
    // Normalise: typical tonal music sits at 0-0.10 crossings/sample,
    // noise/harsh textures reach 0.25+.  Clip to [0,1].
    const float raw_zcr = ( frame.frames > 0 )
                              ? static_cast<float>( crossings ) / static_cast<float>( frame.frames )
                              : 0.f;
    m_sZCR = 0.92f * m_sZCR + 0.08f * std::min( raw_zcr / 0.25f, 1.f );
    frame.out.zeroCrossingRate = m_sZCR;
}

void BandLevels::describe( AudioFrame &frame )
{
    const float sub_bass = frame.band[AudioFrame::SubBass], bass = frame.band[AudioFrame::Bass];
    const float low_mid = frame.band[AudioFrame::LowMid], mid = frame.band[AudioFrame::Mid];
    const float upper_mid = frame.band[AudioFrame::UpperMid], high = frame.band[AudioFrame::High];
    const float level = frame.out.rawLevel;

    // ---- The descriptors hold in silence (03.12.2026) ----
    // Centroid, sharpness, flatness, rolloff, spread and roughness describe the sound's spectrum.  Of silence they
    // describe nothing, and each ran to the value its formula gives for an empty spectrum: the centroid to 0 within
    // half a second, the flatness to 1, the others to 0 -- and back when the music returned.  Hundreds of scenes
    // put a palette's place or a shape on them: at every stop of the music their colours swept and their forms
    // moved for no musical reason (the jump bench with the event piece: EnneperMinimalSurfaceHyperfold's light fell
    // to a third in four frames -- its palette's place is the centroid --, DuffingBasinPhotoMap redrew its basins --
    // its damping is the rolloff).  Now a descriptor follows its raw value only as far as there is sound: by
    // AudioFrame::hold, which SpectrumAnalysis takes from the spectrum's own energy (this block's for rolloff,
    // spread and roughness, the last block's for the three here, which come first).
    const float sig_hold = frame.hold;

    // ---- Sharpness (Zwicker-style high-frequency weighting) ----
    // Ratio of high-frequency energy to total: dark drones → ~0, bright/harsh → ~1.
    float sharp_num = 0.40f * mid + 0.70f * upper_mid + 1.00f * high;
    float sharp_den = sub_bass + bass + low_mid + mid + upper_mid + high + 1e-6f;
    m_sSharpness += 0.05f * sig_hold * ( std::min( sharp_num / sharp_den, 1.f ) - m_sSharpness );
    frame.out.sharpness = m_sSharpness;

    // ---- Spectral Centroid (6-band, log-spaced frequency weights) ----
    // Each weight is the log-normalised centre frequency of that band,
    // mapped to [0..1] over the audible range (20 Hz – 20 kHz).
    //   pos = (log10(fc) - log10(20)) / (log10(20000) - log10(20))
    //   sub_bass  fc≈ 40 Hz  → 0.10
    //   bass     fc≈100 Hz  → 0.23
    //   low_mid   fc≈275 Hz  → 0.38
    //   mid      fc≈1000 Hz → 0.57
    //   upper_mid fc≈3500 Hz → 0.75
    //   high     fc≈13000 Hz→ 0.94
    static const float CentroidWeights[6] = { 0.10f, 0.23f, 0.38f, 0.57f, 0.75f, 0.94f };
    float              bands6[6] = { sub_bass, bass, low_mid, mid, upper_mid, high };

    float total_energy = 1e-6f;
    float raw_centroid = 0.f;
    for ( int k = 0; k < 6; ++k )
    {
        total_energy += bands6[k];
        raw_centroid += bands6[k] * CentroidWeights[k];
    }
    raw_centroid /= total_energy;

    // Very slow smoothing: colour temperature should drift like sunrise/sunset,
    // not flash with every transient.
    float smoothed_centroid = frame.out.spectralCentroid
                              + 0.02f * sig_hold * ( raw_centroid - frame.out.spectralCentroid );
    frame.out.spectralCentroid = smoothed_centroid;

    // ---- Spectral Flatness Measure (SFM) ----
    // Geometric mean / Arithmetic mean of the 6 band energies -- on the LINEAR
    // band RMS. It used the dB-normalised 0..1 bands before, and at any audible
    // level those all sit in the same 0.4..0.7 window, so the ratio read 0.994
    // for every track in an 80-track corpus: yet another instance of the
    // "ratios after dB compression are meaningless" trap documented at
    // SpeechGate and DropDetector.
    // SFM = 0: one dominant band (pure drone), SFM = 1: even energy (noise).
    {
        float b[6] = { m_sSubBass, m_sBass, m_sLowMid, m_sMid, m_sUpperMid, m_sHigh };
        float log_sum = 0.f, sum_b = 1e-6f;
        for ( int k = 0; k < 6; ++k )
        {
            log_sum += std::log( b[k] + 1e-6f );
            sum_b += b[k];
        }
        float geo_mean = std::exp( log_sum / 6.f );
        float arith_mean = sum_b / 6.f;
        float raw_sfm = ( arith_mean > 1e-6f ) ? geo_mean / arith_mean : 0.f;
        m_sSFM += 0.07f * sig_hold * ( std::min( raw_sfm, 1.f ) - m_sSFM );
    }
    frame.out.spectralFlatness = m_sSFM;

    // ---- Log Attack Time (onset sharpness) ----
    // Measures how quickly the overall level rises frame-to-frame.
    // Fast rise (> threshold in one cycle) = sharp attack (kick, metal hit).
    // Very slow rise = pad swell, drone layer entry.
    {
        float rise = std::max( level - m_prevLevel, 0.f );
        // 0.05 per cycle = moderate attack; clip fast transients to 1.
        float raw_attack = std::min( rise / 0.05f, 1.f );
        m_attackAccum = 0.85f * m_attackAccum + 0.15f * raw_attack;
        m_prevLevel = level;
    }
    frame.out.logAttackTime = m_attackAccum;
}

void BandLevels::normalise( AudioFrame &frame )
{
    const float sub_bass = frame.band[AudioFrame::SubBass], bass = frame.band[AudioFrame::Bass];
    const float low_mid = frame.band[AudioFrame::LowMid], mid = frame.band[AudioFrame::Mid];
    const float upper_mid = frame.band[AudioFrame::UpperMid], high = frame.band[AudioFrame::High];
    const float level = frame.out.rawLevel;

    // ---- Automatic gain control (volume independence) ----
    // Track a slow loudness reference (only while there is signal, with a floor)
    // and normalise the levels the VISUALS see to it, so the same track played
    // quietly or loudly drives the visualisation identically.  A single gain is
    // applied to overall level + all bands, so the spectral SHAPE is preserved;
    // beat / ambient / music-speech detection keep using the raw values.
    // ~ tens of seconds; for 5 s after a song began, ~1 s (a quiet song after a loud one is not quiet for long).
    if ( m_agcFastBlocks > 0 )
        --m_agcFastBlocks;
    if ( level > 0.02f )
        m_loudnessRef += ( m_agcFastBlocks > 0 ? 0.01f : 0.0005f ) * ( level - m_loudnessRef );
    m_loudnessRef = std::max( m_loudnessRef, 0.04f ); // don't amplify near-silence
    const float TargetLevel = 0.40f;                  // average music → ~0.40
    float       agc_gain = std::max( 0.3f, std::min( TargetLevel / m_loudnessRef, 5.0f ) );

    float n_level = std::min( level * agc_gain, 1.f );
    float n_sub_bass = std::min( sub_bass * agc_gain, 1.f );
    float n_bass = std::min( bass * agc_gain, 1.f );
    float n_low_mid = std::min( low_mid * agc_gain, 1.f );
    float n_mid = std::min( mid * agc_gain, 1.f );
    float n_upper_mid = std::min( upper_mid * agc_gain, 1.f );
    float n_high = std::min( high * agc_gain, 1.f );

    frame.gain = agc_gain;
    // Published are the AGC-normalised levels, so the visuals are volume-independent.
    frame.out.subBassLevel = n_sub_bass;
    frame.out.bassLevel = n_bass;
    frame.out.lowMidLevel = n_low_mid;
    frame.out.midLevel = n_mid;
    frame.out.upperMidLevel = n_upper_mid;
    frame.out.highLevel = n_high;
    frame.out.overallLevel = n_level;

    // ---- MilkDrop-style relative band levels (instant vs "usual") ----
    // rel ~ 1.0 = as loud as this register usually is; >1 louder, <1 quieter.
    // The continuous companion to the gated onset detectors — perfect for
    // breathing motion (the classic bass/bass_att idiom, done volume-safe on
    // the AGC-normalised levels).
    {
        float fast[3];
        fast[0] = n_bass;
        fast[1] = 0.5f * ( n_low_mid + n_mid );
        fast[2] = 0.5f * ( n_upper_mid + n_high );
        for ( int i = 0; i < 3; ++i )
        {
            m_relSlow[i] = 0.998f * m_relSlow[i] + 0.002f * fast[i];
            float rel = fast[i] / std::max( m_relSlow[i], 0.06f );
            rel = std::max( 0.f, std::min( 2.5f, rel ) );
            m_sRel[i] = 0.55f * m_sRel[i] + 0.45f * rel;
        }
    }
    frame.out.bassRel = m_sRel[0];
    frame.out.midRel = m_sRel[1];
    frame.out.trebRel = m_sRel[2];
}

void BandLevels::change( AudioFrame &frame )
{
    const float sub_bass = frame.band[AudioFrame::SubBass], bass = frame.band[AudioFrame::Bass];
    const float low_mid = frame.band[AudioFrame::LowMid], mid = frame.band[AudioFrame::Mid];
    const float upper_mid = frame.band[AudioFrame::UpperMid], high = frame.band[AudioFrame::High];

    // ---- Spectral Flux (6-band) ----
    // Measures positive-only inter-frame change across all bands.
    // Zero for a perfectly static held drone; peaks when layers enter or leave.
    // Primary motion driver for the dark ambient tunnel shader.
    float raw_flux = std::max( 0.f, sub_bass - m_prevSubBass )
                     + std::max( 0.f, bass - m_prevBass )
                     + std::max( 0.f, low_mid - m_prevLowMid )
                     + std::max( 0.f, mid - m_prevMid )
                     + std::max( 0.f, upper_mid - m_prevUpperMid )
                     + std::max( 0.f, high - m_prevHigh );

    m_prevSubBass = sub_bass;
    m_prevBass = bass;
    m_prevLowMid = low_mid;
    m_prevMid = mid;
    m_prevUpperMid = upper_mid;
    m_prevHigh = high;

    m_sFlux = 0.7f * m_sFlux + 0.3f * raw_flux;
    float spectral_flux = std::min( m_sFlux / 0.15f, 1.f );

    // ---- Spectral-flux variance over ~1 s ("restlessness") ----
    m_fluxHistory[m_fluxIdx] = spectral_flux;
    m_fluxIdx = ( m_fluxIdx + 1 ) % FluxHistLen;
    float f_mean = 0.f;
    for ( float v : m_fluxHistory )
        f_mean += v;
    f_mean /= static_cast<float>( FluxHistLen );
    float f_var = 0.f;
    for ( float v : m_fluxHistory )
    {
        float d = v - f_mean;
        f_var += d * d;
    }
    f_var /= static_cast<float>( FluxHistLen );
    m_sFluxVar = 0.90f * m_sFluxVar + 0.10f * std::min( std::sqrt( f_var ) * 4.f, 1.f );
    frame.out.spectralFlux = spectral_flux;
    frame.out.fluxVariance = m_sFluxVar;
}
