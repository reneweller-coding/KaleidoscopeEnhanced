//---------------------------------------------------------------------------
//                              ChainLab
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  A chain laboratory: the walk of its stages with the music and the camera of the 3D labs; see ChainLab.h.
 *
 *  @author René Weller
 */

#include "glcore.h"

#include "ChainLab.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>

#include "ChainMemory.h"
#include "LongRunVariety.h"
#include "coreclock.h"

float ChainLab::M_CalmFadeMin = 0.f;
bool  ChainLab::M_CueLive = false;
int   ChainLab::M_CueSections = 0;
int   ChainLab::M_CueDrops = 0;

/** The walk uniform of each stage (shown, target, fade). */
static const char *kWalkUni[WalkN] = { "walkA", "walkB", "walkC", "walkD", "walkS",
                                       "walkSpace", "walkCore", "walkBody", "walkO", "walkPiece" };
/* Where a lab's roll counts as poor (ChainSource::worldPoorness(), ChainSource::chainPoorness()) and where clearly
 * good: the 3D lab's line set on 48 rolls looked at by eye and, since 26.12.2026, on films of whole visits (the crumbs
 * count two and a half times in the table, Tools/chain3d_world_probe.py), the flat labs' line on the 2D probe
 * (Tools/chain2d_probe.py). */
static const float WorldLine = 0.4f;   ///< A 3D lab world above this worldPoorness() is poor.
static const float WorldClear = 0.3f;  ///< Below this a 3D lab world is clearly good (the repair stops there).
static const float ChainLine = 0.5f;   ///< A flat lab chain above this chainPoorness() is poor.
static const float ChainClear = 0.35f; ///< Below this a flat lab chain is clearly good.

static const int PieceGroups = 5; ///< Groups of the piece stage: cut, space, nested, whole, motif.

/** What the chain lab on screen showed last (written every frame by ChainLab::rememberShown()).
 *
 * A chain lab that comes in while another one fades out starts on the
 * classes that one shows -- matched by class name, sub-variant included -- so
 * the crossfade between two labs keeps the chain and changes the rest (the
 * flat lab hands its chain to the tunnel, the 3D flight its world to the slice).
 **/
struct LastChain
{
    const ChainLab                       *who = nullptr; ///< The lab that wrote it.
    std::string                           frag;          ///< Its fragment file.
    std::chrono::steady_clock::time_point when;          ///< When it was written.
    std::pair<std::string, float>         cls[WalkN];    ///< Per stage the class shown ("": none) and the sub-variant
                                                         ///< 0..1.
};
static LastChain s_lastChain; ///< The chain on screen last (see LastChain).

static std::chrono::steady_clock::time_point s_noCarryAt;          ///< Last noCarryOver() call.
static bool                                  s_noCarrySet = false; ///< s_noCarryAt is valid.

/**  From which morphP on a lab walks with the music.
 *
 * @param passes  Its chain runs as passes. (in)
 *
 * @return
 *   The threshold: below it the chain is fixed, or the shader walks on its own.
 **/
static float walkFrom( bool passes )
{
    return passes ? 0.15f : 0.5f;
}

/**  Linear interpolation.
 *
 * @param a  Value at 0. (in)
 * @param b  Value at 1. (in)
 * @param t  Where. (in)
 *
 * @return
 *   The value at t.
 **/
static float lerp( float a, float b, float t )
{
    return a + ( b - a ) * t;
}

ChainLab::ChainLab( const ChainSource &source, bool swaps )
    : m_source( source ),
      m_variants( source, swaps ),
      m_passes( source, false ),
      m_tinyPasses( source, true )
{
}

ChainLab::~ChainLab()
{
    ChainLab::freeTextures();
}

void ChainLab::freeTextures()
{
    m_passes.release();
    m_tinyPasses.release();
    m_trial.tiny.release();
    m_trial.job = TrialS::JobE::NONE; // its looks went with the buffer
}

void ChainLab::noCarryOver()
{
    s_noCarryAt = EngineClock::now();
    s_noCarrySet = true;
}

bool ChainLab::alwaysWalks( const std::string &file, const std::string &passes, const LabKnobs &knobs )
{
    float          lo = 0.f, hi = 0.f;
    const Uniform *morph = knobs.find( "morphP" );
    // the same thresholds as resetWalk(): every roll of morphP walks
    return morph && morph->floatRange( lo, hi ) && lo >= walkFrom( !passes.empty() )
           && ChainSource::of( file, passes ).walks();
}

bool ChainLab::canStandWhole( const std::string &file, const std::string &passes, const LabKnobs &knobs )
{
    float              lo = 0.f, hi = 0.f;
    const Uniform     *pieces = knobs.find( kWalkKnob[PieceStage] );
    const ChainSource &src = ChainSource::of( file, passes );
    // where resetWalk() lets a lab play in acts, and stepActs() lets an act end in the whole photo
    return src.passes() && src.isFlat() && src.pieceGroups().size() == PieceGroups && pieces
           && pieces->floatRange( lo, hi ) && hi > 0.f;
}

void ChainLab::activate()
{
    m_walk.pending = true;
    m_cam.pending = true;
}

void ChainLab::simulate( const LabScene &scene )
{
    m_scene = scene;
    if ( m_walk.pending )
    {
        m_walk.pending = false;
        resetWalk( true );
    }
}

void ChainLab::step( const LabScene &scene )
{
    m_scene = scene;
    findUniforms();
    if ( m_loc.host >= 0 )
        stepWalk();
    stepCam();
    if ( !m_source.passes() )
        return;
    const auto began = std::chrono::steady_clock::now();
    stepTrial();
    const std::chrono::duration<double, std::milli> took = std::chrono::steady_clock::now() - began;
    m_trial.worst = std::max( m_trial.worst, took.count() );
    used();
    m_passes.run( m_scene, m_walk, m_cam );
}

void ChainLab::findUniforms()
{
    if ( m_prog == m_scene.prog )
        return;
    m_prog = m_scene.prog;
    for ( int s = 0; s < WalkN; ++s )
        m_loc.walk[s] = glGetUniformLocation( m_prog, kWalkUni[s] );
    m_loc.host = glGetUniformLocation( m_prog, "walkHost" );
    m_loc.tilt = glGetUniformLocation( m_prog, "tiltA" );
    m_loc.pieces = glGetUniformLocation( m_prog, "pieceW" );
    m_loc.camHost = glGetUniformLocation( m_prog, "camHost" );
    m_loc.camZ = glGetUniformLocation( m_prog, "camZ" );
    m_loc.camGaze = glGetUniformLocation( m_prog, "camGaze" );
    m_loc.resolution = glGetUniformLocation( m_prog, "resolution" );
    m_loc.sceneTime = glGetUniformLocation( m_prog, "sceneTime" );
    if ( !m_variants.exchanged() ) // a variant switch is not a new activation
        m_walk.pending = true;
}

bool ChainLab::leave( const LabScene &scene, bool soon )
{
    m_scene = scene;
    return leaveWorld( soon );
}

void ChainLab::forgetSections()
{
    m_walk.sectionLook.clear();
    m_walk.sectionTilt.clear();
}

std::vector<std::pair<std::string, float>> ChainLab::bumpTaste( float mul ) const
{
    std::vector<std::pair<std::string, float>> out;
    // a walking lab or a fixed chain (morphP < 0.15): what is on screen is known; the
    // shader's own one-stage walk (0.15 .. 0.5) shows a class the host does not know
    if ( m_loc.host < 0 || ( !m_walk.active && m_morph >= 0.15f ) )
        return out;
    for ( int s = 0; s < WalkN; ++s )
    {
        if ( m_loc.walk[s] < 0 || m_source.count( s ) == 0 )
            continue; // stage absent in this lab
        const std::string &cls = m_source.className( s, m_walk.seen( s ) );
        if ( cls != "none" )
            out.push_back( ChainMemory::bump( s, cls, mul ) );
    }
    return out;
}

std::string ChainLab::info( const LabKnobs &knobs ) const
{
    const ChainWalk &w = m_walk;
    // Display order: the order first, then the stages, the look, the 3D structure.
    static const int   Show[WalkN] = { 9, 8, 0, 1, 2, 3, 4, 5, 6, 7 };
    static const char *Label[WalkN] = { "A", "B", "C", "D", "Look",
                                        "Raum", "Kern", "Koerper", "Reihenfolge", "Teile" };
    std::string        out;
    char               buf[64];
    for ( const int s : Show )
    {
        // The rolled value of the knob, or its frozen constant; without either the lab has no such stage.
        const float *frozen = m_source.frozen( s );
        const float  rolled = knobs.value( kWalkKnob[s], frozen ? *frozen : -1.f );
        if ( rolled < 0.f || m_source.count( s ) == 0 )
            continue;
        const bool         walking = w.active && m_loc.walk[s] >= 0;
        const std::string &shown = m_source.className( s, walking ? w.x0[s] : rolled );
        std::string        line = std::string( "  " ) + Label[s];
        line.resize( 14, ' ' );
        line += shown;
        if ( walking && w.fading[s] )
        {
            snprintf( buf, sizeof buf, "  (%d%%)", static_cast<int>( w.f[s] * 100.f + 0.5f ) );
            const std::string &to = m_source.className( s, w.x1[s] );
            line += " -> " + ( to == shown ? std::string( "neue Variante" ) : to ) + buf;
        }
        if ( !out.empty() )
            out += "\n";
        out += line;
    }
    if ( out.empty() )
        return out;
    snprintf( buf, sizeof buf, "%.2f", w.rate );
    out = ( w.active ? std::string( "  KETTE (wandert, Musiktempo " ) + buf + ")\n"
                     : std::string( "  KETTE (fest)\n" ) )
          + out;
    if ( w.acts )
    {
        std::string act = std::string( "  AKT           " ) + kWorldName[w.kind];
        if ( w.phase != 0 )
        {
            snprintf( buf, sizeof buf, "  (%d%%, vorher ", static_cast<int>( w.mask * 100.f + 0.5f ) );
            act += buf + std::string( kWorldName[w.old.kind] ) + ")";
        }
        out = act + "\n" + out;
    }
    return out;
}

// ---- The activation ------------------------------------------------------------

void ChainLab::carryOver()
{
    std::fill( m_carried, m_carried + WalkN, false );
    const auto now = EngineClock::now();
    if ( m_source.count( PieceStage ) > 0 )
        return; // a lab that plays in acts opens with a world of its own
    if ( !s_lastChain.who || s_lastChain.who == this || now - s_lastChain.when > std::chrono::milliseconds( 1500 ) )
        return; // no other lab on screen right now
    if ( s_noCarrySet && now - s_noCarryAt < std::chrono::seconds( 5 ) )
    {
        s_noCarrySet = false; // one activation: the skip's
        return;
    }
    // The same lab again (a new roll of it): two of its chain stages carry over, so the new roll still shows itself.
    const bool same = s_lastChain.frag == m_source.file();
    int        keep[2] = { -1, -1 };
    if ( same )
    {
        keep[0] = rand() % 4;
        keep[1] = ( keep[0] + 1 + rand() % 3 ) % 4;
    }
    int n = 0;
    for ( int s = 0; s < WalkN; ++s )
    {
        if ( same && s != keep[0] && s != keep[1] )
            continue;
        if ( m_source.frozen( s ) )
            continue; // a frozen scene keeps its own chain
        const auto &last = s_lastChain.cls[s];
        const auto &names = m_source.classes( s );
        if ( last.first.empty() || names.empty() )
            continue;
        const auto at = std::find( names.begin(), names.end(), last.first );
        if ( at == names.end() )
            continue; // this lab has not got that class
        const float v = ( static_cast<float>( at - names.begin() ) + last.second ) / static_cast<float>( names.size() );
        if ( Uniform *u = m_scene.knobs.find( kWalkKnob[s] ) )
        {
            u->restoreValue( v );
            m_carried[s] = true;
            ++n;
        }
    }
    if ( n )
        fprintf( stderr, "%s: %d stage(s) carried over from %s\n", name(), n, s_lastChain.frag.c_str() );
}

void ChainLab::resetWalk( bool headless )
{
    ChainWalk &w = m_walk;
    Uniform   *knob[WalkN];
    for ( int s = 0; s < WalkN; ++s )
        knob[s] = m_scene.knobs.find( kWalkKnob[s] );
    // At most one of the stages A..D on a class that streams the picture into
    // an opening (tunnel, Droste zoom, log-polar spiral, pole stream), and that
    // one only every other time: with two or more nearly every roll of the flat
    // labs read as a tunnel.  A stage that gives its opening up moves to the
    // nearest class without one.  The half is decided from the rolled knob
    // itself (no draw from the scene's random stream), and the knobs are
    // constant for the whole activation, so this never shows as a jump.
    carryOver();
    // a stage carried over keeps its class, opening or not (the lab going out obeyed the rule)
    bool opening = false;
    for ( int s = 0; s < 4; ++s )
        opening = opening || ( m_carried[s] && m_source.opensAt( s, knob[s]->snapshotValue() ) );
    for ( int s = 0; s < 4; ++s )
    {
        if ( m_carried[s] || !knob[s] || !m_source.opensAt( s, knob[s]->snapshotValue() ) )
            continue;
        const float x = knob[s]->snapshotValue(), h = x * 9173.13f;
        if ( opening || h - floorf( h ) < 0.5f )
        {
            const float v = m_source.closedClass( s, x );
            fprintf( stderr, "%s: stage %s %.3f -> %.3f (openings: at most one, half as often)\n", name(),
                     kWalkName[s], x, v );
            knob[s]->restoreValue( v );
        }
        opening = true;
    }
    const bool host = headless ? m_source.walks() : m_loc.host >= 0;
    m_morph = m_scene.knobs.value( "morphP", -1.f );
    // The ranges the preset entry allows (its <float> knob ranges): the walk
    // stays inside them.  The classes are sorted calm .. wild, so a range is a
    // character -- an Ambient lab walks only the calm part, a gallery lab only
    // the photo and the relief look.
    for ( int s = 0; s < WalkN; ++s )
    {
        float lo = 0.f, hi = 1.f;
        if ( knob[s] )
            knob[s]->floatRange( lo, hi );
        m_lo[s] = lo < 0.f ? 0.f : ( lo > 1.f ? 1.f : lo );
        m_hi[s] = hi < m_lo[s] ? m_lo[s] : ( hi > 1.f ? 1.f : hi );
        m_seenPos[s] = -1;
    }
    // The acts (23.12.2026): only with the chain run as passes (the lab's own shader draws one world), and only where
    // the entry lets the pieces in.  Such a lab never stands still, whatever morphP says.
    static const bool NoActs = getenv( "KALEIDO_NO_ACTS" ) != nullptr;
    const bool        plays = host && !headless && !NoActs && m_source.passes() && knob[PieceStage]
                              && m_hi[PieceStage] > 0.f && m_source.pieceGroups().size() == PieceGroups;
    w.active = host && ( plays || m_morph >= walkFrom( m_source.passes() ) );
    avoidPoorRoll();
    m_seenValid = false;
    m_variants.activate();
    for ( int s = 0; s < WalkN; ++s )
    {
        const float v = knob[s] ? knob[s]->snapshotValue() : 0.f;
        w.x0[s] = w.x1[s] = v < 0.f ? 0.f : ( v > 0.999f ? 0.999f : v );
        w.f[s] = 0.f;
        w.fading[s] = false;
        w.hold[s] = 9.f * static_cast<float>( s ); // staggered: the stages come due one after another
    }
    w.lastSection = w.lastDrop = -1;
    w.rest = 0.f;
    w.lastPhrase = -1.f;
    w.phraseN = 0;
    w.energy = 0.5f;
    w.harmCool = 8.f;
    w.sectionLook.clear();
    w.hasLast = false;
    w.rng.seed( static_cast<unsigned>( rand() ) + 1u );
    w.tiltA = w.tiltTarget = 6.2831853f * static_cast<float>( w.rng() % 10000u ) / 10000.f;
    w.sectionTilt.clear();
    w.acts = plays && !m_source.is3D();
    w.skins = plays && m_source.is3D();
    resetTrial();
    w.empty = w.hurry = false;
    w.todo.clear();
    w.phase = 0;
    w.mask = 1.f;
    w.age = 0.f;
    w.photoB = 0.f;
    w.whole = 0.f;
    w.mirror = 0.f;
    w.restPhase = 0;
    w.restLast = w.restStays = false;
    w.sectionWorld.clear();
    // A lab whose pieces stand still (no acts): their cut comes from the rolled knobs.
    {
        const float h = sinf( w.x0[0] * 17.3f + w.x0[1] * 41.9f + w.x0[2] * 23.1f + w.x0[3] * 11.7f
                              + w.x0[PieceStage] * 74.7f )
                        * 43758.5453f;
        w.pieceW[0] = floorf( 97.f * ( h - floorf( h ) ) );
        w.pieceW[1] = w.pieceW[0] + 1.f;
        w.pieceW[2] = w.pieceW[0] + 2.f;
        w.pieceW[3] = 0.f;
    }
    if ( w.skins )
        nextSkin( nullptr, 0.5f, EngineClock::epochSeconds(), true );
}

void ChainLab::avoidPoorRoll()
{
    // The labs keep off their poor rolls (17.10.2026): the 3D lab off worlds that show mostly haze or a fine-grained
    // carpet from its camera (worldPoorness(), structure stages 5..7), the flat labs off chains that turn the photo
    // into mush or a blur (chainPoorness(), stages A..D).  A poor roll moves one stage to another class in the
    // entry's range, tried in an order hashed from the rolled knobs (no draw from the scene's random stream): the
    // first roll clearly good (WorldClear, ChainClear), else the best one tried, if it is not poor.  (The first one
    // just below the line often still read as carpet.)  A chain stage never moves onto an opening (resetWalk()).
    // Where no single stage makes a world good, the best one is moved and then another one: a hyperbolic honeycomb
    // stayed as it was rolled, fifty seconds of grain (26.12.2026).
    float    x[WalkN] = {};
    Uniform *k[WalkN] = {};
    for ( int s = 0; s <= 7; ++s )
        if ( s != LookStage )
        {
            k[s] = m_scene.knobs.find( kWalkKnob[s] );
            x[s] = k[s] ? k[s]->snapshotValue() : 0.f;
        }
    const float wp = m_source.worldPoorness( x ), cp = m_source.chainPoorness( x );
    const bool  world = wp > WorldLine; // which stages can help: the world's or the chain's
    if ( !world && cp <= ChainLine )
        return;
    const float clear = world ? WorldClear : ChainClear;
    float       before = world ? wp : cp;
    for ( int round = 0; round < ( world ? 3 : 1 ) && before > ( world ? WorldLine : ChainLine ); ++round )
    {
        float rolled[WalkN];
        std::copy( x, x + WalkN, rolled );
        int   best_s = -1;
        float best_v = 0.f, best_p = world ? before : ChainLine;
        for ( int i = 1; i <= 120; ++i )
        {
            const int s = world ? 5 + i % 3 : i % 4;
            if ( !k[s] || m_carried[s] || m_hi[s] <= m_lo[s] )
                continue;
            const float h = sinf( rolled[0] * 17.3f + rolled[1] * 41.9f + rolled[2] * 23.1f + rolled[3] * 11.7f
                                  + rolled[5] * 127.1f + rolled[6] * 311.7f + rolled[7] * 74.7f
                                  + static_cast<float>( i ) * 12.9898f )
                            * 43758.5453f;
            const float v = m_lo[s] + ( m_hi[s] - m_lo[s] ) * ( h - floorf( h ) );
            x[s] = v < 0.999f ? v : 0.999f;
            const float p = ( s < 4 && m_source.opensAt( s, x[s] ) )
                                ? 1.f
                                : ( world ? m_source.worldPoorness( x ) : m_source.chainPoorness( x ) );
            if ( p < best_p )
            {
                best_s = s;
                best_v = x[s];
                best_p = p;
            }
            x[s] = rolled[s];
            if ( best_p < clear )
                break;
        }
        if ( best_s < 0 )
            return;
        fprintf( stderr, "%s: stage %s %.3f -> %.3f (a poor %s, %.2f -> %.2f)\n", name(), kWalkName[best_s],
                 rolled[best_s], best_v, world ? "world: haze, carpet or stripes" : "chain: mush or blur", before,
                 best_p );
        k[best_s]->restoreValue( best_v );
        x[best_s] = best_v;
        before = best_p;
    }
}

// ---- The walk ------------------------------------------------------------------

void ChainLab::startWalk( int s, float target, float dur )
{
    ChainWalk &w = m_walk;
    if ( w.fading[s] || ( m_loc.walk[s] < 0 && s != 0 ) )
        return;
    // The shader mixes two whole 3D worlds while a structure stage fades: one at a time.
    if ( isStructure( s ) && ( w.fading[5] || w.fading[6] || w.fading[7] ) )
        return;
    w.x1[s] = target < 0.f ? 0.f : ( target > 0.999f ? 0.999f : target );
    // The same on the walk: a stage fades to a class with an opening only every
    // other time, and only while no other stage shows one or is fading to one.
    if ( s < 4 && m_source.opensAt( s, w.x1[s] ) )
    {
        bool other = std::uniform_real_distribution<float>( 0.f, 1.f )( w.rng ) < 0.5f;
        for ( int o = 0; o < 4; ++o )
            if ( o != s && ( m_source.opensAt( o, w.x0[o] ) || ( w.fading[o] && m_source.opensAt( o, w.x1[o] ) ) ) )
                other = true;
        if ( other )
            w.x1[s] = m_source.closedClass( s, w.x1[s] );
    }
    w.f[s] = 0.f;
    // The world is another one now: what was picked ahead for it (this stage's target is taken) counts no more.
    if ( isStructure( s ) )
        std::fill( w.hasNext + 5, w.hasNext + 8, false );
    if ( const std::string &cls = m_source.className( s, w.x1[s] ); !cls.empty() && cls != "none" )
        ChainMemory::begins( s, cls );
    // dur is given at 120 BPM; with a steady beat it becomes the same number
    // of beats at the real tempo (so a fade spans whole bars of this song).
    const AudioFeatures &f = *m_scene.audio;
    const float          bpm = 40.f + 160.f * f.estimatedBPM;
    if ( f.estimatedBPM > 0.01f && f.rhythmStrength > 0.35f )
        dur = floorf( dur * 2.f + 0.5f ) * 60.f / bpm; // beats at 120 BPM -> seconds now
    dur = std::max( dur, M_CalmFadeMin ); // a calm preset: as long as its scene fades (the walk's rate stays <= 1)
    w.fadeDur[s] = dur > 0.3f ? dur : 0.3f;
    w.fading[s] = true;
    fprintf( stderr, "WALK %s stage %s: %.3f -> %.3f %s, %.1f s at music speed %.2f\n", name(), kWalkName[s], w.x0[s],
             w.x1[s], m_source.className( s, target ).c_str(), w.fadeDur[s], w.rate );
}

float ChainLab::pickWalk( const ChainWorld &in, int s, float Eb, double now )
{
    ChainWalk                            &w = m_walk;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    const std::vector<std::string>       &names = m_source.classes( s );
    // In an act a stage of the chain never walks to 'none': the world would lose it.
    const float none = ( w.acts || w.skins ) && s < 4 && !names.empty() ? 1.f / static_cast<float>( names.size() )
                                                                        : 0.f;
    // A target on the calm..energetic scale of the classes, with some spread.  The spread is
    // wider in calm music, which otherwise kept to a handful of classes for
    // hours, and a target past either end is reflected back: clamped, a drone
    // put a fifth of all its targets on the first class ('none').
    const float spread = 0.25f + 0.15f * ( 1.f - Eb );
    auto        pick = [&]()
    {
        float v = 0.08f + 0.84f * Eb + ( uni( w.rng ) - 0.5f ) * 2.f * spread;
        v = v < 0.f ? -v : ( v > 1.f ? 2.f - v : v );
        return v < 0.f ? 0.f : ( v > 1.f ? 1.f : v );
    };
    // Taste and novelty: of six such targets for stage s -- mapped into the
    // range the preset entry allows for it (walkTarget) -- one with odds after
    // its class's learnt taste times its novelty (ChainMemory::odds(): a class
    // seen minutes ago is five times less likely than one not seen for six
    // hours).  With equal weights that is the same as one target.
    auto pick_one = [&]()
    {
        float c[6], odds[6], sum = 0.f;
        for ( int i = 0; i < 6; ++i )
        {
            c[i] = walkTarget( pick(), std::max( m_lo[s], none ), std::max( m_hi[s], none ) );
            odds[i] = names.empty() ? 1.f : ChainMemory::odds( s, names, m_source.at( s, c[i] ), now );
            sum += odds[i];
        }
        float r = uni( w.rng ) * sum;
        for ( int i = 0; i < 5; ++i )
        {
            if ( r < odds[i] )
                return c[i];
            r -= odds[i];
        }
        return c[5];
    };
    // The labs walk only to good rolls (worldPoorness() up to WorldLine, chainPoorness() up to ChainLine): a
    // structure or chain target that would make a poor one is drawn again, a dozen times at most; if every world was
    // poor, it is the best of them.
    float v = pick_one(), best = v, least = 1e9f;
    if ( s == LookStage || s > 7 )
        return v;
    float x[WalkN];
    std::copy( in.x0, in.x0 + WalkN, x );
    for ( int i = 0; i < 12; ++i )
    {
        x[s] = v;
        const bool  plain = ( w.acts || w.skins ) && s + in.kind == 1 && s < 2 && m_source.isPlain( s, v );
        const float p = isStructure( s ) ? m_source.worldPoorness( x ) : m_source.chainPoorness( x );
        if ( !plain && p <= ( isStructure( s ) ? WorldLine : ChainLine ) )
            return v;
        if ( p < least )
        {
            least = p;
            best = v;
        }
        v = pick_one();
    }
    return isStructure( s ) ? best : v;
}

float ChainLab::pickNext( int s, float Eb, double now )
{
    return m_walk.hasNext[s] ? m_walk.next[s] : takeWalk( s, Eb, now );
}

bool ChainLab::mayWalk( int s ) const
{
    const ChainWalk &w = m_walk;
    if ( w.skins )
        return s != PieceStage && ( s >= 4 || ( m_source.shows( s, w.x0[s] ) && w.todo.empty() ) );
    return !w.acts || ( s < 4 && m_source.shows( s, w.x0[s] ) && actSweep() < 0 );
}

float ChainLab::dueRatio( int s ) const
{
    const float share = s == LookStage ? 1.6f : ( isStructure( s ) ? 1.4f : 1.f );
    return m_walk.hold[s] / ( lerp( 70.f, 30.f, m_walk.energy ) * share );
}

void ChainLab::rememberShown()
{
    const ChainWalk &w = m_walk;
    const auto       now = EngineClock::now();
    // what is on screen now, for a lab coming in after this one (carryOver)
    s_lastChain.who = this;
    s_lastChain.frag = m_source.file();
    s_lastChain.when = now;
    // The viewer's memory of the classes (ChainMemory):
    // every class on screen is stamped with the wall clock, one that has just
    // come at once and the others every 30 s while they stay.  Only where the
    // host knows what is shown: a walking lab or a fixed chain (the shader's
    // own one-stage walk, morphP 0.15 .. 0.5, shows a class the host does not know).
    const double wall = EngineClock::epochSeconds();
    const bool   known = w.active || m_morph < 0.15f;
    const bool   all = !m_seenValid || now - m_seenAt > std::chrono::seconds( 30 );
    for ( int s = 0; s < WalkN; ++s )
    {
        s_lastChain.cls[s] = { std::string(), 0.f };
        const float *frozen = m_source.frozen( s );
        if ( m_source.count( s ) == 0 || ( w.active && m_loc.walk[s] < 0 )
             || ( !frozen && !m_scene.knobs.find( kWalkKnob[s] ) ) ) // the class lists are shared by labs without it
            continue;
        const float        x = frozen ? *frozen : w.seen( s );
        const int          k = m_source.at( s, x );
        const float        sub = x * m_source.count( s ) - static_cast<float>( k );
        const std::string &cls = m_source.classes( s )[static_cast<size_t>( k )];
        if ( w.acts && k == 0 && s != OrderStage && cls == "none" )
            continue; // an empty stage of an act's world is no class on screen
        s_lastChain.cls[s] = { cls, sub < 0.f ? 0.f : ( sub > 0.99f ? 0.99f : sub ) };
        if ( known && ( all || k != m_seenPos[s] ) )
        {
            ChainMemory::seen( s, cls, wall );
            m_seenPos[s] = k;
        }
    }
    if ( known && all )
    {
        m_seenAt = now;
        m_seenValid = true;
    }
}

void ChainLab::stepWalk()
{
    ChainWalk &w = m_walk;
    // With score cues the generator says where the sections and drops are (as it
    // does for the scheduler): the walk counts those.  A cue section has no id.
    AudioFeatures cued;
    if ( M_CueLive )
    {
        cued = *m_scene.audio;
        cued.sectionCount = M_CueSections;
        cued.dropCount = M_CueDrops;
        cued.sectionId = -1;
        cued.sectionKnown = false;
    }
    const AudioFeatures &f = M_CueLive ? cued : *m_scene.audio;
    const double         wall_now = EngineClock::epochSeconds();
    if ( w.pending )
    {
        w.pending = false;
        resetWalk( false );
        if ( w.acts )
            firstWorld( wall_now );
    }
    glUniform1f( m_loc.host, w.active ? 1.f : 0.f );
    putPieces( w );
    rememberShown();
    if ( !w.active )
        return;

    const auto now = EngineClock::now();
    float      dt = w.hasLast ? std::chrono::duration<float>( now - w.last ).count() : 0.f;
    if ( m_scene.frozen )
        dt = 0.f; // VJ freeze / comparison run: no walk either
    w.last = now;
    w.hasLast = true;
    if ( dt > 0.25f )
        dt = 0.016f; // back from a pause: no catch-up leap

    // Energy: arousal smoothed over ~8 s -- it picks the region of each class.
    w.energy += ( f.arousal - w.energy ) * ( dt / 8.f < 1.f ? dt / 8.f : 1.f );
    const float E = w.energy;
    // Music time: the short-term energy and the flux set how fast fades and
    // holds run (a quiet passage lets a fade crawl, a burst rushes it).
    w.energyFast += ( f.arousal - w.energyFast ) * ( dt < 1.f ? dt : 1.f );
    w.fluxS += ( f.spectralFlux - w.fluxS ) * ( dt * 2.f < 1.f ? dt * 2.f : 1.f );
    {
        // a build-up hurries the walk toward the drop
        const float r = 0.35f + 0.9f * w.energyFast + 1.2f * w.fluxS + 0.8f * f.buildUp;
        const float top = M_CalmFadeMin > 0.f ? 1.f : 2.5f; // a calm preset: a burst never hurries a fade
        w.rate = r < 0.25f ? 0.25f : ( r > top ? top : r );
    }
    // A build-up pulls the targets toward the energetic end.
    const float Eb = energyAhead();

    // adopt the counters at the start, and silently whenever the score cues come
    // or go: the two count apart, and the switch itself is no section
    if ( w.lastSection < 0 || M_CueLive != w.cueLive )
    {
        w.lastSection = f.sectionCount;
        w.lastDrop = f.dropCount;
        w.cueLive = M_CueLive;
    }

    // 1. A new section: a new global map (often a new look too); a RETURNING
    //    section walks every stage back to the look it had the first time.
    //    In a lab that plays in acts the section turns the act instead (stepActs()).
    const bool section_turn = f.sectionCount != w.lastSection;
    const bool drop_turn = f.dropCount != w.lastDrop && M_CalmFadeMin <= 0.f;
    if ( section_turn )
    {
        w.lastSection = f.sectionCount;
        turnSection( f, Eb, wall_now );
    }
    // The tilt's direction eases toward the section's (shortest way round, ~4 s).
    {
        float d = fmodf( w.tiltTarget - w.tiltA + 3.14159265f, 6.2831853f );
        if ( d < 0.f )
            d += 6.2831853f;
        w.tiltA += ( d - 3.14159265f ) * ( dt / 4.f < 1.f ? dt / 4.f : 1.f );
        if ( m_loc.tilt >= 0 )
            glUniform1f( m_loc.tilt, w.tiltA );
    }
    // 2. A drop: the frame, the warp and the look turn fast (about a bar).  Not in a calm preset, which never snaps on
    //    a drop (SceneScheduler: the same for the scene cut) -- ambient music fires the detector now and then.
    if ( f.dropCount != w.lastDrop )
    {
        w.lastDrop = f.dropCount;
        if ( M_CalmFadeMin <= 0.f && !w.acts )
        {
            if ( mayWalk( 0 ) )
                startWalk( 0, pickNext( 0, Eb, wall_now ), 2.f );
            if ( mayWalk( 3 ) )
                startWalk( 3, pickNext( 3, Eb, wall_now ), 1.5f );
            startWalk( LookStage, pickNext( LookStage, Eb, wall_now ), 1.5f );
        }
    }
    // The rest after a walk (set where the last fade ends, below): in calm
    // music the chain stands for a while before the next change -- a drone
    // kept a fade running nearly all the time.  Sections and drops do not wait.
    w.rest -= dt;
    bool resting = w.rest > 0.f || w.phase == 1 || w.phase == 3; // (a mask is moving)
    // 3. A harmonic change: the symmetry or the second map.
    w.harmCool -= dt;
    if ( !w.fades() && !resting && w.harmCool <= 0.f && f.harmonicChange > 0.55f )
    {
        const int s = 1 + static_cast<int>( w.rng() % 2u );
        if ( mayWalk( s ) )
            startWalk( s, pickNext( s, Eb, wall_now ), lerp( 8.f, 4.f, E ) );
        w.harmCool = 12.f;
    }
    // 4. Phrases (with a steady beat): every 8-bar boundary moves the chain on (turnPhrase()).
    const bool steady = f.estimatedBPM > 0.01f && f.rhythmStrength > 0.35f;
    const bool phrase_turn = steady && w.lastPhrase >= 0.f && f.phrasePos + 0.5f < w.lastPhrase;
    w.lastPhrase = f.phrasePos;
    if ( phrase_turn && getenv( "KALEIDO_SPEC_LOG" ) )
        fprintf( stderr, "PHRASE turn (fading: %s)\n", w.fades() ? "yes" : "no" );
    if ( w.acts )
    {
        stepActs( f, dt, Eb, section_turn, drop_turn, phrase_turn, wall_now );
        resting = resting || w.phase == 1 || w.phase == 3;
    }
    if ( w.skins )
        stepSkin( dt, Eb, phrase_turn, wall_now );
    // 3D lab, steady beat: a structure stage that is due waits for the next
    // phrase boundary.  Its target is picked now and its geometry forged
    // meanwhile, so the new program's first draw (25-35 ms when it is new to
    // this session) falls on the boundary, not into a running phrase.
    // While the trial still looks for a world that shows something (formPending()), the change waits for it -- until
    // it is twice due.
    int struct_due = -1;
    if ( m_source.is3D() && steady && !w.fades() )
    {
        float best = 1.f;
        for ( int s = 5; s <= 7; ++s )
            if ( m_loc.walk[s] >= 0 && dueRatio( s ) >= best )
            {
                best = dueRatio( s );
                struct_due = s;
            }
        if ( struct_due >= 0 && !w.hasNext[struct_due] && best < 2.f && formPending( struct_due ) )
            struct_due = -1;
    }
    if ( struct_due >= 0 )
    {
        if ( !w.hasNext[struct_due] )
        {
            w.next[struct_due] = pickNext( struct_due, Eb, wall_now );
            w.hasNext[struct_due] = true;
        }
        ChainWorld ahead = w.shown();
        ahead.x1[struct_due] = w.next[struct_due];
        ahead.fading[struct_due] = true;
        ChainPasses::geometry( m_source, ahead ); // queued on the helper; loaded, not yet drawn
    }
    if ( phrase_turn && !w.fades() && !resting )
    {
        if ( struct_due >= 0 )
            startWalk( struct_due, w.next[struct_due], lerp( 14.f, 8.f, E ) );
        else
            turnPhrase( Eb, wall_now );
    }
    // 5. Otherwise the stage held longest walks when its time is up (sooner
    //    the more energy; the look holds longer than the chain).
    for ( int s = 0; s < WalkN; ++s )
        if ( !w.fading[s] )
            w.hold[s] += dt * w.rate;
    if ( !w.fades() && !resting )
    {
        int   best = -1;
        float best_r = 1.f;
        for ( int s = 0; s < WalkN; ++s )
        {
            if ( m_loc.walk[s] < 0 || s == PieceStage || !mayWalk( s ) )
                continue; // stage absent in this shader, or no part of this act's world
            const float r = dueRatio( s );
            if ( m_source.is3D() && isStructure( s ) && steady && r < 1.5f )
                continue; // waits for a phrase boundary (above)
            if ( m_source.is3D() && isStructure( s ) && r < 2.f && !w.hasNext[s] && formPending( s ) )
                continue; // waits for the trial
            if ( r >= best_r )
            {
                best_r = r;
                best = s;
            }
        }
        if ( best >= 0 )
            startWalk( best, pickNext( best, Eb, wall_now ),
                       isStructure( best ) ? lerp( 14.f, 8.f, E ) : lerp( 10.f, 5.f, E ) );
    }
    moveFades( dt, steady, phrase_turn );
}

void ChainLab::turnSection( const AudioFeatures &f, float Eb, double now )
{
    ChainWalk                            &w = m_walk;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    const auto                            it = w.sectionLook.find( f.sectionId );
    const bool                            returns = f.sectionKnown && f.sectionId >= 0 && it != w.sectionLook.end();
    if ( w.skins )
    {
        // A 3D lab: another surface, and the world turns with it -- its space, fold core or body, whichever has
        // stood longest.  A returning section brings both back.
        nextSkin( returns ? &it->second : nullptr, Eb, now, false );
        int st = 5;
        for ( int s = 6; s <= 7; ++s )
            if ( w.hold[s] > w.hold[st] )
                st = s;
        for ( int s = 5; s <= 7; ++s )
            if ( returns ? fabsf( it->second[s] - w.x0[s] ) > 1e-4f : s == st )
            {
                w.skin[s] = returns ? it->second[s] : pickNext( s, Eb, now );
                w.todo.insert( w.todo.begin(), { s, w.skin[s] } );
            }
    }
    else if ( !w.acts && returns )
    {
        for ( int s = 0; s < WalkN; ++s )
            if ( fabsf( it->second[s] - w.x0[s] ) > 1e-4f )
                startWalk( s, it->second[s], 4.f );
    }
    else if ( !w.acts )
    {
        startWalk( 0, pickNext( 0, Eb, now ), 4.f );
        if ( uni( w.rng ) < 0.5f )
            startWalk( LookStage, pickNext( LookStage, Eb, now ), 6.f );
        // ... and in the 3D lab often a new space or fold core: the world itself turns.
        if ( uni( w.rng ) < 0.6f )
        {
            const int s = 5 + static_cast<int>( w.rng() % 2u );
            startWalk( s, pickNext( s, Eb, now ), lerp( 14.f, 8.f, w.energy ) );
        }
    }
    if ( f.sectionId < 0 )
    {
        // a section without an id (a score cue: CueReceiver rolls those fresh) turns the tilt too, without memory
        w.tiltTarget = w.tiltA + 1.2f + 2.5f * uni( w.rng );
        fprintf( stderr, "TILT %s section (no id): %.2f rad (new)\n", name(), fmodf( w.tiltTarget, 6.2831853f ) );
        return;
    }
    std::array<float, WalkN> look;
    for ( int s = 0; s < WalkN; ++s )
        look[s] = w.goal( s );
    if ( w.skins ) // where the walk is going
        for ( int s = 0; s < WalkN; ++s )
            if ( s != LookStage && s != OrderStage )
                look[s] = w.skin[s];
    w.sectionLook[f.sectionId] = look;
    // the time tilt turns to the section's own direction (a new one: a clear turn)
    const auto tl = w.sectionTilt.find( f.sectionId );
    const bool back = f.sectionKnown && tl != w.sectionTilt.end();
    if ( back )
        w.tiltTarget = tl->second;
    else
        w.sectionTilt[f.sectionId] = w.tiltTarget = w.tiltA + 1.2f + 2.5f * uni( w.rng );
    fprintf( stderr, "TILT %s section %d: %.2f rad (%s)\n", name(), f.sectionId, fmodf( w.tiltTarget, 6.2831853f ),
             back ? "its own again" : "new" );
}

void ChainLab::turnPhrase( float Eb, double now )
{
    // Alternately a new VARIANT of one transform (the same class with
    // other mirrors, arms, lattice: the transform itself morphs) and a new
    // transform for the stage held longest.  The fade spans two bars.
    ChainWalk &w = m_walk;
    ++w.phraseN;
    if ( w.phraseN % 2 == 1 )
    {
        int cand[4], nc = 0; // stages A..D that show a transform (not 'none')
        for ( int s = 0; s < 4; ++s )
            if ( m_loc.walk[s] >= 0 && m_source.count( s ) > 0 && m_source.className( s, w.x0[s] ) != "none" )
                cand[nc++] = s;
        if ( nc == 0 )
            return;
        const int                             s = cand[w.rng() % static_cast<unsigned>( nc )];
        const int                             n = m_source.count( s ), k = m_source.at( s, w.x0[s] );
        std::uniform_real_distribution<float> uni( 0.f, 1.f );
        startWalk( s, ( static_cast<float>( k ) + 0.05f + 0.9f * uni( w.rng ) ) / static_cast<float>( n ), 4.f );
        return;
    }
    int   best = -1;
    float bh = -1.f;
    for ( int s = 0; s <= LookStage; ++s ) // A..D and the look
        if ( m_loc.walk[s] >= 0 && mayWalk( s ) && w.hold[s] > bh )
        {
            bh = w.hold[s];
            best = s;
        }
    if ( best >= 0 )
        startWalk( best, pickNext( best, Eb, now ), 4.f );
}

void ChainLab::moveFades( float dt, bool steady, bool phrase )
{
    ChainWalk &w = m_walk;
    // While a variant of the program is bound, a fade waits at 0 % until the variant with its target is, and at 100 %
    // until the one after it is (ChainVariants).
    const bool drawn = m_variants.draws( w );
    bool       held = false;
    for ( int s = 0; s < WalkN; ++s )
    {
        if ( w.fading[s] )
            held = moveFade( s, dt, steady, phrase, drawn ) || held;
        putStage( w, s );
    }
    m_variants.follow( w, held, dt );
}

bool ChainLab::moveFade( int s, float dt, bool steady, bool phrase, bool drawn )
{
    ChainWalk &w = m_walk;
    const bool structure = m_source.is3D() && isStructure( s );
    // 3D lab: a structure fade waits at 0 % for the geometry program with both worlds
    if ( structure && w.f[s] <= 0.f && w.geomWait < 8.f && !ChainPasses::geometry( m_source, w ) )
    {
        w.geomWait += dt;
        return false;
    }
    if ( w.f[s] <= 0.f && !drawn )
        return true;                      // the bound variant lacks this fade's target
    w.f[s] += dt * w.rate / w.fadeDur[s]; // music time: never backwards, never a jump
    if ( structure && w.f[s] >= 1.f )
    {
        const GLuint built = ChainPasses::geometry( m_source, w.after( s ) );
        if ( steady && !phrase && w.endHold < 24.f )
        {
            // The fade's own geometry already shows the new world (f = 1): it
            // stays until the next phrase boundary, where the world's own
            // program (forged meanwhile) takes over -- its first draw on the beat.
            w.f[s] = 1.f;
            w.endHold += dt;
            return false;
        }
        if ( w.geomWait < 8.f && !built )
        {
            // ... and at 100 % for the program of the world after it
            w.f[s] = 1.f;
            w.geomWait += dt;
            return false;
        }
    }
    if ( structure )
        w.geomWait = 0.f;
    if ( w.f[s] < 1.f )
        return false;
    if ( !m_variants.ask( w.after( s ) ) )
    {
        w.f[s] = 1.f;
        return true;
    }
    w.x0[s] = w.x1[s];
    w.f[s] = 0.f;
    w.fading[s] = false;
    w.hold[s] = 0.f;
    w.endHold = 0.f;
    // the rest before the next walk: ~22 s in a drone, a second at full energy
    w.rest = 24.f * ( 1.f - w.energy ) * ( 1.f - w.energy );
    return false;
}

void ChainLab::putStage( const ChainWorld &w, int s ) const
{
    if ( m_loc.walk[s] >= 0 )
        glUniform3f( m_loc.walk[s], w.x0[s], w.goal( s ), w.fading[s] ? w.f[s] : 0.f );
}

void ChainLab::putPieces( const ChainWorld &w ) const
{
    if ( m_loc.pieces >= 0 )
        glUniform4f( m_loc.pieces, w.pieceW[0], w.pieceW[1], w.pieceW[2], w.pieceW[3] );
}

// ---- Camera host of the 3D chains --------------------------------------------
// Speed of the flight per gaze -- the order of gazeAngles() in the shader:
// ahead, ahead-right, slanted down, ahead-left, slanted up, floating, ahead-right and up.
/** Flight speed per gaze, in the order above. */
static const float GazeSpeed[ChainCam::Gazes] = { 1.f, 0.7f, 0.85f, 0.7f, 0.85f, 0.08f, 0.5f };

void ChainCam::fly( float dt, float dAdv, float speed )
{
    // The flight: the shader's old closed form (0.15 + 0.25 speed) * time +
    // 1.5 * audioAdvance, differentiated, times the speed of the gaze.
    const float s = f * f * ( 3.f - 2.f * f ); // smoothstep, as the shader pans
    const float sp = GazeSpeed[g0] + ( GazeSpeed[g1] - GazeSpeed[g0] ) * s;
    const float speed_k = 0.15f + 0.25f * ( speed < 0.f ? 0.f : ( speed > 1.f ? 1.f : speed ) );
    z += sp * ( speed_k * dt + 1.5f * dAdv );
}

void ChainLab::stepCam()
{
    if ( m_loc.camHost < 0 || m_loc.camZ < 0 || m_loc.camGaze < 0 )
        return; // not a 3D chain
    ChainCam  &c = m_cam;
    const auto now = EngineClock::now();
    if ( c.pending )
    {
        c.pending = false;
        // A comparison run flies the same flight every time; otherwise the activation's own seed
        // (EffectShader::resetParameters(), not from the scene's rand() stream: pinned under KALEIDO_SEED, from the
        // clock in the show).
        const float cam_p = m_scene.knobs.value( "camP", 0.f );
        c.rng.seed( m_scene.freezeTime >= 0.f ? 12345u : m_scene.seed );
        c.z = std::uniform_real_distribution<float>( 0.f, 500.f )( c.rng ); // a fresh stretch of the world
        c.g0 = c.g1 = static_cast<int>( ( cam_p < 0.f ? 0.f : ( cam_p > 0.999f ? 0.999f : cam_p ) ) * ChainCam::Gazes );
        c.f = 0.f;
        c.hold = 0.f;
        c.holdDur = std::uniform_real_distribution<float>( 120.f, 300.f )( c.rng );
        c.hasLast = false;
    }
    const float advance = m_scene.audio->audioAdvance;
    float       dt = c.hasLast ? std::chrono::duration<float>( now - c.last ).count() : 0.f;
    if ( m_scene.frozen )
        dt = 0.f; // VJ freeze / comparison run: the flight stands too
    float d_adv = c.hasLast ? advance - c.lastAdv : 0.f;
    c.last = now;
    c.lastAdv = advance;
    c.hasLast = true;
    if ( dt > 0.25f )
        dt = 0.016f; // back from a pause: no catch-up leap
    if ( d_adv < 0.f || d_adv > 1.f )
        d_adv = 0.f;

    // The gaze: hold, then pan to another one (never the same).
    if ( c.g1 == c.g0 )
    {
        c.hold += dt;
        if ( c.hold >= c.holdDur )
        {
            c.g1 = ( c.g0 + 1 + static_cast<int>( c.rng() % static_cast<unsigned>( ChainCam::Gazes - 1 ) ) )
                   % ChainCam::Gazes;
            c.f = 0.f;
            c.panDur = std::uniform_real_distribution<float>( 40.f, 60.f )( c.rng );
            fprintf( stderr, "CAM %s gaze %d -> %d, %.0f s pan\n", name(), c.g0, c.g1, c.panDur );
        }
    }
    else
    {
        c.f += dt / c.panDur;
        if ( c.f >= 1.f )
        {
            c.g0 = c.g1;
            c.f = 0.f;
            c.hold = 0.f;
            c.holdDur = std::uniform_real_distribution<float>( 120.f, 300.f )( c.rng );
        }
    }
    c.fly( dt, d_adv, m_scene.knobs.value( "speedP", 0.5f ) );
    putCam( c );
}

void ChainLab::putCam( const ChainCam &cam ) const
{
    if ( m_loc.camHost < 0 || m_loc.camZ < 0 || m_loc.camGaze < 0 )
        return;
    glUniform1f( m_loc.camHost, 1.f );
    glUniform1f( m_loc.camZ, cam.z );
    glUniform3f( m_loc.camGaze, static_cast<float>( cam.g0 ), static_cast<float>( cam.g1 ), cam.f );
}
