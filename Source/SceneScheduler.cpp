/*****************************************************************************\
 *                              SceneScheduler
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of SceneScheduler: initial random pick, the effect/combine Solo-Fade state machines, musical
 *  trigger handling, and the mood-weighted rejection-sampling selection.
 *
 *  @author René Weller
 */

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>

#include "SceneScheduler.h"
#include "EffectShader.h"

/** Below this timing scale the music is a drone or close to it (Tick::timingScale: 0.1 a pure drone, 0.7 and more a
 * beat). */
static constexpr float DroneTiming = 0.45f;

float SceneScheduler::fadeCeiling( float configSecs )
{
    return std::clamp( 10.f + 0.3f * ( configSecs - 15.f ), 10.f, 20.f ); // the entries' own fades: 15..50 s
}

/**  Enable/disable review mode (alphabetical walk, fixed ReviewSoloSecs per scene).
 *
 * The parameter is documented in SceneScheduler.h. Besides flipping the
 * mode, this publishes the span to EffectShader (ReviewSoloSecs while on,
 * 0 when off) so `sceneProgress` normalises over the time a scene is
 * actually SHOWN here rather than over its rolled solo span -- otherwise a
 * staged scene never finishes its arc on the bench.
 **/
void SceneScheduler::setReviewMode( bool on )
{
    m_reviewMode = on;
    publishReview();
}

/**  The review walk's span: ReviewSoloSecs, or longer where a measuring run pins the scenes' span (KALEIDO_SOLO_SECS).
 *
 * Without it a sweep that holds each scene for 48 s had every one of them taken away after 25 and begun anew, so
 * its later pictures showed the scene's beginning again (27.12.2026).
 *
 * @return
 *   Seconds.
 **/
static float reviewSoloSecs()
{
    static const int Pinned = qEnvironmentVariableIntValue( "KALEIDO_SOLO_SECS" );
    return std::max( SceneScheduler::ReviewSoloSecs, static_cast<float>( Pinned ) );
}

void SceneScheduler::publishReview() const
{
    EffectShader::M_ReviewSolo = m_reviewMode ? reviewSoloSecs() : 0.f;
}

// Basename of a fragment path, and a case-insensitive comparison of two (the review order).
/**  Return the basename (after the last slash/backslash) of a fragment path.
 *
 * @param p  Path string (may be null). (in)
 *
 * @return
 *   Pointer into @p p at the basename, or "?" if @p p is null.
 **/
static const char *fragBase( const char *p )
{
    if ( !p )
        return "?";
    const char *b = p;
    for ( const char *c = p; *c; ++c )
        if ( *c == '\\' || *c == '/' )
            b = c + 1;
    return b;
}

/**  Which review BLOCK a scene belongs to: the flat scenes first, the 3D ones after.
 *
 * @param p  Fragment path. (in)
 *
 * @return
 *   0 for Scene2D (and anything else), 1 for Scene3D.
 *
 *  A review pass compares like with like. Walking one alphabetical list across
 *  both folders interleaves a fullscreen fractal with a lit 3D model every
 *  couple of scenes, and the eye spends its time re-adjusting instead of
 *  judging. Two blocks, each alphabetical inside, keeps the comparison honest.
 **/
static int reviewBlock( const char *p )
{
    return ( p && ( strstr( p, "Scene3D" ) || strstr( p, "scene3d" ) ) ) ? 1 : 0;
}

/**  Case-insensitive "basename of a < basename of b" comparator for the review-mode sort.
 *
 * @param a  First fragment path. (in)
 * @param b  Second fragment path. (in)
 *
 * @return
 *   True if basename(a) sorts before basename(b).
 **/
static bool baseLess( const char *a, const char *b )
{
    const int ba = reviewBlock( a ), bb = reviewBlock( b );
    if ( ba != bb )
        return ba < bb;
    const char *x = fragBase( a ), *y = fragBase( b );
    while ( *x && *y )
    {
        int cx = std::tolower( static_cast<unsigned char>( *x ) ),
            cy = std::tolower( static_cast<unsigned char>( *y ) );
        if ( cx != cy )
            return cx < cy;
        ++x;
        ++y;
    }
    return *y != 0;
}

/**  Roll the initial act/next effect and combine picks and start both clocks.
 *
 * Mirrors the old inline start() block, including its slightly different
 * (looser) complexity budgets for the very first pick: 12 for the texture
 * pair alone, 20 once the combine pair is added in. Each pick is a bounded
 * rejection-sampling loop (up to #MaxSearch tries) that requires useShader()
 * and, for "next", a distinct index from "act" within the complexity budget
 * (pickScene()). Before the picks it sorts the walking chain labs out of the
 * ordinary pool (when the preset asks for a lab share), sizes the no-repeat
 * memory and takes over the memory a previous run left (setHistory()), so
 * the first scenes of a session come from outside it too.
 **/
void SceneScheduler::reset()
{
    const std::vector<EffectShader *> &tex = *m_textures;
    // Which entries are walking chain labs, and how many hand-made scenes the
    // preset has (by shader file: a mesh family is one scene).  The memory
    // holds three quarters of them and leaves at least two free.
    m_isLab.assign( tex.size(), 0 );
    std::vector<std::string> regular, labs;
    for ( unsigned int i = 0; i < tex.size(); ++i )
    {
        const std::string name = fragBase( tex[i]->fragmentName() );
        m_isLab[i] = tex[i]->isWalkingLab() ? 1 : 0;
        std::vector<std::string> &into = ( m_isLab[i] && m_labClock.target() > 0.f ) ? labs : regular;
        if ( std::find( into.begin(), into.end(), name ) == into.end() )
            into.push_back( name );
    }
    m_labsScheduled = !labs.empty();
    m_voyage.clear();
    for ( unsigned int i = 0; i < tex.size(); ++i )
        if ( !tex[i]->voyage().empty() )
            m_voyage.add( i, tex[i]->voyage(), fragBase( tex[i]->fragmentName() ) );
    for ( unsigned int i = 0; i < tex.size(); ++i )
        if ( !tex[i]->route().empty() )
            m_voyage.addLong( i, tex[i]->route(), fragBase( tex[i]->fragmentName() ) );
    m_labTrip.clear();
    for ( unsigned int i = 0; i < tex.size(); ++i )
        if ( tex[i]->probability() > 0.f && tex[i]->canStandWhole() )
            m_labTrip.add( i, fragBase( tex[i]->fragmentName() ) );
    m_wholeAsked = -1.f;
    m_voyage.restore( m_pendingStories ); // after the last scene, so a story of a ship that is gone is left out
    m_pendingStories.clear();
    m_labFiles = labs.size();
    // A lab's mean stay, for the lab clock's step (a walking lab's solo is not scaled by the music's timing).
    {
        float sum = 0.f;
        int   count = 0;
        for ( unsigned int i = 0; i < tex.size(); ++i )
            if ( m_isLab[i] )
            {
                sum += 0.5f * static_cast<float>( tex[i]->minTimeSolo() + tex[i]->maxTimeSolo() );
                ++count;
            }
        m_labClock.setLabStay( count > 0 ? sum / static_cast<float>( count ) : 0.f );
        m_labTrip.setStay( count > 0 ? sum / static_cast<float>( count ) : 0.f );
    }
    const size_t n = regular.size();
    m_recent.setCapacity( n > 2 ? std::min( n * 3 / 4, n - 2 ) : 0 );
    m_recent.assign( m_pendingHistory );
    m_pendingHistory.clear();
    m_lastLab.clear();
    m_shownSecs = 0.f;
    if ( m_labsScheduled )
        fprintf( stderr,
                 "SCHED %zu scenes, no-repeat memory %zu (%zu stored); %zu lab file(s) at %.0f %% of the time\n", n,
                 m_recent.capacity(), m_recent.size(), m_labFiles, 100.f * m_labClock.target() );

    publishReview();

    // Initial random pick - the old start() block (including the slightly
    // different complexity budgets 12 and 20 of the first pick).
    m_actTexture = pickScene( -1, true );
    noteTextureShown( m_actTexture );
    m_nextTexture = pickScene( static_cast<int>( m_actTexture ), true );
    m_nextHow = "start";

    // KALEIDO_SEED: the first scene rolls its own seeded stream too.  It does not
    // pass through resetParameters() otherwise, and keeps the rolls made while
    // loading -- from the global stream, which depends on how many presets were
    // loaded before it (another hidden preset in the folder changed the roll).
    static const bool Seeded = getenv( "KALEIDO_SEED" ) != nullptr;
    if ( Seeded )
        ( *m_textures )[m_actTexture]->resetParameters();
    m_texFadeDur = static_cast<float>( ( *m_textures )[m_actTexture]->getTimeSolo() );

    for ( unsigned int i = 0; i < MaxSearch; ++i )
    {
        m_actFx = rand() % m_fxShaders->size();
        if ( ( *m_fxShaders )[m_actFx]->useShader() )
            break;
    }
    // NOTE: unlike the texture pick above, this deliberately does NOT exclude
    // m_nextFx == m_actFx -- see the long comment on the identical pick in
    // beginFxSolo() for why forbidding a dominant-probability FX (e.g.
    // FxPlain at probability=1.0) from following itself mathematically caps
    // it at ~50%, regardless of its configured probability.
    for ( unsigned int i = 0; i < MaxSearch; ++i )
    {
        m_nextFx = rand() % m_fxShaders->size();
        if ( ( ( ( *m_textures )[m_actTexture]->getComplexity() + ( *m_textures )[m_nextTexture]->getComplexity()
                 + ( *m_fxShaders )[m_actFx]->getComplexity() + ( *m_fxShaders )[m_nextFx]->getComplexity() )
               < ComplexityBudget )
             && ( *m_fxShaders )[m_nextFx]->useShader() )
            break;
    }

    if ( Seeded )
        ( *m_fxShaders )[m_actFx]->resetParameters();
    m_fxFadeDur = static_cast<float>( ( *m_fxShaders )[m_actFx]->getTimeSolo() );

    m_texState = 0;
    m_fxState = 0;
    m_fxRunOn = false;
    m_texInterp = 1.f;
    m_fxInterp = 1.f;
    restart( m_clockEffectTexture );
    restart( m_clockEffectFx );
}

// Remote scene browser: jump DIRECTLY to scene idx (the same immediate path
// as a manual 'n' cut, but with a chosen target instead of a random roll).
/**  Jump directly to effect index @p idx (remote scene browser).
 *
 * Takes the same immediate path as a manual 'n' cut (forceEffectChange).
 * m_nextTexture is decided one fade cycle in advance (rolled/forced at the
 * PREVIOUS fade's end, see beginSolo()) -- while idle (Solo),
 * that value is just sitting there waiting for the next fade to start, so
 * it is safe and correct to overwrite it right here for an immediate jump
 * to @p idx. A jump to the scene on screen starts no fade: that scene keeps
 * running as it is (tick()). Mid-fade, the current fade is already committed to its
 * outgoing/incoming pair (retargeting it would jump the interpolation), so
 * @p idx is instead queued in m_forcedNextTexture and only applied once
 * that fade finishes, exactly as before. The parameter is documented in
 * SceneScheduler.h (an out-of-range @p idx or a missing attach() is
 * silently ignored).
 **/
void SceneScheduler::forceScene( int idx )
{
    if ( !m_textures || idx < 0 || idx >= static_cast<int>( m_textures->size() ) )
        return;
    if ( m_texState == 0 )
    {
        m_nextTexture = idx;
        m_nextHow = "forced";
        m_forcedNextTexture = -1;
    }
    else
        m_forcedNextTexture = idx;
    m_forceEffectChange = true;
    m_forceIsManual = true;
}

/**  Force the next combine-effect (overlay) to @p idx.
 *
 * The parameter is documented in SceneScheduler.h (an out-of-range @p idx
 * or a missing attach() is ignored).
 * Bypasses the complexity budget, the mood filter and the mesh-calm rule:
 * an FX sweep exists to SEE the one that was asked for, including the ones
 * those filters would normally veto.
 **/
void SceneScheduler::forceFx( int idx )
{
    if ( !m_fxShaders || idx < 0 || idx >= static_cast<int>( m_fxShaders->size() ) )
        return;
    m_forcedNextFx = idx;
    m_forceFxChange = true;
    m_forceFxIsManual = true;
}

/**  Tells whether a combine/FX shader is "calm" enough to run over a loaded mesh model.
 *
 * @param fragPath  Fragment-shader path of the FX candidate (EffectShader::fragmentName(); any directory prefix,
 *                  either separator) -- only its basename is compared. nullptr yields false. (in)
 *
 * @return
 *   True if the basename is on the calm allow-list, false for every other or unknown FX.
 *
 * FX that are welcome over a loaded model. The first cut of this rule forced
 * FxPlain outright, which threw away every harmless overlay along with the
 * harmful ones; what actually matters is only whether the overlay DISPLACES
 * the scene image over time (zoom pulses, shakes, warps, wobbles -- a
 * full-frame displacement moves the model with it, which reads as the object
 * twitching). Colour grades, halftone/mosaic stylisations, depth fog, rim
 * light and godrays sample the scene at rest and may pulse their LIGHT as
 * much as they like -- that is the background carrying the beat, by design.
 * Classified by reading all 29 fragment sources; a new FX defaults to NOT
 * calm until someone reads it and adds it here -- the safe direction.
 * Deliberately absent: FxLens (displaces even if statically) and
 * FxOilPaintFlow (its brush field flows over time).
 **/
static bool isMeshCalmFx( const char *fragPath )
{
    if ( !fragPath )
        return false;
    const char *base = fragPath;
    for ( const char *q = fragPath; *q; ++q )
        if ( *q == '\\' || *q == '/' )
            base = q + 1;
    static const char *calm[] = {
        "FxPlain.frag",
        "FxGrey.frag",
        "FxDarkRed.frag",
        "FxAmbientOcclusion.frag",
        "FxDepthField.frag",
        "FxDepthFog.frag",
        "FxEdgeInk.frag",
        "FxRimLight.frag",
        "FxSunShafts.frag",
        "FxLichtenstein.frag",
        "FxOilPaint.frag",
        "FxHexagon.frag",
        "FxKaleidoscope.frag", // real mirrors: the model stands behind them undistorted, the chamber wanders slowly
    };
    for ( const char *c : calm )
        if ( strcmp( base, c ) == 0 )
            return true;
    return false;
}

/**  Tells whether a scene's progress is something that is made, and may be finished sooner for a drop.
 *
 * @param scene  The scene. (in)
 *
 * @return
 *   False for a scene with a loaded model, whose progress is a way that a ship or the eye goes: bent onto a drop, the
 *   ship races through the picture, and hangs at its edge until the scene is over when the drop does not come
 *   (26.12.2026).  True for the few models that are put together, poured or launched.
 **/
static bool progressBuilds( const EffectShader *scene )
{
    static const char *made[] = { "Assembly.frag", "ExplodedViewDiagram.frag", "MeshDominoWave.frag",
                                  "MeshFoundryPour.frag", "MeshRocketLaunch.frag", "MeshSandSculpture.frag" };
    if ( !scene->isMeshScene() )
        return true;
    for ( const char *c : made )
        if ( strcmp( fragBase( scene->fragmentName() ), c ) == 0 )
            return true;
    return false;
}

/**  Tells whether an overlay is only light and air: what may lie over the long tale of one ship (VoyagePlanner).
 *
 * @param fragPath  Fragment-shader path of the overlay. nullptr yields false. (in)
 *
 * @return
 *   False for all that makes a drawing, a print or a painting of the scene.
 **/
static bool isLightFx( const char *fragPath )
{
    static const char *light[] = { "FxPlain.frag", "FxAmbientOcclusion.frag", "FxDepthField.frag",
                                   "FxDepthFog.frag", "FxRimLight.frag", "FxSunShafts.frag" };
    if ( !fragPath )
        return false;
    for ( const char *c : light )
        if ( strcmp( fragBase( fragPath ), c ) == 0 )
            return true;
    return false;
}

/**  Tells whether a transition suits two scenes of a journey among ships (VoyagePlanner).
 *
 * @param fragPath  Fragment-shader path of the transition. nullptr yields false. (in)
 *
 * @return
 *   True for the fades by light, focus, depth and mist.  One that tears the picture into cells, stripes, tiles or
 *   its own parts says that this is a picture, where the eye has just been outside in the dark: after the freighter's
 *   bridge LaceVeilOverlayFade "does not fit at all" (user, 26.12.2026).  The same goes for round windows on the next
 *   scene, for grain, and for copies that fly apart.  A new transition does not suit until somebody adds it.
 **/
static bool suitsJourney( const char *fragPath )
{
    static const char *calm[] = {
        "AfterimageHandoffHalo.frag", "BlurThrough.frag", "CloudShadowPass.frag", "Crossfade.frag", "DepthDusk.frag",
        "DepthFocusPull.frag", "DepthFogWall.frag", "DepthWorldsMerge.frag", "DetailLayerSwapFirst.frag",
        "DipToDark.frag", "DoubleExposure.frag", "DreamyBokehBloom.frag", "FogBankLayerSwap.frag",
        "HighlightBloomReveal.frag", "LensBreathingRefocusSettle.frag", "Luminance.frag", "MistRiseVeil.frag",
        "MotifGlow.frag", "NeutralGreyBridgeMix.frag", "PolarizerRotationFade.frag", "PyramidDescentRefocus.frag",
        "RackFocusBokehSwap.frag", "SaturationDrainBridge.frag", "ShadowLiftCrossing.frag",
        "SmokeTurbulenceDrift.frag", "SoftMatteDriftMask.frag" };
    if ( !fragPath )
        return false;
    for ( const char *c : calm )
        if ( strcmp( fragBase( fragPath ), c ) == 0 )
            return true;
    return false;
}

/**  Tells whether an overlay is the one that puts mirrors in front of the scene.
 *
 * @param fragPath  Fragment-shader path of the overlay. nullptr yields false. (in)
 *
 * @return
 *   True for FxKaleidoscope.
 **/
static bool isMirrorFx( const char *fragPath )
{
    return fragPath && strcmp( fragBase( fragPath ), "FxKaleidoscope.frag" ) == 0;
}

/**  Tells whether a scene gains by mirrors in front of it (see SceneScheduler.h).
 *
 * Ships, stations and rooms do most; a flat scene has to be a full picture (its show value, where the preset gives
 * one, and some life).  A scene that is a kaleidoscope, a mandala or a rosette itself has its own mirrors: two
 * symmetries over each other spoil both.  A lab makes its own forms.
 **/
bool SceneScheduler::suitsMirrors( unsigned int idx ) const
{
    const std::vector<EffectShader *> &tex = *m_textures;
    if ( idx >= tex.size() || ( idx < m_isLab.size() && m_isLab[idx] ) || tex[idx]->walksWithMusic() )
        return false;
    if ( m_voyage.longStayOf( idx ) > 0.f ) // half an hour's tale of one ship is told without mirrors
        return false;
    const char *name = fragBase( tex[idx]->fragmentName() );
    if ( !name )
        return false;
    static const char *own[] = { "Kaleid", "Mirror", "Mandala", "Rosette", "Rosace",
                                 "RoseWindow", "Symmetr", "Lab2D", "Lab3D" };
    for ( const char *o : own )
        if ( strstr( name, o ) )
            return false;
    if ( tex[idx]->is3D() || tex[idx]->isMeshScene() )
        return true;
    return tex[idx]->getComplexity() >= 2 && ( tex[idx]->interest() == 0 || tex[idx]->interest() >= 6 );
}

/**  Takes the mirrors away from a scene that does not suit them: the overlay to come becomes the pass-through, and one
 * on screen fades out like any other change of the overlay.
 *
 * The overlay is rolled a cycle ahead and stays over changes of the scene, so the roll alone cannot see what will
 * stand behind it.  Without a pass-through in the preset nothing happens.
 **/
void SceneScheduler::keepMirrorsToTheirScenes()
{
    const std::vector<EffectShader *> &comb = *m_fxShaders;
    const bool                         shown = isMirrorFx( comb[m_actFx]->fragmentName() );
    if ( ( !shown && !isMirrorFx( comb[m_nextFx]->fragmentName() ) ) || m_forcedNextFx >= 0 || m_fxState != 0
         || m_fxRunOn || ( suitsMirrors( m_actTexture ) && ( m_texState == 0 || suitsMirrors( m_nextTexture ) ) ) )
        return;
    for ( unsigned int i = 0; i < comb.size(); ++i )
    {
        const char *base = comb[i]->fragmentName() ? fragBase( comb[i]->fragmentName() ) : nullptr;
        if ( !base || strcmp( base, "FxPlain.frag" ) != 0 )
            continue;
        m_nextFx = i;
        if ( shown && !m_pendingFxChange && !m_forceFxChange )
        {
            m_forceFxChange = true;
            m_forceFxSoft = true;
        }
        return;
    }
}

/**  Find a registered transition shader by fragment basename.
 *
 * Parameter and return value are documented in SceneScheduler.h (e.g.
 * "Crossfade.frag"; -1 if not registered). Compares only the basename
 * (text after the last path separator, either '\\' or '/') so the
 * dramaturgy hooks ("Shatter.frag" on a drop, the Portal depth gate) stay
 * independent of how the preset spelled the path.
 **/
int SceneScheduler::findTransition( const char *basename ) const
{
    if ( !m_transitions || !basename )
        return -1;
    for ( unsigned int i = 0; i < m_transitions->size(); ++i )
    {
        const char *frag = ( *m_transitions )[i]->fragmentName();
        if ( !frag )
            continue;
        const char *b = frag;
        for ( const char *p = frag; *p; ++p )
            if ( *p == '\\' || *p == '/' )
                b = p + 1;
        if ( strcmp( b, basename ) == 0 )
            return static_cast<int>( i );
    }
    return -1;
}

/**  Tells whether texture @p idx was shown within the no-repeat memory.
 *
 * The memory holds three quarters of the preset's scenes and leaves at least
 * two free, so a small preset still has scenes to choose from.  Parameter and
 * return value are documented in SceneScheduler.h.
 **/
bool SceneScheduler::isRecentTexture( unsigned int idx ) const
{
    // By SHADER, not by entry: a mesh family registers one entry per model
    // (ShipFlyby 29, Hologram 26, ...), and "ShipFlyby again, other ship"
    // is still ShipFlyby again -- the probe run showed it nine times in
    // twelve minutes while every single entry was inside the window.
    const std::vector<EffectShader *> &tex = *m_textures;
    if ( idx >= tex.size() )
        return false;
    return m_recent.contains( fragBase( tex[idx]->fragmentName() ) );
}

/**  Records that texture @p idx is on screen.
 *
 * A walking lab under a lab share stays out of the memory -- the labs never
 * run out, and the memory would hold them back for hours -- and only becomes
 * the last lab, so the next lab is another file.  The parameter is documented
 * in SceneScheduler.h.
 **/
void SceneScheduler::noteTextureShown( unsigned int idx )
{
    const std::vector<EffectShader *> &tex = *m_textures;
    if ( idx >= tex.size() )
        return;
    const char *name = fragBase( tex[idx]->fragmentName() );
    m_voyage.noteShown();
    m_voyage.setClock( m_logClock );
    m_labTrip.noteShown();
    if ( m_labsScheduled && idx < m_isLab.size() && m_isLab[idx] )
        m_lastLab = name;
    else
        m_recent.push( name );
}

/**  Rolls the scene to follow scene @p act.
 *
 * Without a lab share every entry is in the pool, exactly as before (the
 * random stream is untouched).  With one the lab clock first decides between
 * the walking labs and the hand-made scenes, and only that pool is searched:
 * a lab that is not the last lab's file, or a scene outside the no-repeat
 * memory -- both conditions for the first two thirds of the search only, so a
 * narrow pool still finds a scene.  The other conditions are the old ones:
 * not @p act, the complexity budget, useShader() and moodAccept().  An entry
 * that a ship's story alone calls (probability 0) is in no pool: it would
 * take tries from the others, and the search would run dry more often.
 * Parameters and return value are documented in SceneScheduler.h.
 **/
unsigned int SceneScheduler::pickScene( int act, bool initial )
{
    const std::vector<EffectShader *> &tex = *m_textures;
    const std::vector<EffectShader *> &comb = *m_fxShaders;
    const unsigned int                 n = static_cast<unsigned int>( tex.size() );
    if ( n == 0 )
        return 0;
    const bool                act_lab = act >= 0 && static_cast<unsigned int>( act ) < m_isLab.size()
                                        && ( m_isLab[act] || m_labTrip.at( static_cast<unsigned int>( act ) ) );
    const bool want_lab = m_labsScheduled
                          && m_labClock.wantLab( act_lab,
                                                 static_cast<float>( rand() ) / static_cast<float>( RAND_MAX ) );
    const bool                every = !m_labsScheduled
                                      && std::none_of( tex.begin(), tex.end(), []( const EffectShader *s )
    { return s->probability() <= 0.f; } );
    std::vector<unsigned int> pool;
    for ( unsigned int i = 0; !every && i < n && i < m_isLab.size(); ++i )
        if ( ( !m_labsScheduled || ( m_isLab[i] != 0 ) == want_lab ) && tex[i]->probability() > 0.f )
            pool.push_back( i );

    unsigned int pick = 0;
    for ( unsigned int i = 0; i < MaxSearch; ++i )
    {
        pick = pool.empty() ? rand() % n : pool[rand() % pool.size()];
        if ( m_bannedFor && m_bannedFor( tex[pick]->fragmentName() ) )
            continue; // "never again", for the whole search
        // Nothing from the memory (a lab: not the last lab's file), unless the
        // search is running dry (a small preset, a narrow filter).
        if ( i < MaxSearch * 2 / 3
             && ( want_lab ? ( m_labFiles > 1 && m_lastLab == fragBase( tex[pick]->fragmentName() ) )
                           : isRecentTexture( pick ) ) )
            continue;
        // No more preference for STAGED scenes (sceneProgress) when the
        // tension rises (29.09.2026).  The rule was meant to lay their climax
        // onto the drop, but pulled forward exactly the scenes that tend to be
        // the calm, boring ones in the programme -- 51 % of all changes for
        // 12 % of the catalogue.  If a staged scene happens to be running,
        // setClimaxIn() still bends its arc onto the drop; it is not picked
        // for it.
        if ( static_cast<int>( pick ) == act )
            continue;
        if ( act >= 0 )
        {
            const unsigned int sum = initial ? tex[act]->getComplexity() + tex[pick]->getComplexity()
                                             : tex[act]->getComplexity() + tex[pick]->getComplexity()
                                                   + comb[m_actFx]->getComplexity() + comb[m_nextFx]->getComplexity();
            if ( sum >= ( initial ? ComplexityBudgetInitial : ComplexityBudget ) )
                continue;
        }
        if ( tex[pick]->useShader() && ( initial || moodAccept( tex[pick] ) ) )
            break;
    }
    // Unlucky to the end on the scene on screen: the next one of the pool.
    if ( static_cast<int>( pick ) == act )
    {
        if ( pool.size() > 1 )
            pick = pool[( static_cast<size_t>( std::find( pool.begin(), pool.end(), pick ) - pool.begin() ) + 1 )
                        % pool.size()];
        else if ( pool.empty() )
            pick = ( pick + 1 ) % n;
    }
    if ( want_lab )
        fprintf( stderr, "SCHED lab share %.0f %% (asked %.0f %%) -> %s\n", 100.f * m_labClock.share(),
                 100.f * m_labClock.target(), tex[pick]->fragmentName() );
    return pick;
}

/**  Rolls a scene for a predicted drop (see SceneScheduler.h).  Only hand-made 2D scenes: a 3D or mesh scene is not
 * prebuilt (RenderPipeline compiles the next 2D scene ahead), and a walking lab walks instead of being cut to.
 **/
int SceneScheduler::pickSpectacle( int act, bool readyOnly )
{
    const std::vector<EffectShader *> &tex = *m_textures;
    const std::vector<EffectShader *> &comb = *m_fxShaders;
    std::vector<unsigned int>          pool;
    for ( unsigned int i = 0; i < tex.size(); ++i )
        if ( tex[i]->interest() >= SpectacleInterest && !tex[i]->is3D() && !tex[i]->isMeshScene()
             && !tex[i]->walksWithMusic() && static_cast<int>( i ) != act && !( i < m_isLab.size() && m_isLab[i] )
             && tex[i]->probability() > 0.f
             && !( m_bannedFor && m_bannedFor( tex[i]->fragmentName() ) )
             && !( readyOnly ? m_recent.containsLast( fragBase( tex[i]->fragmentName() ), DropRepeatSpan )
                             : isRecentTexture( i ) )
             && !( readyOnly && m_readyFor && !m_readyFor( i ) ) )
            pool.push_back( i );
    if ( pool.empty() )
        return -1;
    for ( unsigned int k = 0; k < MaxSearch; ++k )
    {
        const unsigned int pick = pool[rand() % pool.size()];
        if ( act >= 0
             && tex[act]->getComplexity() + tex[pick]->getComplexity() + comb[m_actFx]->getComplexity()
                        + comb[m_nextFx]->getComplexity()
                    >= ComplexityBudget )
            continue;
        if ( tex[pick]->useShader() && moodAccept( tex[pick] ) )
            return static_cast<int>( pick );
    }
    return -1;
}

// Mood-based selection bias - two components:
//   1. Busyness: the shader's complexity -- its measured restlessness (Tools/sync_scene_measures.py) -- should
//      roughly match the arousal.
//   2. Mood TAGS (config mood="dark,bright,calm,aggressive"): bonus on a
//      match, malus on a clear contradiction; untagged shaders stay
//      neutral.  Probabilistic - a bias, not a hard filter.
/**  Probabilistic mood-based accept test for a selection candidate.
 *
 * Combines three signals into an acceptance probability, then rolls a
 * uniform random draw against it: (1) busyness match, how close the
 * shader's complexity is to an arousal-derived target of 1..10; (2) the
 * learned taste multiplier from tasteOf(); (3) mood-tag bonus/malus for
 * bright/dark/aggressive/calm tags weighted by valence/arousal/ambient.
 * A floor (0.05..0.15, scaled down further for disliked shaders) keeps
 * every shader reachable — this is a bias, never a hard exclusion.
 * Parameter and return value are documented in SceneScheduler.h: @p s is
 * the candidate effect or combine shader, and the result is true when the
 * uniform random draw falls below the computed acceptance probability.
 **/
bool SceneScheduler::moodAccept( EffectShader *s ) const
{
    float target = 1.f + m_lastArousal * 9.f; // desired busyness 1..10
    float diff = fabsf( static_cast<float>( s->getComplexity() ) - target ) / 9.f;
    float accept = 1.f - 0.6f * diff; // closer match -> likelier

    // Learned taste (skip-malus / favourite-bonus, persisted by the caller).
    accept *= tasteOf( s->fragmentName() );

    unsigned int f = s->moodFlags();
    if ( f )
    {
        float bonus = 0.f;
        if ( f & EffectShader::MOOD_BRIGHT )
            bonus += ( m_lastValence - 0.5f ) * 0.8f;
        if ( f & EffectShader::MOOD_DARK )
            bonus += ( 0.5f - m_lastValence ) * 0.8f;
        if ( f & EffectShader::MOOD_AGGRESSIVE )
            bonus += ( m_lastArousal - 0.5f ) * 0.8f + ( 0.3f - m_lastAmbient ) * 0.4f;
        if ( f & EffectShader::MOOD_CALM )
            bonus += ( 0.5f - m_lastArousal ) * 0.6f + ( m_lastAmbient - 0.3f ) * 0.6f;
        accept += bonus;
    }
    // Floor keeps every shader reachable (never a hard exclusion); a disliked
    // shader gets a lower floor, but never zero.
    float floorv = 0.15f * std::min( tasteOf( s->fragmentName() ), 1.f );
    if ( floorv < 0.05f )
        floorv = 0.05f;
    if ( accept < floorv )
        accept = floorv;
    return ( static_cast<float>( rand() ) / static_cast<float>( RAND_MAX ) ) < accept;
}

/**  Evaluate musical triggers, then advance the effect (texture) Solo/Fade state machine.
 *
 * Trigger handling (novelty, section change with song-structure memory,
 * drop, pin) runs first and only sets/clears the forced-change flags; the
 * actual Solo/Fade transition logic follows and is symmetric with
 * tickFx()'s combine version. Key subtleties:
 *  - Novelty and section triggers are rate-limited by m_noveltyCooldown
 *    (~8 s) so they don't fight the beat-quantised pending mechanism; a
 *    harmonic cut needs a strong jump (> 0.95) and comes at most every 45 s
 *    (the chord changes themselves move the scenes and the labs' walk).
 *  - A recognised, already-known section whose stored shader is already on
 *    screen deliberately does NOT re-apply its stored parameters immediately
 *    (that used to cause a hard mid-shot jump); it only replays them the
 *    NEXT time that shader is faded into, via m_pendingSectionRestore.
 *  - Pending changes are held until the next downbeat (beat quantisation),
 *    but escape via a 2.5 s timeout or a low music-presence gate; a forced
 *    change fires as soon as a short minimum solo time has elapsed (0.6 s
 *    for a person's cut, 2 s for a musical trigger), so cuts never come
 *    back-to-back.  In a calm preset (setSceneFadeMin) a musical trigger is
 *    no forced change: it waits for 20 s of solo and then fades like a
 *    natural change.
 *  - The cross-fade duration is normally the shorter of the two shaders'
 *    configured interpolation times, optionally clamped to ~4 beats when
 *    rhythm confidence is high, then shortened further for staccato
 *    material (logAttackTime). A drop cut overrides all of that afterwards
 *    with either a near-instant hard cut or the shatter transition.
 *  - Section-memory parameter restore happens at FADE START (not fade end)
 *    so the incoming shader blends in already showing the stored look,
 *    instead of snapping to it the instant the fade completes.
 *  - A fade never starts onto the scene on screen (a preset with one scene,
 *    a jump to the scene on screen): that scene keeps running, nothing of it
 *    is rolled anew, and its solo starts over (beginSolo()).
 **/
void SceneScheduler::tick( const Tick &t )
{
    std::vector<EffectShader *> &tex = *m_textures;
    std::vector<EffectShader *> &comb = *m_fxShaders;
    m_logClock += t.dt; // KALEIDO_FADE_LOG's time stamp, and the pause between two long routes

    // Musical novelty: a strong harmonic / section change (a drop, a key
    // change) forces an early cross-fade - rate-limited, only while music
    // actually plays.
    // A trigger that lands WHILE a cross-fade is already running must not
    // queue a SECOND change: the fade in flight already is the scene change
    // the music asked for.  Forcing another one made the freshly faded-in
    // scene get cut away again after the 0.6 s minimum solo -- the reported
    // "scene flashes in for a fraction of a second and is replaced".
    const bool mid_fade = ( m_texState != 0 );
    // A bench -- the review walk of the Test* presets, or the web remote's rating walk -- holds every scene for a
    // fixed span: no musical cut, no phrase wait, no fade floor.
    const bool bench = m_reviewMode || m_rateSecs > 0.f;
    // Every preset in the folder is parsed at the start, and the span is one for the whole program: a hidden Test*
    // preset, the last in the alphabet, set the progress of all shows to 25 seconds -- a ship was through the picture
    // by then and hung at its edge for the rest of the scene (26.12.2026).  The show that runs says what holds.
    publishReview();

    // Screen time of the scene on screen, for the lab clock (a stall counts
    // at most a second: the books are kept for hours, not frames).
    if ( t.dt > 0.f )
        m_shownSecs += t.dt < 1.f ? t.dt : 1.f;

    // Only a strong harmonic jump (a key change, an abrupt new harmony) cuts,
    // and at most every 45 s: since the harmonic change measures chord changes
    // (16.10.2026) a song's every chord crossed the old 0.5, which would have
    // cut its scene every 8 s.  The chord changes themselves go to the scenes
    // and the chain labs' walk.
    m_noveltyCooldown -= t.dt;
    m_harmCutCooldown -= t.dt;
    // THE DROP'S RUN-UP (16.10.2026): the riser and the snare roll at the end of a build-up read as a new section to
    // the analyser, two or three seconds before the drop.  That cut took the scene reserved for the drop, and the
    // drop cut it away again after the two-second minimum, to whatever came next -- in the structure track before
    // every drop (the scene plan run, Kaleidoscope.exe --schedule; Tools/check_schedule.py).  While the tension
    // rises in the last half phrase before the predicted drop, a section or a harmonic jump does not cut: the drop
    // does.  If no drop comes, the scene's own time ends it.  Not in a calm preset, which never cuts on a drop.
    const float beat_secs = 60.f / ( 40.f + 160.f * std::max( t.estimatedBPM, 0.004f ) );
    // A PIECE HEARD BEFORE (26.12.2026, SongMemory): its drops and turning points are known ahead, to half a second.
    const bool knows = !bench && t.turnIn >= 0.f;
    const bool run_up = !bench && m_sceneFadeMin <= 0.f
                        && ( knows ? t.dropIn > 0.f && t.dropIn <= 16.f * beat_secs
                                   : m_regieWarm > 20.f && t.buildUp > 0.45f && t.phraseSecsLeft > 0.f
                                         && t.phraseSecsLeft <= 16.f * beat_secs );
    // ANSWERED: a natural change waits for the phrase and its fade ends on the 8-bar boundary -- where a new section
    // begins.  The analyser names the section a fraction of a second later, and the scene that had just come in for
    // that very boundary was cut away after the two-second minimum (20 of 47 section cuts in the structure track).
    // A section or a harmonic jump within 4 s after a fade ended was answered by that fade, as one during a fade is.
    // In a piece heard before the turns are taken as they come (below); what the analyser finds beside them is none,
    // but for a part that returns.
    const bool answered = !bench && m_texState == 0
                          && ( secsSince( m_clockEffectTexture ) < 4.f || ( knows && !t.sectionKnown ) );
    if ( !bench && !run_up && !answered && m_noveltyCooldown <= 0.f && m_harmCutCooldown <= 0.f
         && t.harmonicChange * t.musicPresence > 0.95f )
    {
        if ( !mid_fade )
        {
            m_forceEffectChange = true;
            m_forceIsSoft = false;
        }
        m_noveltyCooldown = 8.0f; // at most one musical cut every ~8 s
        m_harmCutCooldown = 45.f;
    }
    // DIRECTION: lay the arc onto the drop.  When the tension rises (buildUp
    // above 0.45, rising edge) and a STAGED scene is running (sceneProgress /
    // rig progress), its progress is bent so that the climax lands on the
    // next 8-bar boundary -- that is where the drop falls in dance music.
    // An assembly's last piece then settles on the beat instead of at some
    // point.  Continuous (no jump back), only when the prediction lies in
    // 4..45 s, at most every 20 s.
    m_arcCooldown -= t.dt;
    m_regieWarm += t.dt;
    // After a drop the groove comes back, and the analyzer reads exactly that
    // return as a build-up (edges at 238/243 s after a jump at 222 s on DMT).
    // An arc for a drop that is already over is none: 15 s of rest after
    // every drop.
    if ( t.dropCount != m_lastDropCount )
        m_arcCooldown = ( m_arcCooldown > 15.f ) ? m_arcCooldown : 15.f;
    // For the first 20 s the analyzer reads EVERY groove as a build-up (its
    // 10 s baselines are still climbing: buildUp 0.67 in the intro, 0.43 in
    // the real build-up).  The analyzer itself spares its drop arming the
    // same way.
    // In a piece heard before the drop itself is known, each one is prepared for once, and no other is expected.
    const bool  drop_told = knows && t.dropIn >= 4.f && t.dropIn <= 40.f
                            && std::fabs( m_logClock + t.dropIn - m_dropTold ) > 5.0;
    const float drop_in = drop_told ? t.dropIn : t.phraseSecsLeft;
    if ( drop_told )
        m_dropTold = m_logClock + t.dropIn;
    const bool drop_ahead = drop_told
                            || ( !bench && !knows && m_regieWarm > 20.f && t.buildUp > 0.45f && m_buildUpPrev <= 0.45f
                                 && m_arcCooldown <= 0.f && t.phraseSecsLeft >= 4.f && t.phraseSecsLeft <= 45.f );
    // Not where a ship or the eye travels with the progress: no mass under way gathers speed for a drop.
    if ( drop_ahead && m_actTexture < tex.size() && tex[m_actTexture]->usesProgress()
         && progressBuilds( tex[m_actTexture] ) )
    {
        tex[m_actTexture]->setClimaxIn( drop_in );
        m_arcCooldown = 20.f;
        fprintf( stderr, "REGIE: Bogen auf den Drop in %.1f s%s (%s)\n",
                 drop_in, drop_told ? " (bekanntes Stueck)" : "", tex[m_actTexture]->fragmentName() );
    }
    // SPECTACLE RESERVE (16.10.2026): the scene a drop cuts to was whatever the last fade's end had rolled -- on
    // average the preset's show value (Club 6.7).  On the same predicted drop the next scene is rolled anew from the
    // 2D scenes of interest >= 8 (pickSpectacle()): in the solo only (overwriting the next scene there is safe, as
    // in forceScene()); not in a calm preset (it never cuts on a drop); not over a pending section replay or a
    // remote jump; not while a walking lab is on screen (it walks on instead of cutting).  2D only: a 3D or mesh
    // scene is not prebuilt, and its warm-up would hold the drop's cut back by seconds.  Once per prediction.
    //
    // Two limits (16.10.2026, the scene plan run on the screening track, a groove that turns loud every eight seconds
    // -- a build-up each time, never a drop): a lab waiting as the next scene keeps its turn -- a walking lab takes a
    // drop itself, and overwriting it starved the labs to 0 % of their 40 %; and after two predictions without a drop
    // the reserve rests until a drop comes -- otherwise every fade end in such music rolled a spectacle, and the show
    // was nothing else.
    // A space journey keeps its route (23.12.2026): its drop has the leap to go to, below.
    // A photo's journey through the labs keeps to its labs in the same way (LabJourney).
    const bool voyage = m_voyage.underWay() || ( mid_fade && m_voyage.ahead( m_nextTexture ) ) || m_labTrip.begun()
                        || ( mid_fade && onLabTrip( m_nextTexture ) );
    if ( drop_ahead && !voyage && !m_labTrip.underWay() && m_texState == 0 && m_sceneFadeMin <= 0.f
         && m_pendingSectionRestore < 0 && m_pendingSectionNext < 0 && m_forcedNextTexture < 0 && !m_forceIsManual
         && m_actTexture < tex.size() && !tex[m_actTexture]->walksWithMusic() && !isLab( m_nextTexture )
         && m_missedDrops < 2 )
    {
        const int pick = pickSpectacle( static_cast<int>( m_actTexture ) );
        if ( pick >= 0 )
        {
            m_nextTexture = static_cast<unsigned int>( pick );
            m_nextHow = "spectacle";
            // Until the drop, or one phrase past its prediction: before a song's first drop the phrase grid is not
            // anchored yet, and in the structure track the drop came some 10 s after "in 7.9 s".
            m_spectacleFor = drop_in + 32.f * 60.f / ( 40.f + 160.f * std::max( t.estimatedBPM, 0.5f ) );
            fprintf( stderr, "REGIE: Spektakel fuer den Drop in %.1f s: %s (interest %d)\n", drop_in,
                     tex[m_nextTexture]->fragmentName(), tex[m_nextTexture]->interest() );
        }
        m_arcCooldown = std::max( m_arcCooldown, 20.f );
    }
    m_buildUpPrev = t.buildUp;

    // SECTION change (verse -> chorus -> bridge) + song-structure memory: a
    // RECURRING section (chorus #2 = chorus #1) plays the shader, combine and
    // exact parameters of back then; a NEW one rolls fresh and its look is
    // stored under the id after the change.
    if ( ( run_up || answered ) && t.sectionCount == m_lastSectionCount + 1 )
    {
        if ( run_up )
            fprintf( stderr, "SCHED section id=%d in the drop's run-up (%.1f s to the phrase) -> held for the drop\n",
                     t.sectionId, t.phraseSecsLeft );
        else
            fprintf( stderr, "SCHED section id=%d %.1f s after a change -> answered by it\n", t.sectionId,
                     secsSince( m_clockEffectTexture ) );
        m_noveltyCooldown = 8.0f;
    }
    else if ( !bench && t.sectionCount == m_lastSectionCount + 1 )
    {
        int  id = t.sectionId;
        auto it = m_sectionEffect.find( id );
        // "Known" needs all three: the analyzer RECOGNISED the section by
        // fingerprint (the id alone is a recycled LRU slot and says nothing),
        // we have a look stored under that id, and that look is fresh (stored
        // within this song, not inherited from a set played an hour ago).
        auto st = m_sectionStamp.find( id );
        auto tm = m_sectionTime.find( id );
        bool fresh = st != m_sectionStamp.end()
                     && ( t.sectionCount - st->second ) <= SectionMemorySpan
                     && tm != m_sectionTime.end() && secsSince( tm->second ) < 480.f;
        bool known = t.sectionKnown && ( id >= 0 ) && it != m_sectionEffect.end()
                     && it->second < tex.size() && fresh;
        // On a space journey the section moves the journey on: no replay out of it, and its scenes are not kept as a
        // section's look -- the leap would come back later without the way there.
        fprintf( stderr, "SCHED section id=%d %s%s -> %s\n", id,
                 t.sectionKnown ? "recognised" : "new",
                 ( t.sectionKnown && !known ) ? " (no fresh memory)" : "",
                 voyage ? "the journey goes on" : ( known ? "replay" : "fresh roll" ) );
        known = known && !voyage;
        if ( known && it->second == m_actTexture )
        {
            // The right shader is already on screen.  Formerly the stored
            // parameters were applied here AT ONCE - a hard, unblended jump
            // to a completely different look in the middle of the running
            // picture.  Visual continuity beats replay fidelity: the current
            // look simply stays.
        }
        else
        {
            if ( known )
            {
                auto ic = m_sectionFx.find( id );
                int  fx_target = ( ic != m_sectionFx.end()
                                   && ic->second < comb.size()
                                   && ic->second != m_actFx )
                                     ? static_cast<int>( ic->second )
                                     : -1;

                // Texture/scene slot and combine/FX slot are TWO INDEPENDENT
                // state machines with their own Solo/Fade timing (tick() vs
                // tickFx()) -- each retarget must be guarded by ITS OWN state,
                // not the other one's. Retargeting m_nextTexture while
                // m_texState==1 (or m_nextFx while m_fxState==1) makes the
                // already-visible, currently-blending fade silently swap to a
                // DIFFERENT destination than the one it was rolled for -- the
                // reported "jump to a completely different scene/effect right
                // after a switch" (this exact bug previously existed for BOTH
                // slots sharing one m_texState guard, which incorrectly let a
                // mid-fade COMBINE retarget through whenever the unrelated
                // TEXTURE slot happened to be idle at that moment).
                if ( !mid_fade )
                {
                    m_nextTexture = it->second; // replay that section's shader
                    m_nextHow = "section";
                    m_pendingSectionRestore = id; //   ... with its exact params
                }
                else
                {
                    // Mid-fade: becomes the target of the NEXT change (applied at
                    // this fade's end), but does NOT force that change early --
                    // the scene now fading in gets its full solo first.
                    m_pendingSectionNext = static_cast<int>( it->second );
                    m_pendingSectionNextId = id;
                }

                if ( fx_target >= 0 )
                {
                    if ( m_fxState == 0 && !m_fxRunOn ) // running on, it is a fade to the combine machine
                    {
                        m_nextFx = fx_target;
                        m_forceFxChange = true;
                    }
                    else
                    {
                        m_pendingSectionNextFx = fx_target;
                        m_forceFxChange = true; // consumed once tickFx() is back in Solo, by which point the deferred
                                                // m_nextFx has already been applied at its fade-end
                    }
                }
            }
            else
            {
                m_pendingSectionStore = voyage ? -1 : id; // remember the new look
                // A stale deferred replay (from a section that is over now)
                // must not surface at the next fade-end.
                m_pendingSectionNext = -1;
                m_pendingSectionNextId = -1;
                // Every second fresh section changes the overlay too (a bigger scenery change).  Counted here, not
                // by the section number: the sections held for a drop's run-up or answered by a fade count as well,
                // and in the structure track every fresh one fell on an odd number -- in six hours of Club not one
                // overlay change came from the music (the scene plan run, 22.10.2026).
                if ( ( ++m_freshSections & 1 ) == 0 )
                    m_forceFxChange = true;
            }
            // INTO A CALMER SECTION (22.10.2026): a break, a cut or an outro the score cues name, or a section with
            // less energy, fades in over two to four bars instead of the 0.8 s cut -- the music opens up there; the
            // hard cut is the drop's gesture.
            if ( !mid_fade )
            {
                m_forceEffectChange = true;
                m_forceIsSoft = t.sectionFalls;
            }
            m_forceFxSoft = t.sectionFalls;
        }
        m_noveltyCooldown = 8.0f; // hold off the harmonic hook right after
    }
    m_lastSectionCount = t.sectionCount;

    // DROP: immediate scene cut (still beat-quantised by the pending machinery,
    // but a drop IS a downbeat-scale accent).
    m_secsSinceDrop += t.dt;
    if ( m_spectacleFor > 0.f )
    {
        m_spectacleFor = std::max( 0.f, m_spectacleFor - t.dt );
        // Only before the song's first drop: in music that drops, a prediction a phrase or two early is the rule
        // (psytrance builds for 16..32 bars), and resting after two of them left most drops of real tracks without
        // their reserve (Astrix, Daft Punk, DMT: 0 of 68 drop cuts on a spectacle, the scene plan run, 17.10.2026).
        if ( m_spectacleFor <= 0.f && t.dropCount == m_lastDropCount && !m_dropInSong && ++m_missedDrops == 2 )
            fprintf( stderr, "REGIE: zweimal kein Drop nach der Vorhersage -> keine Spektakel-Reserve bis zum "
                             "naechsten Drop\n" );
    }
    if ( t.dropCount != m_lastDropCount )
    {
        m_missedDrops = 0;
        m_dropInSong = true;
        m_secsSinceDrop = 0.f;
        m_spectacleFor = 0.f;
    }
    if ( !bench && t.dropCount == m_lastDropCount + 1 )
    {
        if ( mid_fade )
        {
            // The change is already under way: land it ON the drop as a hard
            // cut (finish the running fade within ~0.15 s) instead of queuing
            // a second cut right behind it.
            float ts = secsSince( m_clockEffectTexture );
            if ( m_sceneFadeMin <= 0.f && m_texFadeDur > ts + 0.15f )
                m_texFadeDur = ts + 0.15f;
        }
        else
        {
            m_forceEffectChange = true;
            m_forceIsSoft = false;
            m_dropCutPending = true;
            // THE DROP'S SCENE (17.10.2026): the reserve rolls a spectacle on the build-up edge, a phrase grid's
            // prediction ahead -- in long build-ups a phrase too early, and a section cut there took the reserved
            // scene: of 65 drops in Astrix, Daft Punk and DMT none landed on a spectacle (the scene plan run on
            // .screen/music).  A drop whose next scene is a plain roll now picks one itself, among the scenes whose
            // program is built (setReadyCallback()) -- a cut that waited for a compile would miss the beat.  Not over
            // a section replay, a remote jump or a lab (a walking lab takes the drop itself); not in a calm preset.
            const bool rolled = std::strcmp( m_nextHow, "roll" ) == 0 || std::strcmp( m_nextHow, "step" ) == 0
                                || std::strcmp( m_nextHow, "start" ) == 0
                                || ( std::strcmp( m_nextHow, "voyage" ) == 0 && !voyage ); // it has not begun
            // ON A SPACE JOURNEY the drop is the jump: whatever was left of the way there is skipped.
            const int leap = m_voyage.leap();
            if ( leap >= 0 && m_forcedNextTexture < 0 && static_cast<size_t>( leap ) < tex.size() )
            {
                m_nextTexture = static_cast<unsigned int>( leap );
                m_nextHow = "voyage";
                m_pendingSectionRestore = -1;
                fprintf( stderr, "SCHED voyage: the drop goes to the leap, %s\n", tex[leap]->fragmentName() );
            }
            if ( rolled && m_sceneFadeMin <= 0.f && m_actTexture < tex.size() && m_nextTexture < tex.size()
                 && !tex[m_actTexture]->walksWithMusic() && tex[m_nextTexture]->interest() < SpectacleInterest
                 && !isLab( m_nextTexture ) && m_pendingSectionRestore < 0 && m_forcedNextTexture < 0 )
            {
                const int pick = pickSpectacle( static_cast<int>( m_actTexture ), true );
                if ( pick >= 0 )
                {
                    m_nextTexture = static_cast<unsigned int>( pick );
                    m_nextHow = "drop";
                    fprintf( stderr, "REGIE: Drop -> Spektakel %s (interest %d)\n", tex[m_nextTexture]->fragmentName(),
                             tex[m_nextTexture]->interest() );
                }
            }
        }
        m_noveltyCooldown = 8.0f;
    }
    m_lastDropCount = t.dropCount;

    // VJ PIN ('u'): suppress every forced cut while the current look is held.
    if ( t.pinned )
    {
        m_forceEffectChange = false;
        m_forceIsManual = false;
        m_forceFxChange = false;
        m_forceFxIsManual = false;
        m_dropCutPending = false;
        // A pending section store/restore must not attach to some LATER,
        // unrelated switch after unpinning - drop it.
        m_pendingSectionStore = -1;
        m_pendingSectionRestore = -1;
        m_pendingSectionNext = -1;
        m_pendingSectionNextId = -1;
        m_pendingSectionNextFx = -1;
        m_guardEnd = false; // the picture guard holds too
    }

    const bool music_turns = m_forceEffectChange && !m_forceIsManual; // for the hand-over from lab to lab, below
    m_aloneFor = m_texState == 0 ? m_aloneFor + t.dt : 0.f;

    // A chain lab walking with the music takes the music's cues itself: a new
    // section, a drop or a harmonic change walks its chain on (ChainLab::
    // stepWalk()) instead of cutting the scene away, so one lab can carry a
    // whole set.  A manual change ('n', the remote) still goes through, and the
    // entry's solo time still ends the scene.
    if ( m_texState == 0 && m_actTexture < tex.size() && tex[m_actTexture]->walksWithMusic()
         && !m_forceIsManual )
    {
        m_forceEffectChange = false;
        m_dropCutPending = false;
    }

    // ---- Effect state machine: Solo ----
    if ( m_texState == 0 )
    {
        m_texInterp = 1.0;

        float ts = secsSince( m_clockEffectTexture );
        // ONE PHOTO THROUGH SEVERAL LABS (LabJourney.h): the lab hands its photo to the next one while it stands whole,
        // and the music has its say over when that is, not over cutting it away.  The last lab of the journey leaves
        // like any scene, once it has had most of its time.
        const bool on_trip = !bench && !m_forceIsManual && m_labTrip.at( m_actTexture );
        const bool passes_on = on_trip && m_labTrip.next() == static_cast<int>( m_nextTexture );
        const bool hand_over = passes_on && handsOver( t, ts, music_turns );
        if ( passes_on || ( on_trip && ts < 0.6f * m_texFadeDur ) )
        {
            m_forceEffectChange = false;
            m_forceIsSoft = false;
            m_dropCutPending = false;
        }

        // THE LONG ROUTE (VoyagePlanner.h): its scenes stand long enough for half an hour; what the music asks for
        // before that is let go, but for a drop to a leap that is near.
        const bool to_leap = m_dropCutPending && m_voyage.leap() == static_cast<int>( m_nextTexture );
        // A SCENE THAT TELLS SOMETHING (tells()) tells it: in calm music what asks for a change before four fifths of
        // its time is let go.  A docking ended before the ship had come alongside.
        const bool  calm_now = m_sceneFadeMin > 0.f || t.timingScale < DroneTiming;
        const float stay = std::max( m_voyage.longStay( m_actTexture ),
                                     calm_now && tells( m_actTexture ) ? 0.8f * m_texFadeDur : 0.f );
        if ( !bench && !m_forceIsManual && !to_leap && ts < stay )
        {
            m_forceEffectChange = false;
            m_forceIsSoft = false;
            m_dropCutPending = false;
        }

        // REVIEW MODE: a fixed span per scene, regardless of config/music
        // pacing -- long enough to actually judge a scene's motion, which is
        // why it is a named constant rather than a number buried here.
        if ( m_reviewMode && m_texFadeDur > reviewSoloSecs() )
            m_texFadeDur = reviewSoloSecs();
        // The rating walk: the viewer's span, taken at once when it changes (setRateSecs()).
        if ( m_rateSecs > 0.f )
            m_texFadeDur = m_rateSecs;

        // End the solo early on a manual ('n') or trigger-driven request, but
        // only after a minimum so cuts never come back-to-back.  A human
        // pressing 'n' gets 0.6 s; a musical trigger (section/novelty/drop)
        // landing right after a fade completed must let the new scene stand
        // for a real shot first -- 0.6 s read as "flashes in, gets replaced".
        // In a calm preset (timeSceneFadeMin) a musical trigger may end a scene
        // only after a real stay (20 s), and then as a natural change: on the
        // beat, with the preset's calm fade.  As a forced change it took the
        // 0.8 s cut of a key press and skipped the fade floor -- with the
        // section detector firing every 12 s on ambient music (16.10.2026),
        // Ambient cut its scenes every quarter of a minute.  A person's cut
        // stays a cut.
        bool forced = m_forceEffectChange;
        // The same holds in any preset while the music is a drone (24.12.2026): its timing scale is far below one,
        // and Allround cut its scenes in 0.8 s over it.
        const bool calm_music = m_sceneFadeMin > 0.f || t.timingScale < DroneTiming;
        const bool calm_trigger = forced && !m_forceIsManual && calm_music;
        const bool soft_trigger = forced && !m_forceIsManual && !calm_trigger && m_forceIsSoft;
        float      min_solo = m_forceIsManual ? 0.6f : ( calm_music ? m_calmStay : 2.0f );
        // The picture guard (requestGuardChange()): the solo time ends now, after the 2 s every musical cut grants
        // -- and by then the guard has watched the scene for half a minute.  Not on a bench.
        const bool guard_end = m_guardEnd && !bench && ts > 2.f;
        // ON THE TURN of a piece heard before: a scene that has had half its time goes with the music's turning point,
        // and one whose time is over waits for it if it is near.  The fade ends on it where there is a beat, and is
        // half done there in calm music.  A drop is another matter: a preset that cuts on drops does so itself.
        const bool  with_beat = !calm_music && t.rhythmStrength > 0.55f && t.estimatedBPM > 0.004f;
        const bool  cuts_drop = !calm_music && t.dropIn > 0.f;
        const bool  turns = knows && !passes_on && !( cuts_drop && t.dropIn <= t.turnIn + 0.5f );
        const float full_fade = static_cast<float>( std::min( tex[m_actTexture]->getTimeInterpolation(),
                                                              tex[m_nextTexture]->getTimeInterpolation() ) );
        const float turn_lead = with_beat ? std::max( 4.f * beat_secs, 1.6f )
                                          : 0.5f * std::clamp( full_fade, std::max( m_sceneFadeMin, 3.f ), 16.f );
        const bool  on_turn = turns && t.turnIn <= turn_lead && t.turnIn > 0.5f * turn_lead;
        const bool  turn_due = on_turn && !forced
                               && ts > std::max( calm_music ? m_calmStay : 6.f,
                                                 ( tex[m_actTexture]->walksWithMusic() ? 0.8f : 0.5f ) * m_texFadeDur );
        if ( ( passes_on ? hand_over : ts > m_texFadeDur ) || ( forced && ts > min_solo ) || guard_end || turn_due )
        {
            if ( !m_pendingEffectChange )
                m_changeHold = 2.5f;
            if ( !m_pendingEffectChange || forced )
                // (a trigger still waiting for a calm preset's 20 s when the solo time runs out: the timer's change)
                m_changeWhy = !forced || ( calm_trigger && ts > m_texFadeDur ) ? "timer"
                              : m_forceIsManual                                ? "manual"
                              : calm_trigger                                   ? "music-calm"
                              : soft_trigger                                   ? "music-soft"
                                                                               : "music";
            if ( hand_over && !forced )
                m_changeWhy = "whole";
            else if ( guard_end && !forced && ts <= m_texFadeDur )
                m_changeWhy = "guard";
            else if ( turn_due && ts <= m_texFadeDur )
                m_changeWhy = "turn";
            m_guardEnd = false;
            m_forceEffectChange = false;
            m_forceIsManual = false;
            m_forceIsSoft = false;
            m_pendingEffectChange = true;
            m_pendingEffectForced = m_pendingEffectForced || ( forced && !calm_trigger && !soft_trigger );
            m_pendingEffectSoft = m_pendingEffectSoft || soft_trigger;
        }

        // Beat-quantised: a due change is held PENDING until the next downbeat
        // lands.  Timeout + no-music escape; a MANUAL cut fires immediately.
        if ( m_pendingEffectChange )
        {
            m_pendingEffectAge += t.dt;
            // ON THE PHRASE (16.10.2026): with a confident beat and a phrase grid a drop of this song anchored (and
            // not more than 3 minutes ago -- the grid drifts with the tempo error), a natural change waits until its
            // four-beat fade ends on the next 8-bar boundary, where dance music turns: it starts with four beats
            // left.  At most one phrase of waiting, then as before.  A forced change is not held.
            bool phrase_wait = false, phrase_due = false;
            if ( !m_pendingEffectForced && !m_pendingEffectSoft && !bench && !passes_on && t.rhythmStrength > 0.55f
                 && t.estimatedBPM > 0.004f
                 && m_dropInSong && m_secsSinceDrop < 180.f && t.phraseSecsLeft > 0.f )
            {
                const float beat = 60.f / ( 40.f + 160.f * t.estimatedBPM );
                phrase_due = t.phraseSecsLeft <= 4.f * beat && t.phraseSecsLeft > 3.f * beat;
                phrase_wait = !phrase_due && m_pendingEffectAge < 33.f * beat;
                m_changeHold = std::max( m_changeHold, 33.f * beat );
            }
            const bool natural = !m_pendingEffectForced && !m_pendingEffectSoft;
            const bool turn_wait = natural
                                   && ( ( turns && t.turnIn > turn_lead && t.turnIn <= turn_lead + 12.f )
                                        || ( knows && cuts_drop && t.dropIn <= 10.f ) );
            if ( turn_wait )
                m_changeHold = std::max( m_changeHold, m_pendingEffectAge + 15.f );
            const bool turn_go = natural && on_turn;
            if ( m_pendingEffectForced || bench || ( phrase_due && !turn_wait ) || turn_go
                 || ( !phrase_wait && !turn_wait && ( t.downbeatTick || m_pendingEffectAge > 2.5f ) )
                 || t.gateSmooth < 0.25f )
            {
                static const bool PhraseLog = getenv( "KALEIDO_FADE_LOG" ) != nullptr;
                if ( PhraseLog && phrase_due )
                    fprintf( stderr, "PHRASE: change held %.1f s, starts %.2f s before the boundary\n",
                             m_pendingEffectAge, t.phraseSecsLeft );
                bool       forced_go = m_pendingEffectForced;
                const bool soft_go = m_pendingEffectSoft && !forced_go;
                m_pendingEffectChange = false;
                m_pendingEffectForced = false;
                m_pendingEffectSoft = false;
                m_pendingEffectAge = 0.f;
                m_guardEnd = false; // this fade answers the picture guard too, whoever started it

                // NOTHING TO FADE TO (02.12.2026): the scene to come is the one on screen -- a preset with one scene
                // (the step after the pick wraps back onto it), or a jump to the scene on screen (forceScene(), a
                // sweep).  The fade used to start all the same, the scene cross-fading into itself: at its end
                // resetParameters() rolled every knob anew, re-based the scene's clocks (`time`, sceneTime and the
                // music's advance start over) and re-wired its modulation, and at its start startInterpolators() had
                // restarted the knobs' ramps -- the whole picture jumped, once per solo (one lab alone on the review
                // bench: a jump frame every 25.87 s, Tools/jump_screen.py).  The scene keeps running instead: no
                // transition is rolled, nothing is reset, and its solo starts over.  A drop has nothing to cut to,
                // and a section's stored look is not put over the running one (as for a section whose scene is on
                // screen, above).
                if ( m_nextTexture == m_actTexture )
                {
                    m_dropCutPending = false;
                    m_pendingSectionRestore = -1;
                    m_labClock.add( m_shownSecs, isLab( m_actTexture ) );
                    m_shownSecs = 0.f;
                    tex[m_actTexture]->rollTimes(); // a new solo's length, as resetParameters() rolled it
                    beginSolo( t );
                    return;
                }

                m_texState = 1;
                m_changeOnPhrase = phrase_due;

                // Roll the TRANSITION for this fade: probability-weighted
                // rejection sampling over the registered Transitions/ shaders,
                // mood-biased like every other slot (Crossfade carries
                // probability 1.0 in the presets, so the classic linear mix
                // stays the most common).  Portal needs REAL depth on both
                // sides - without two 3D scenes it falls back to ZoomThrough.
                const auto sails = [&]( unsigned int i )
                { return m_voyage.knows( i ) || m_voyage.longStayOf( i ) > 0.f; }; // (the long route keeps its own
                                                                                   // list)
                const bool journey = sails( m_actTexture ) && sails( m_nextTexture );
                if ( m_transitions && !m_transitions->empty() )
                {
                    std::vector<EffectShader *> &tr = *m_transitions;
                    for ( unsigned int i = 0; i < MaxSearch; ++i )
                    {
                        m_actTransition = rand() % tr.size();
                        if ( tr[m_actTransition]->useShader()
                             && moodAccept( tr[m_actTransition] )
                             && ( !journey || suitsJourney( tr[m_actTransition]->fragmentName() ) ) )
                            break;
                    }
                    if ( const int plain = findTransition( "Crossfade.frag" );
                         journey && plain >= 0 && !suitsJourney( tr[m_actTransition]->fragmentName() ) )
                        m_actTransition = static_cast<unsigned int>( plain );
                    if ( findTransition( "Portal.frag" ) == static_cast<int>( m_actTransition )
                         && !( tex[m_actTexture]->is3D()
                               && tex[m_nextTexture]->is3D() ) )
                    {
                        int zoom = findTransition( "ZoomThrough.frag" );
                        if ( zoom < 0 )
                            zoom = findTransition( "Crossfade.frag" );
                        if ( zoom >= 0 )
                            m_actTransition = static_cast<unsigned int>( zoom );
                    }
                    // Through the depth (27.11.2026, plan P5): the Depth*.frag transitions run between any two
                    // scenes, but only between two with a real depth -- a 3D scene, or a 2D scene that passes on the
                    // depth of a photo with a map -- do they show it; elsewhere they go by brightness.  So between two
                    // such scenes one fade in four is rolled among them (mood and probability as always).
                    // KALEIDO_DEPTH_TRANS=0 leaves the roll alone.
                    static const bool DepthPrefer = !getenv( "KALEIDO_DEPTH_TRANS" )
                                                    || atoi( getenv( "KALEIDO_DEPTH_TRANS" ) ) != 0;
                    auto              has_depth = []( EffectShader *e )
                    {
                        return e->is3D()
                               || ( e->writesDepth()
                                    && std::max( EffectShader::M_PhotoDepthAmt[0], EffectShader::M_PhotoDepthAmt[1] )
                                           > 0.5f );
                    };
                    if ( DepthPrefer && has_depth( tex[m_actTexture] ) && has_depth( tex[m_nextTexture] )
                         && rand() % 4 == 0 )
                    {
                        std::vector<unsigned int> depth_tr;
                        for ( unsigned int i = 0; i < tr.size(); ++i )
                        {
                            const char *f = tr[i]->fragmentName();
                            const char *b = f ? f : "";
                            for ( const char *c = b; *c; ++c )
                                if ( *c == '\\' || *c == '/' )
                                    b = c + 1;
                            if ( strncmp( b, "Depth", 5 ) == 0 )
                                depth_tr.push_back( i );
                        }
                        for ( unsigned int i = 0; i < MaxSearch && !depth_tr.empty(); ++i )
                        {
                            const unsigned int k = depth_tr[rand() % depth_tr.size()];
                            if ( tr[k]->useShader() && moodAccept( tr[k] )
                                 && ( !journey || suitsJourney( tr[k]->fragmentName() ) ) )
                            {
                                m_actTransition = k;
                                break;
                            }
                        }
                    }
                    // The rating walk shows one scene after another to be judged: a plain cross-fade between
                    // them, not a shatter or a spiral that would be judged along with the scene.
                    // So does the hand-over from lab to lab: both show the same photo in the same place.
                    const bool same_photo =
                        m_labTrip.at( m_actTexture ) && m_labTrip.next() == static_cast<int>( m_nextTexture );
                    if ( m_rateSecs > 0.f || same_photo )
                    {
                        const int cross = findTransition( "Crossfade.frag" );
                        if ( cross >= 0 )
                            m_actTransition = static_cast<unsigned int>( cross );
                    }
                    // Dev hook: KALEIDO_TRANS_STYLE forces a transition (probes
                    // of single transitions without luck of the dice) - a
                    // file name ("Shatter.frag") or a list index.
                    if ( const char *fs = getenv( "KALEIDO_TRANS_STYLE" ) )
                    {
                        int idx = findTransition( fs );
                        if ( idx < 0 && fs[0] >= '0' && fs[0] <= '9' )
                            idx = atoi( fs ) % static_cast<int>( tr.size() );
                        if ( idx >= 0 )
                            m_actTransition = static_cast<unsigned int>( idx );
                    }
                    // Per-activation variety: re-roll the transition's own
                    // <float>/<interpolator> params for THIS fade.
                    tr[m_actTransition]->resetParameters();
                    tr[m_actTransition]->startInterpolators();
                }

                unsigned int time_act = tex[m_actTexture]->getTimeInterpolation();
                unsigned int time_next = tex[m_nextTexture]->getTimeInterpolation();

                // Manual cut -> short snappy cross-fade; natural change ->
                // config time, or exactly 4 BEATS with a confident rhythm
                // (never longer than the config asked for).
                {
                    float cfg_t = static_cast<float>( std::min( time_act, time_next ) ) / t.timingScale;
                    if ( !forced_go && t.rhythmStrength > 0.55f
                         && t.estimatedBPM > 0.004f )
                    {
                        float four_beats = 4.f * 60.f / ( 40.f + 160.f * t.estimatedBPM );
                        cfg_t = fminf( fmaxf( four_beats, 1.2f ), cfg_t );
                    }
                    // ARTICULATION: staccato material gets snappier cross-fades,
                    // legato keeps the full dissolve.
                    cfg_t *= 1.f - 0.35f * t.logAttackTime;
                    // CEILING: calm music makes the solos longer, not the fades.  Half of the time it takes off goes
                    // to the coming scene's stay, so that the scenes do not follow each other much faster.
                    const float ceil_t = fadeCeiling( static_cast<float>( std::min( time_act, time_next ) ) );
                    m_calmStay = forced_go || bench ? 20.f : 20.f + std::clamp( 0.5f * ( cfg_t - ceil_t ), 0.f, 90.f );
                    cfg_t = std::min( cfg_t, ceil_t );
                    m_texFadeDur = ( forced_go || bench ) ? 0.8f : cfg_t;

                    // FLOORS (never for a manual cut or the review bench).
                    // The four-beat clamp suits a cross-fade; a transition that
                    // sweeps rings and spirals across the frame changes the
                    // picture many times as much over the same progress and read
                    // as "very, very fast" at two seconds (user, 14.09.2026).
                    // Each transition carries its own measured floor (minFade);
                    // a calm preset adds one for every fade (timeSceneFadeMin).
                    float floor_t = 0.f;
                    if ( !forced_go && !bench )
                    {
                        floor_t = m_sceneFadeMin;
                        if ( m_transitions && m_actTransition < m_transitions->size() )
                            floor_t = fmaxf( floor_t, ( *m_transitions )[m_actTransition]->minFade() );
                        m_texFadeDur = fmaxf( m_texFadeDur, floor_t );
                    }
                    // Into a calmer section: two to four bars, whatever the config time or the beat clamp said (a
                    // break often loses the beat's confidence, and the config's 15..50 s would outlast it).
                    if ( soft_go && !bench )
                    {
                        const float beat = 60.f / ( 40.f + 160.f * std::max( t.estimatedBPM, 0.4f ) );
                        m_texFadeDur = fmaxf( std::clamp( m_texFadeDur, 8.f * beat, 16.f * beat ), floor_t );
                    }
                    if ( turn_go && !bench )
                    {
                        m_texFadeDur = fmaxf( with_beat ? t.turnIn : 2.f * t.turnIn, floor_t );
                        fprintf( stderr, "REGIE: Wechsel auf die Wende in %.1f s (bekanntes Stueck), %.1f s Blende\n",
                                 t.turnIn, m_texFadeDur );
                    }
                    // From lab to lab with the photo whole there is nothing to dissolve but the tones: no floor.
                    if ( hand_over && !forced_go )
                        m_texFadeDur = m_sceneFadeMin > 0.f ? 4.f : 2.5f;
                    // KALEIDO_FADE_LOG: one line per scene fade -- which transition,
                    // how long, and what the floor was -- to verify the floors in a
                    // real run instead of trusting the arithmetic.
                    static const bool FadeLog = getenv( "KALEIDO_FADE_LOG" ) != nullptr;
                    if ( FadeLog )
                        fprintf( stderr, "FADE %s via %s: %.2f s (beat/config %.2f, floor %.2f) at %.3f s\n",
                                 tex[m_nextTexture]->fragmentName(),
                                 ( m_transitions && m_actTransition < m_transitions->size() )
                                     ? ( *m_transitions )[m_actTransition]->fragmentName()
                                     : "-",
                                 m_texFadeDur, cfg_t, floor_t, m_logClock );
                }

                // Drop dramaturgy: the change came from a detected DROP.  A
                // music-video cut instead of a dissolve - half hard (2-3
                // frames), half as a shatter (the old scene bursts on the
                // hit).  AFTER the duration computation, so nothing
                // overwrites it.
                if ( m_dropCutPending && !bench && m_sceneFadeMin > 0.f )
                    m_dropCutPending = false; // a calm preset never snaps on a drop
                if ( m_dropCutPending && !bench )
                {
                    m_dropCutPending = false;
                    m_changeWhy = "drop";
                    fprintf( stderr, "DROP cut -> %s (interest %d)\n", tex[m_nextTexture]->fragmentName(),
                             tex[m_nextTexture]->interest() );
                    if ( const float at = m_voyage.eventAt( m_nextTexture ); at > 0.f )
                        tex[m_nextTexture]->enterAt( at ); // the ship falls out of the jump on the drop, not after it
                    int cross = findTransition( "Crossfade.frag" );
                    int shatter = journey ? -1 : findTransition( "Shatter.frag" );
                    if ( ( rand() % 2 || shatter < 0 ) && cross >= 0 )
                    {
                        m_actTransition = static_cast<unsigned int>( cross );
                        m_texFadeDur = 0.15f;
                    }
                    else if ( shatter >= 0 )
                    {
                        m_actTransition = static_cast<unsigned int>( shatter );
                        m_texFadeDur = 0.7f;
                    }
                }

                if ( !m_keepFor || !m_keepFor( m_nextTexture ) ) // (one that comes out of a chamber runs on)
                    tex[m_nextTexture]->startInterpolators();

                // The scene hears now how long it will be on screen, and its progress runs evenly from its first frame
                // to its last.  A lab's visit is not known before it stands alone -- nor is one on a photo's journey,
                // which sets the visits of its labs itself, walking or not.
                m_lastFade = m_texFadeDur;
                m_plannedSolo = 0.f;
                if ( !isLab( m_nextTexture ) && !tex[m_nextTexture]->walksWithMusic()
                     && m_labTrip.next() != static_cast<int>( m_nextTexture ) )
                {
                    m_plannedFor = m_nextTexture;
                    m_plannedTiming = timingOf( m_nextTexture, t );
                    m_plannedSolo = soloOf( m_nextTexture, t );
                    tex[m_nextTexture]->setStayIn(
                        m_texFadeDur + ( bench ? std::min( m_plannedSolo, reviewSoloSecs() ) : m_plannedSolo ),
                        fadeAhead() );
                }

                // Song-structure memory: set the stored parameters of the
                // recurring section NOW - the effect then already fades in
                // WITH the stored look.  (Formerly this happened only at the
                // END OF THE FADE: the scene faded in with freshly rolled
                // parameters and jumped hard to the stored look at the moment
                // of completion - the "jump to a completely different picture
                // right after the scene change" the user reported.)
                if ( m_pendingSectionRestore >= 0 )
                {
                    auto ip = m_sectionParams.find( m_pendingSectionRestore );
                    if ( ip != m_sectionParams.end() )
                        tex[m_nextTexture]->restoreParameters( ip->second );
                    m_pendingSectionRestore = -1;
                }

                restart( m_clockEffectTexture );
            }
        }
    }
    // ---- Effect state machine: fade running ----
    else
    {
        float ts = secsSince( m_clockEffectTexture );

        m_texInterp = ( 1 - ts / m_texFadeDur );

        if ( ts > m_texFadeDur )
        {
            m_texState = 0;

            // The scene going out was on screen for its solo and this fade:
            // that time goes on the lab clock.
            m_labClock.add( m_shownSecs, isLab( m_actTexture ) || m_labTrip.at( m_actTexture ) );
            m_shownSecs = 0.f;
            if ( !m_keepFor || !m_keepFor( m_actTexture ) ) // (one that went into a chamber runs on in there)
                tex[m_actTexture]->resetParameters();
            m_actTexture = m_nextTexture;
            noteTextureShown( m_actTexture );
            if ( m_onHistory && !bench )
                m_onHistory( m_recent.names() );

            beginSolo( t );
            if ( m_onStories && !bench && m_voyage.takeChange() ) // a chapter has been told
                m_onStories( m_voyage.stories() );
        }
    }
}

// ---- One photo through several laboratories (LabJourney.h) ------------------------

bool SceneScheduler::handsOver( const Tick &t, float ts, bool turns )
{
    if ( t.pinned )
    {
        m_wholeAsked = -1.f; // the look is held: no hand-over, and back into the looks
        return false;
    }
    if ( m_wholeAsked < 0.f )
    {
        // Asked a little ahead of a phrase, the lab shows the photo whole as the phrase begins.
        const bool phrase = t.rhythmStrength > 0.55f && t.phraseSecsLeft > 0.f
                            && t.phraseSecsLeft <= wholeWay() + WholeFor;
        if ( ts <= m_texFadeDur && !( ts > 0.6f * m_texFadeDur && ( turns || phrase ) ) )
            return false;
        m_wholeAsked = m_wholeStood = 0.f;
    }
    m_wholeAsked += t.dt;
    const bool whole = m_wholeIn ? m_wholeIn( m_actTexture ) : m_wholeAsked > WholeAfter;
    m_wholeStood = whole ? m_wholeStood + t.dt : 0.f;
    if ( m_wholeStood < WholeFor && m_wholeAsked < WholeWait )
        return false;
    if ( !m_pendingEffectChange )
        fprintf( stderr, "SCHED labs: %s after %.1f s, asked %.1f s before\n",
                 whole ? "the photo stands whole" : "no whole photo", ts, m_wholeAsked );
    return true;
}

bool SceneScheduler::onLabTrip( unsigned int idx ) const
{
    return m_labTrip.underWay()
           && ( m_labTrip.at( idx )
                || ( idx == m_nextTexture && idx != m_actTexture && m_labTrip.next() == static_cast<int>( idx ) ) );
}

bool SceneScheduler::wantsWhole( unsigned int idx ) const
{
    if ( !onLabTrip( idx ) )
        return false;
    if ( !m_labTrip.at( idx ) )
        return true; // the next lab begins with it, the first one too
    return m_wholeAsked >= 0.f || ( m_texState == 0 && m_aloneFor < WholeFor );
}

bool SceneScheduler::showsLabTrip() const
{
    return m_labTrip.at( m_actTexture ) || ( m_texState != 0 && onLabTrip( m_nextTexture ) );
}

void SceneScheduler::takePlainFx()
{
    for ( unsigned int i = 0; i < m_fxShaders->size(); ++i )
    {
        const char *frag = ( *m_fxShaders )[i]->fragmentName();
        if ( frag && strcmp( fragBase( frag ), "FxPlain.frag" ) == 0 )
        {
            m_nextFx = i;
            return;
        }
    }
}

bool SceneScheduler::holdsPhoto() const
{
    if ( !m_labTrip.begun() )
        return m_texState != 0 && onLabTrip( m_nextTexture );
    return m_labTrip.at( m_actTexture ) && ( m_texState == 0 || m_labTrip.next() == static_cast<int>( m_nextTexture ) );
}

bool SceneScheduler::tells( unsigned int i ) const
{
    return i < m_textures->size() && !isLab( i ) && !( *m_textures )[i]->walksWithMusic()
           && ( *m_textures )[i]->usesProgress();
}

float SceneScheduler::timingOf( unsigned int i, const Tick &t ) const
{
    return tells( i ) ? std::max( t.timingScale, 1.f ) : t.timingScale;
}

float SceneScheduler::soloOf( unsigned int i, const Tick &t ) const
{
    // The rating walk shows every scene for its own span.
    if ( m_rateSecs > 0.f )
        return m_rateSecs;
    const EffectShader *scene = ( *m_textures )[i];
    // A chain lab walking with the music sets its own pace (its walk runs in
    // music time), so its stay is not shortened by the music's timing scale:
    // at 2.6 a 3-minute lab would have ended after 70 s.
    float solo = static_cast<float>( scene->getTimeSolo() ) / ( scene->walksWithMusic() ? 1.f : timingOf( i, t ) );
    // A liked scene stays longer, a disliked one shorter (16.10.2026): with the no-repeat memory the taste
    // hardly changes how often a scene comes (1.08-fold for the strongest like, simulated), so it acts on
    // how long it stays -- the square root of the taste (0.3..2.5), held in 0.7..1.5.  Not for a walking
    // lab: its stay is its share of the screen time.
    if ( !scene->walksWithMusic() )
        solo *= std::clamp( std::sqrt( tasteOf( scene->fragmentName() ) ), 0.7f, 1.5f );
    // A lab on a photo's journey has a shorter visit of its own.
    if ( m_labTrip.at( i ) )
        solo = m_labTrip.stay();
    // The long route is half an hour whatever the music's timing: its scenes stand their share of it.
    return std::max( solo, m_voyage.longStayOf( i ) );
}

float SceneScheduler::fadeAhead() const
{
    return std::clamp( std::max( m_lastFade, m_sceneFadeMin ), 1.f, 25.f );
}

/**  Start the solo of the scene on screen.
 *
 * The parameter is documented in SceneScheduler.h. This is the second half of what used to be tick()'s fade-end
 * branch: the scene on screen is decided (tick() has moved m_actTexture on, or left it where it was), and what
 * follows is the same in both cases -- a new section's look is stored, the scene to come is chosen one cycle ahead,
 * and the solo's length is rolled. It never touches the scene's own state: no resetParameters(), no
 * startInterpolators().
 **/
void SceneScheduler::beginSolo( const Tick &t )
{
    std::vector<EffectShader *> &tex = *m_textures;

    // Song-structure memory: the RESTORE now happens at the START OF
    // THE FADE (see above, the effect fades in with the stored look);
    // here at completion only the look of a NEW section is stored
    // (the final parameters must be settled for that - the end of
    // the fade is the right moment).
    if ( m_pendingSectionStore >= 0 )
    {
        m_sectionEffect[m_pendingSectionStore] = m_actTexture;
        m_sectionFx[m_pendingSectionStore] =
            ( m_fxState != 0 ) ? m_nextFx : m_actFx;
        m_sectionParams[m_pendingSectionStore] =
            tex[m_actTexture]->snapshotParameters();
        m_sectionStamp[m_pendingSectionStore] = t.sectionCount;
        m_sectionTime[m_pendingSectionStore] = ClockT::now();
        m_pendingSectionStore = -1;
    }

    const int leg = m_voyage.follow( m_actTexture ); // the next scene of a space journey, if one is under way
    const int lab = m_labTrip.follow( m_actTexture );               // the next laboratory of a photo's journey
    const int out = m_unveilFor ? m_unveilFor( m_actTexture ) : -1; // the scene in the kaleidoscope on screen
    m_wholeAsked = -1.f;
    m_aloneFor = 0.f;

    // A section replay deferred during the very fade that brought its scene in: that scene is on screen now, and its
    // look stays as it is (as in tick() for a section whose scene is on screen).  It used to be stepped on to the
    // next entry (below), which then faded in with this scene's stored knob values.
    if ( m_pendingSectionNext == static_cast<int>( m_actTexture ) )
    {
        m_pendingSectionNext = -1;
        m_pendingSectionNextId = -1;
    }

    // The rating walk names the scene after this one (a remote jump still wins).
    const int rate_pick = ( m_rateSecs > 0.f && m_rateNext && m_forcedNextTexture < 0 )
                              ? m_rateNext( m_actTexture )
                              : -1;
    // A remote direct jump wins over EVERYTHING (review too).
    bool asked = false; // the scene to come was asked for by name
    if ( m_forcedNextTexture >= 0
         && m_forcedNextTexture < static_cast<int>( tex.size() ) )
    {
        m_nextTexture = m_forcedNextTexture;
        m_nextHow = "forced";
        asked = true;
        m_forcedNextTexture = -1;
        // A remote jump supersedes a deferred section replay too --
        // it must not surface later at some unrelated fade-end.
        m_pendingSectionNext = -1;
        m_pendingSectionNextId = -1;
        fprintf( stderr, "Forced: %s\n", tex[m_nextTexture]->fragmentName() );
        // Resume the review walk AFTER the scene that was jumped to.
        for ( unsigned int k = 0; k < m_reviewOrder.size(); ++k )
            if ( m_reviewOrder[k] == static_cast<int>( m_nextTexture ) )
            {
                m_reviewPos = ( k + 1 ) % static_cast<int>( m_reviewOrder.size() );
                break;
            }
    }
    else if ( rate_pick >= 0 && rate_pick < static_cast<int>( tex.size() ) )
    {
        m_nextTexture = static_cast<unsigned int>( rate_pick );
        m_nextHow = "rate";
        m_pendingSectionNext = -1;
        m_pendingSectionNextId = -1;
    }
    else if ( m_reviewMode && !tex.empty() )
    {
        // REVIEW MODE: step strictly alphabetically (built lazily).
        if ( m_reviewOrder.size() != tex.size() )
        {
            m_reviewOrder.clear();
            for ( unsigned int k = 0; k < tex.size(); ++k )
                m_reviewOrder.push_back( static_cast<int>( k ) );
            std::sort( m_reviewOrder.begin(), m_reviewOrder.end(),
                       [&tex]( int a, int b )
            { return baseLess( tex[a]->fragmentName(),
                               tex[b]->fragmentName() ); } );
            m_reviewPos = 0;
        }
        m_nextTexture = m_reviewOrder[m_reviewPos % m_reviewOrder.size()];
        m_nextHow = "review";
        m_reviewPos = ( m_reviewPos + 1 ) % static_cast<int>( m_reviewOrder.size() );
        fprintf( stderr, "Review: %s\n", tex[m_nextTexture]->fragmentName() );
    }
    else if ( m_pendingSectionNext >= 0
              && static_cast<unsigned>( m_pendingSectionNext ) < tex.size() )
    {
        // A section-repeat retarget that arrived mid-fade earlier:
        // apply it now, at a safe (Solo-just-ended) point, instead of
        // where it originally landed.
        m_nextTexture = static_cast<unsigned>( m_pendingSectionNext );
        m_nextHow = "section";
        m_pendingSectionRestore = m_pendingSectionNextId;
        m_pendingSectionNext = -1;
        m_pendingSectionNextId = -1;
    }
    else if ( leg >= 0 && static_cast<size_t>( leg ) < tex.size() )
    {
        m_nextTexture = static_cast<unsigned int>( leg );
        m_nextHow = "voyage";
    }
    else if ( lab >= 0 && static_cast<size_t>( lab ) < tex.size() )
    {
        m_nextTexture = static_cast<unsigned int>( lab );
        m_nextHow = "labs";
    }
    else if ( out >= 0 && static_cast<size_t>( out ) < tex.size()
              && !isRecentTexture( static_cast<unsigned int>( out ) )
              && !( m_bannedFor && m_bannedFor( tex[out]->fragmentName() ) ) )
    {
        m_nextTexture = static_cast<unsigned int>( out );
        m_nextHow = "chamber";
    }
    else
    {
        m_nextTexture = pickScene( static_cast<int>( m_actTexture ), false );
        m_nextHow = "roll";
        // The roll fell on a ship: perhaps the start of a journey (VoyagePlanner).
        const int first = m_voyage.begin(
            m_nextTexture,
            [this, &tex]( unsigned int i )
        {
            if ( m_bannedFor && m_bannedFor( tex[i]->fragmentName() ) )
                return static_cast<int>( VoyagePlanner::Never );
            // A story takes the scene that was on longest ago; a voyage that stands alone any that is old enough.
            const int ago = m_recent.since( fragBase( tex[i]->fragmentName() ) );
            const int span = m_voyage.telling() ? StoryRepeatSpan : VoyageRepeatSpan;
            if ( i == m_actTexture || ( ago >= 0 && ago < span ) )
                return static_cast<int>( VoyagePlanner::No );
            if ( ago < 0 )
                return static_cast<int>( VoyagePlanner::Fresh );
            return m_voyage.telling() ? ago : static_cast<int>( VoyagePlanner::Good );
        },
            []()
        { return static_cast<float>( rand() ) / static_cast<float>( RAND_MAX ); } );
        if ( first >= 0 )
        {
            m_nextTexture = static_cast<unsigned int>( first );
            m_nextHow = "voyage";
            const std::string chapter = m_voyage.chapter(), met = m_voyage.met();
            fprintf( stderr, "SCHED voyage %s%s%s%s%s\n", m_voyage.text().c_str(), chapter.empty() ? "" : "  -- ",
                     chapter.c_str(), met.empty() ? "" : ", meets ", met.c_str() );
        }
        // The roll fell on a laboratory: perhaps its photo goes on through several (LabJourney).
        else if ( m_spectacleFor <= 0.f )
        {
            const int trip = m_labTrip.begin(
                m_nextTexture, isLab( m_nextTexture ),
                [this, &tex]( unsigned int i )
            {
                if ( i == m_actTexture || ( m_bannedFor && m_bannedFor( tex[i]->fragmentName() ) ) )
                    return 0;
                const std::string name = fragBase( tex[i]->fragmentName() );
                if ( m_labsScheduled && isLab( i ) ) // the memory leaves it out: among the others, not twice running
                    return m_labFiles > 1 && m_lastLab == name ? 0 : 1 << 20;
                const int ago = m_recent.since( name );
                return ago < 0 ? 1 << 20 : ( ago < LabRepeatSpan ? 0 : ago );
            },
                []()
            { return static_cast<float>( rand() ) / static_cast<float>( RAND_MAX ); } );
            if ( trip >= 0 )
            {
                m_nextTexture = static_cast<unsigned int>( trip );
                m_nextHow = "labs";
                fprintf( stderr, "SCHED one photo through %zu labs: %s\n", m_labTrip.route().size(),
                         m_labTrip.text().c_str() );
            }
        }
        // The reserve holds until its drop: a section cut just before a drop (the rule in dance music)
        // took the reserved scene, and the drop then cut to whatever came next.  While the drop is still
        // ahead, the scene after the cut is a spectacle again.
        if ( m_spectacleFor > 0.f && m_sceneFadeMin <= 0.f && !tex[m_actTexture]->walksWithMusic()
             && !isLab( m_nextTexture ) )
        {
            const int pick = pickSpectacle( static_cast<int>( m_actTexture ) );
            if ( pick >= 0 )
            {
                m_nextTexture = static_cast<unsigned int>( pick );
                m_nextHow = "spectacle";
                fprintf( stderr, "REGIE: Spektakel bleibt fuer den Drop: %s (interest %d)\n",
                         tex[m_nextTexture]->fragmentName(), tex[m_nextTexture]->interest() );
            }
        }
    }

    // The pick fell on the scene on screen: the next entry.  With one scene in the preset that wraps back onto it,
    // and the scene to come stays the one on screen -- the change that is due then finds nothing to fade to and lets
    // it run on (tick()).  A scene asked for by name is not stepped on to its neighbour either: a second jump to a
    // scene while it was still fading in (two taps in the remote's scene browser, a sweep's retry) used to cut to
    // the entry after it 0.6 s later.
    if ( m_nextTexture == m_actTexture && !asked )
    {
        m_nextHow = "step";
        m_nextTexture += 1;
        if ( m_nextTexture == tex.size() )
            m_nextTexture = 0;
    }

    m_texInterp = 1.0;

    // As planned when it began to come in, so that its progress keeps its pace; anew for one that comes by another way.
    const bool planned = m_plannedSolo > 0.f && m_plannedFor == m_actTexture;
    m_texFadeDur = planned ? m_plannedSolo : soloOf( m_actTexture, t );
    m_soloTiming = planned ? m_plannedTiming : timingOf( m_actTexture, t );
    m_plannedSolo = 0.f;
    // The scene's sceneProgress ends with this solo and its fade, not with the solo rolled from its config.
    tex[m_actTexture]->setStayIn( m_reviewMode ? std::min( m_texFadeDur, reviewSoloSecs() ) : m_texFadeDur,
                                  fadeAhead() );

    restart( m_clockEffectTexture );
}

/**  Advance the combine Solo/Fade state machine.
 *
 * Structurally the same two-phase machine as the effect side in tick(),
 * with one addition: @p trueStereoHold freezes the combine machine outright
 * (no pending-change accrual, no beat-quantised firing) for as long as an
 * eye-packed true-stereo 3D frame is on screen, since a combine cross-fade
 * mid-frame would corrupt the packed stereo pair; the pending change simply
 * resumes accruing once the hold lifts. Unlike the effect side, the combine
 * machine has no review-mode fast path and no song-structure memory of its
 * own (its "which combine replays with a section" wiring lives in tick()).
 * A change whose overlay to come is the one on screen starts no fade: the
 * overlay keeps running through the time the fade would have taken, then the
 * next one is rolled and its solo starts over (beginFxSolo()), as at the end
 * of a fade.
 * Both parameters (@p t, the per-frame inputs; @p trueStereoHold, the
 * stereo freeze) are documented in SceneScheduler.h.
 **/
void SceneScheduler::tickFx( const Tick &t, bool trueStereoHold )
{
    std::vector<EffectShader *> &comb = *m_fxShaders;

    // ---- Combine state machine: the overlay runs on through the time its fade would have taken (see below) ----
    if ( m_fxRunOn )
    {
        m_fxInterp = 1.0;
        if ( secsSince( m_clockEffectFx ) > m_fxFadeDur )
        {
            m_fxRunOn = false;
            comb[m_actFx]->rollTimes(); // its next solo's length, as resetParameters() rolled it at a fade's end
            beginFxSolo( t );
        }
        return;
    }

    keepMirrorsToTheirScenes();

    // ---- Combine state machine: Solo ----
    if ( m_fxState == 0 )
    {
        m_fxInterp = 1.0;

        float ts = secsSince( m_clockEffectFx );
        bool  forced_c = m_forceFxChange;
        // In a calm preset a musical trigger changes the overlay as it changes
        // the scene: after a real stay (20 s), as a natural change with the
        // preset's fade floor.  As a forced change it took the 0.8 s cut of a
        // key press, and with a beat the natural fade was four beats: Ambient
        // swapped FxPlain for FxWater in 0.8-1.9 s (the scene plan run on the
        // 128-BPM structure track, 22.10.2026).
        const bool  calm_trigger = forced_c && !m_forceFxIsManual
                                   && ( m_sceneFadeMin > 0.f || t.timingScale < DroneTiming );
        const bool  soft_trigger = forced_c && !m_forceFxIsManual && !calm_trigger && m_forceFxSoft;
        const float min_stay = calm_trigger ? 20.f : 0.6f;
        // On a photo's journey through the labs (LabJourney.h) the photo stands whole now and then, and what takes it
        // apart is the lab: an overlay that moves the picture leaves as the first lab comes on, and none comes.
        // FxChain over the BandLab showed a kaleidoscope where the whole photo was (25.12.2026).
        bool leaves = false;
        // Nor does one stay over a loaded model.  The overlay is rolled a cycle ahead and stays over changes of the
        // scene: FxPlaneFlight folded a wet landing field along a bright band across the middle (26.12.2026).
        if ( showsLabTrip() || ( *m_textures )[m_actTexture]->isMeshScene()
             || ( m_texState != 0 && ( *m_textures )[m_nextTexture]->isMeshScene() ) )
        {
            if ( static_cast<int>( m_nextFx ) != m_fxByHand && !isMeshCalmFx( comb[m_nextFx]->fragmentName() ) )
                takePlainFx();
            leaves = static_cast<int>( m_actFx ) != m_fxByHand && !isMeshCalmFx( comb[m_actFx]->fragmentName() );
        }
        // The true-stereo hold freezes combine switching: an eye-packed 3D
        // frame must not enter a combine cross-fade (the pending change fires
        // as soon as the hold lifts).
        if ( !trueStereoHold
             && ( ts > m_fxFadeDur || leaves || ( forced_c && ts > min_stay ) ) )
        {
            // (A musical trigger that comes too early for its own stay is not what takes it away.)
            if ( leaves && ts <= m_fxFadeDur && !( forced_c && ts > min_stay ) )
                m_fxChangeWhy = showsLabTrip() ? "labs" : "model";
            else if ( !m_pendingFxChange || forced_c )
                m_fxChangeWhy = !forced_c || ( calm_trigger && ts > m_fxFadeDur ) ? "timer"
                                : m_forceFxIsManual                               ? "manual"
                                : calm_trigger                                    ? "music-calm"
                                : soft_trigger                                    ? "music-soft"
                                                                                  : "music";
            m_forceFxChange = false;
            m_forceFxIsManual = false;
            m_forceFxSoft = false;
            m_pendingFxChange = true;
            m_pendingFxForced = m_pendingFxForced || ( forced_c && !calm_trigger && !soft_trigger );
            m_pendingFxSoft = m_pendingFxSoft || soft_trigger;
        }

        // Beat-quantised, like the texture-effect change (manual cuts fire
        // immediately here too).
        if ( m_pendingFxChange && !trueStereoHold )
        {
            m_pendingFxAge += t.dt;
            if ( m_pendingFxForced || t.downbeatTick
                 || m_pendingFxAge > 2.5f || t.gateSmooth < 0.25f )
            {
                bool       forced_go = m_pendingFxForced;
                const bool soft_go = m_pendingFxSoft && !forced_go;
                m_pendingFxChange = false;
                m_pendingFxForced = false;
                m_pendingFxSoft = false;
                m_pendingFxAge = 0.f;

                unsigned int time_act = comb[m_actFx]->getTimeInterpolation();
                unsigned int time_next = comb[m_nextFx]->getTimeInterpolation();

                {
                    float cfg_t = static_cast<float>( std::min( time_act, time_next ) ) / t.timingScale;
                    if ( !forced_go && t.rhythmStrength > 0.55f
                         && t.estimatedBPM > 0.004f )
                    {
                        float four_beats = 4.f * 60.f / ( 40.f + 160.f * t.estimatedBPM );
                        cfg_t = fminf( fmaxf( four_beats, 1.2f ), cfg_t );
                    }
                    cfg_t *= 1.f - 0.35f * t.logAttackTime;
                    cfg_t = std::min( cfg_t, fadeCeiling( static_cast<float>( std::min( time_act, time_next ) ) ) );
                    m_fxFadeDur = forced_go ? 0.8f : cfg_t;
                    // A calm preset's fade floor holds for the overlay too; into a calmer section two to four
                    // bars, as for the scene.
                    if ( !forced_go )
                        m_fxFadeDur = fmaxf( m_fxFadeDur, m_sceneFadeMin );
                    if ( soft_go )
                    {
                        const float beat = 60.f / ( 40.f + 160.f * std::max( t.estimatedBPM, 0.4f ) );
                        m_fxFadeDur = std::clamp( m_fxFadeDur, 8.f * beat, 16.f * beat );
                    }
                }

                // NOTHING TO FADE TO (02.12.2026): the overlay to come is the one on screen -- the rule here, not
                // the exception: the roll may land on the overlay on screen (see beginFxSolo()), and the resident
                // FxPlain follows itself in nearly nine changes of ten (the scene plan run of the genre presets:
                // 77..99 % of all combine fades).  The overlay used to cross-fade into itself like a scene (tick()):
                // drawn twice a frame for the length of the fade, and rolled anew at its end -- for FxPlain nothing to
                // see, for any overlay with knobs a jump (a preset with one overlay: at every change).  It keeps
                // running instead, through the time the fade would have taken (m_fxRunOn: drawn once, nothing
                // reset, the changes held as during a fade), and the next overlay is rolled at its end, where the
                // fade would have ended.  Rolled at once, on the downbeat that started the change, the roll landed
                // on another overlay in 15.7 instead of 13.2 % of the changes on the structure track, and the
                // presets' accent overlays came a fifth more often (the same number of changes, 4,953 against
                // 4,904 in 60 hours).
                if ( m_nextFx == m_actFx )
                {
                    m_fxRunOn = true; // m_fxFadeDur holds the fade's length
                    restart( m_clockEffectFx );
                    return;
                }

                m_fxState = 1;
                comb[m_nextFx]->startInterpolators();

                restart( m_clockEffectFx );
            }
        }
    }
    // ---- Combine state machine: fade running ----
    else
    {
        float ts = secsSince( m_clockEffectFx );

        m_fxInterp = ( 1 - ts / m_fxFadeDur );

        if ( ts > m_fxFadeDur )
        {
            m_fxState = 0;

            comb[m_actFx]->resetParameters();
            m_actFx = m_nextFx;

            beginFxSolo( t );
        }
    }
}

/**  Start the solo of the overlay on screen.
 *
 * The parameter is documented in SceneScheduler.h. The second half of what used to be tickFx()'s fade-end branch:
 * the overlay to come is chosen one cycle ahead and the solo's length is rolled; the overlay's own state is not
 * touched.
 **/
void SceneScheduler::beginFxSolo( const Tick &t )
{
    std::vector<EffectShader *> &tex = *m_textures;
    std::vector<EffectShader *> &comb = *m_fxShaders;

    if ( m_pendingSectionNextFx >= 0
         && static_cast<unsigned>( m_pendingSectionNextFx ) < comb.size() )
    {
        // A section-repeat combine retarget that arrived mid-fade
        // earlier (see tick()): apply it now, at a safe point.
        m_nextFx = static_cast<unsigned>( m_pendingSectionNextFx );
        m_pendingSectionNextFx = -1;
    }
    else
    { // braces added: the calm-FX filter declares a local, and the old
        // brace-less else made only its first statement the else branch
        // Deliberately NOT excluding m_nextFx == m_actFx here (unlike the
        // texture pick's equivalent loop): a preset FX pool is typically
        // dominated by one near-probability=1.0 "carrier" (FxPlain here,
        // probability=1.00, vs the other ~28 at 0.002-0.006 each) plus a
        // long tail of rare accent overlays. Forbidding a candidate from
        // following ITSELF turns "act -> exclude self -> pick next" into a
        // two-state Markov chain where leaving the dominant candidate is
        // mandatory and returning to it is merely LIKELY: solving that
        // chain's stationary distribution caps the dominant candidate at
        // ~50% NO MATTER HOW HIGH its configured probability is (verified
        // empirically: removing the exclusion took a simulation using
        // Komplett.xml's real FX probabilities from 44% actual Plain share
        // up to 88%, matching its ~89% theoretical probability-weighted
        // share). An FX that follows itself is not faded: it simply
        // continues (tickFx(), NOTHING TO FADE TO).  Until 02.12.2026 it
        // cross-faded into itself, which re-rolled its own <float>/<expr>
        // parameters at the end -- a jump for every FX that has some.
        // Over a loaded model only CALM overlays are admissible (see
        // isMeshCalmFx above) -- the rejection loop simply demands it, so the
        // accent variety survives: a model can still get godrays, a halftone,
        // a colour grade, just nothing that displaces the frame.
        const bool mesh_calm_needed =
            tex[m_actTexture]->isMeshScene() || showsLabTrip()
            || ( m_texState != 0 && tex[m_nextTexture]->isMeshScene() );
        // forceFx() bypasses every acceptance test below -- the whole point
        // of an FX sweep is to see the one that was ASKED for, including
        // the ones the budget or the mesh-calm rule would normally veto.
        if ( m_forcedNextFx >= 0 && m_forcedNextFx < static_cast<int>( comb.size() ) )
        {
            m_nextFx = static_cast<unsigned int>( m_forcedNextFx );
            m_fxByHand = m_forcedNextFx;
            m_forcedNextFx = -1;
        }
        else
        {
            const bool tale = m_voyage.longStayOf( m_actTexture ) > 0.f;
            for ( unsigned int i = 0; i < MaxSearch; ++i )
            {
                m_nextFx = rand() % comb.size();
                if ( ( ( tex[m_actTexture]->getComplexity() + tex[m_nextTexture]->getComplexity()
                         + comb[m_actFx]->getComplexity() + comb[m_nextFx]->getComplexity() )
                       < ComplexityBudget )
                     && comb[m_nextFx]->useShader() && moodAccept( comb[m_nextFx] )
                     && ( !mesh_calm_needed || isMeshCalmFx( comb[m_nextFx]->fragmentName() ) )
                     && ( !tale || isLightFx( comb[m_nextFx]->fragmentName() ) )
                     && ( !isMirrorFx( comb[m_nextFx]->fragmentName() ) || suitsMirrors( m_actTexture ) ) )
                    break;
            }
            // Unlucky rolls on a mesh scene fall back to the pass-through --
            // never to a warping overlay.
            if ( ( mesh_calm_needed && !isMeshCalmFx( comb[m_nextFx]->fragmentName() ) )
                 || ( tale && !isLightFx( comb[m_nextFx]->fragmentName() ) ) )
                takePlainFx();
        } // end: no forced FX choice
    }

    m_fxInterp = 1.0;
    if ( m_fxByHand != static_cast<int>( m_actFx ) && m_fxByHand != static_cast<int>( m_nextFx ) )
        m_fxByHand = -1; // it has had its time

    m_fxFadeDur = static_cast<float>( comb[m_actFx]->getTimeSolo() ) / t.timingScale;

    restart( m_clockEffectFx );
}
