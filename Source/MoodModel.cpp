/*****************************************************************************\
 *                              MoodModel
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of arousal, valence and the timing scale.
 *
 *  @author René Weller
 */

#include "MoodModel.h"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>

void MoodModel::process( AudioFrame &frame )
{
    const float spectral_flux = frame.out.spectralFlux, estimated_bpm = frame.out.estimatedBPM;

    // ---- Arousal & Valence (Russell/Thayer axes) ----
    // Every ingredient and weight below is MEASURED, not guessed: 80 corpus
    // tracks, genre priors as ground truth (death metal IS high-arousal, a slow
    // piano piece is not; a cheerful pop song IS high-valence, a mournful ballad
    // is not). Per-ingredient AUC decided membership, per-track-median p10/p90
    // provide the normalisation anchors. Tools/mood_axes.md has the full tables
    // and how to re-run the sweep.
    //
    // The literature split (PVAN et al.) holds in our data too: arousal lives
    // in rhythm/flux/tempo, valence in harmony/consonance -- and valence is
    // the fundamentally harder axis for every system in the field.
    auto nrm = []( float v, float lo, float hi )
    {
        return std::max( 0.f, std::min( ( v - lo ) / ( hi - lo ), 1.f ) );
    };

    // Arousal: AUC on the corpus -- flux 0.911, rhythm 0.885, tempo 0.849,
    // sharpness 0.802. The old formula's biggest term was the AGC-normalised
    // level at AUC 0.557: the AGC exists to remove exactly the loudness
    // differences that term was supposed to measure, so it measured nothing.
    // The tempo counts as far as there is a rhythm to have one (16.10.2026): the estimate is never forgotten,
    // so an ambient piece after a beat track carried that track's tempo into its arousal -- the corpus ran each
    // clip from a fresh start and never saw it -- and a tremolo that once looked like a beat would do the same.
    float arousal = 0.30f * nrm( spectral_flux, 0.019f, 0.086f )
                    + 0.30f * frame.rhythm
                    + 0.22f * nrm( estimated_bpm, 0.313f, 0.578f ) * std::min( 1.f, 2.f * frame.rhythm )
                    + 0.18f * nrm( frame.out.sharpness, 0.279f, 0.326f );

    // Valence: key clarity 0.753, consonance (1 - roughness) 0.753, and the
    // tonic-third major/minor estimate. Centroid (0.484) and the 6-band SFM
    // (0.452) measured at chance level for valence and are out; both previous
    // dead ingredients are documented at their computation sites.
    // (All three are the last block's: SpectrumAnalysis and HarmonyTracker run later.)
    const float key_clarity = frame.out.keyClarity, roughness = frame.out.roughness, mode = frame.out.musicalMode;
    float       valence = 0.38f * nrm( key_clarity, 0.652f, 0.805f )
                          + 0.38f * ( 1.f - roughness )
                          + 0.24f * mode;

    // Dev hook: KALEIDO_FORCE_MOOD="v,a" pins both axes, so the colour grade
    // and every other mood consumer can be A/B-captured against the SAME
    // track with forced extremes -- the only way to verify a slow, subtle
    // grade on a renderer that is not frame-deterministic.
    {
        static const char *const Forced = getenv( "KALEIDO_FORCE_MOOD" );
        if ( const char *comma = Forced ? strchr( Forced, ',' ) : nullptr )
        {
            valence = std::clamp( static_cast<float>( atof( Forced ) ), 0.f, 1.f );
            arousal = std::clamp( static_cast<float>( atof( comma + 1 ) ), 0.f, 1.f );
        }
    }

    // KALEIDO_MOOD_DEBUG=1 prints the mood model's ingredients once a second.
    // Same lesson as the speech gate: a composite score can sit at a plausible
    // value while half its inputs are dead, and only the ingredients show it.
    {
        static const bool Dbg = getenv( "KALEIDO_MOOD_DEBUG" ) != nullptr;
        static int        dbg_n = 0;
        if ( Dbg && ( ++dbg_n % 100 ) == 0 )
            fprintf( stderr,
                     "MOOD val=%.3f aro=%.3f | mode=%.3f keyClar=%.3f centroid=%.3f "
                     "sfm=%.3f rough=%.3f roughRaw=%.4f rhythm=%.3f | nLvl=%.3f bpmN=%.3f flux=%.3f sharp=%.3f "
                     "ambient=%.3f\n",
                     valence, arousal, mode, key_clarity, frame.out.spectralCentroid,
                     frame.out.spectralFlatness, roughness, frame.roughRaw, frame.rhythm, frame.out.overallLevel,
                     estimated_bpm, spectral_flux, frame.out.sharpness, frame.out.ambientFactor );
    }
    frame.out.arousal = arousal;
    frame.out.valence = valence;

    // ---- Dynamic timing scale (for RenderPipeline / EffectShader) ----
    // Drives how fast scenes/shaders cycle:
    //   timingScale < 1 → ALL times scaled longer (longer solos, slower cross-fades)
    //   timingScale > 1 → times shortened (quicker cuts)
    // The beat-mode end now tracks arousal, so a calm song cycles gently while an
    // energetic track cuts fast; ambient/drone collapses to very long holds.
    // Range: ~0.10 (pure drone) .. ~2.8 (fast, high-arousal beat music).
    // Tempo is now a primary driver, so faster music = shorter scenes AND shorter
    // cross-fades (both are divided by timingScale in RenderPipeline), arousal adds
    // intensity on top.  estimatedBPM is normalised 0..1 over 40..200 BPM.
    float beat_scale = 0.7f + 0.9f * arousal + 1.2f * estimated_bpm; // 0.7 .. ~2.8
    float timing_scale = beat_scale * ( 1.f - frame.out.ambientFactor )
                         + 0.10f * frame.out.ambientFactor; // ambient: down to 0.10×
    // Smooth slowly so transitions aren't abrupt
    float prev_timing_scale = frame.out.timingScale;
    timing_scale = 0.998f * prev_timing_scale + 0.002f * timing_scale;
    frame.out.timingScale = timing_scale;
}
