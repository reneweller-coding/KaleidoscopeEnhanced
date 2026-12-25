//---------------------------------------------------------------------------
//                              ChainLab
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The chain laboratories of EffectShader: the walk of their stages with the music, the acts of the flat
 *  labs, the surfaces and the camera of the 3D labs.
 *
 *  @author René Weller
 */

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <deque>
#include <map>
#include <random>
#include <string>
#include <typeinfo>
#include <vector>

#include "ChainWalk.h"
#include "EffectShader.h"
#include "LongRunVariety.h"
#include "coreclock.h"
#include "shader_setup.h"

/** The walk uniform of each stage (shown, target, fade). */
static const char *kWalkUni[WalkN] = { "walkA", "walkB", "walkC", "walkD", "walkS",
                                       "walkSpace", "walkCore", "walkBody", "walkO", "walkPiece" };
/* Where a lab's roll counts as poor (worldPoorness(), chainPoorness()) and where clearly good: the 3D lab's line
 * set on 48 rolls looked at by eye (0.4: 16 of 19 poor ones caught, 4 of 16 good ones moved -- 0.5 caught 12), the
 * flat labs' line on the 2D probe (Tools/chain2d_probe.py). */
static const float WorldLine = 0.4f;   ///< A 3D lab world above this worldPoorness() is poor.
static const float WorldClear = 0.3f;  ///< Below this a 3D lab world is clearly good (the repair stops there).
static const float ChainLine = 0.5f;   ///< A flat lab chain above this chainPoorness() is poor.
static const float ChainClear = 0.35f; ///< Below this a flat lab chain is clearly good.

static const int PieceGroups = 5; ///< Groups of the piece stage: cut, space, nested, whole, motif.

static const float TubeAhead = 28.f;   ///< The tunnel lab's next section begins this far ahead, in the haze.
static const float TubePassed = -1.4f; ///< Here it is behind the camera with all of its edge.

static std::vector<int> s_worldBag;       ///< Kinds of world still to come before one returns (nextWorldKind()).
static int              s_worldLast = -1; ///< The kind drawn last, so a new bag never starts with it.
static std::map<std::string, std::deque<std::string>> s_classLast; ///< Per stage knob the classes the labs showed last.

/**  Remembers a class a lab begins to show (classRepeats()).
 *
 * @param knob  The stage's knob. (in)
 * @param cls   The class's name. (in)
 *
 * @sideeffects
 *   Changes s_classLast.
 **/
static void noteClass( const char *knob, const std::string &cls )
{
    auto &q = s_classLast[knob];
    q.erase( std::remove( q.begin(), q.end(), cls ), q.end() );
    q.push_back( cls );
    if ( q.size() > 9 )
        q.pop_front();
}

/**  Whether a stage's class was among the last ones the labs showed: up to nine, at most half of the stage's classes.
 *
 * @param knob   The stage's knob. (in)
 * @param names  The stage's classes. (in)
 * @param k      The class. (in)
 *
 * @return
 *   True if it should wait until others have been shown.
 **/
static bool classRepeats( const char *knob, const std::vector<std::string> &names, int k )
{
    const auto it = s_classLast.find( knob );
    if ( it == s_classLast.end() || k < 0 || k >= static_cast<int>( names.size() ) )
        return false;
    const size_t most = std::min( it->second.size(), names.size() / 2 );
    return std::find( it->second.end() - static_cast<std::ptrdiff_t>( most ), it->second.end(),
                      names[static_cast<size_t>( k )] )
           != it->second.end();
}

/** What the chain lab on screen showed last (written every frame by stepChainWalk()).
 *
 * A chain lab that comes in while another one fades out starts on the
 * classes that one shows -- matched by class name, sub-variant included -- so
 * the crossfade between two labs keeps the chain and changes the rest (the
 * flat lab hands its chain to the tunnel, the 3D flight its world to the slice).
 **/
struct LastChain
{
    const EffectShader                                  *who = nullptr; ///< The lab that wrote it.
    std::string                                          frag;          ///< Its fragment file.
    std::chrono::steady_clock::time_point                when;          ///< When it was written.
    std::map<std::string, std::pair<std::string, float>> cls; ///< Stage knob -> (class shown, sub-variant 0..1).
};
static LastChain s_lastChain; ///< The chain on screen last (see LastChain).

static std::chrono::steady_clock::time_point s_noCarryAt;          ///< Last noCarryOver() call.
static bool                                  s_noCarrySet = false; ///< s_noCarryAt is valid.

void EffectShader::noCarryOver()
{
    s_noCarryAt = EngineClock::now();
    s_noCarrySet = true;
}

void EffectShader::carryChainOver()
{
    const auto now = EngineClock::now();
    if ( m_chainClasses.count( kWalkKnob[PieceStage] ) )
        return; // a lab that plays in acts opens with a world of its own
    if ( !s_lastChain.who || s_lastChain.who == this || now - s_lastChain.when > std::chrono::milliseconds( 1500 ) )
        return; // no other lab on screen right now
    if ( s_noCarrySet && now - s_noCarryAt < std::chrono::seconds( 5 ) )
    {
        s_noCarrySet = false; // one activation: the skip's
        return;
    }
    // The same lab again (a new roll of it): two of its chain stages carry over, so the new roll still shows itself.
    const bool same = s_lastChain.frag == fragmentName();
    int        keep[2] = { -1, -1 };
    if ( same )
    {
        keep[0] = rand() % 4;
        keep[1] = ( keep[0] + 1 + rand() % 3 ) % 4;
    }
    for ( int s = 0; s < WalkN; ++s )
    {
        if ( same && s != keep[0] && s != keep[1] )
            continue;
        if ( m_chainConsts.count( kWalkKnob[s] ) )
            continue; // a frozen scene keeps its own chain
        auto last = s_lastChain.cls.find( kWalkKnob[s] );
        auto mine = m_chainClasses.find( kWalkKnob[s] );
        if ( last == s_lastChain.cls.end() || mine == m_chainClasses.end() )
            continue;
        const auto &names = mine->second;
        const auto  at = std::find( names.begin(), names.end(), last->second.first );
        if ( at == names.end() )
            continue; // this lab has not got that class
        const float v = ( static_cast<float>( at - names.begin() ) + last->second.second )
                        / static_cast<float>( names.size() );
        for ( Uniform *u : m_uniforms )
            if ( u->getName() == kWalkKnob[s] )
            {
                u->restoreValue( v );
                m_walkCarried[s] = true;
            }
    }
    int n = 0;
    for ( bool b : m_walkCarried )
        n += b;
    if ( n )
        fprintf( stderr, "%s: %d stage(s) carried over from %s\n", fragmentName(), n, s_lastChain.frag.c_str() );
}

void EffectShader::resetChainWalk()
{
    // At most one of the stages A..D on a class that streams the picture into
    // an opening (tunnel, Droste zoom, log-polar spiral, pole stream), and that
    // one only every other time: with two or more nearly every roll of the flat
    // labs read as a tunnel.  A stage that gives its opening up moves to the
    // nearest class without one.  The half is decided from the rolled knob
    // itself (no draw from the scene's random stream), and the knobs are
    // constant for the whole activation, so this never shows as a jump.
    parseChainSource();
    for ( bool &b : m_walkCarried )
        b = false;
    carryChainOver();
    // a stage carried over keeps its class, opening or not (the lab going out obeyed the rule)
    bool opening = false;
    for ( int s = 0; s < 4; ++s )
        for ( Uniform *u : m_uniforms )
            if ( m_walkCarried[s] && u->getName() == kWalkKnob[s] && opensAt( s, u->snapshotValue() ) )
                opening = true;
    for ( int s = 0; s < 4; ++s )
        for ( Uniform *u : m_uniforms )
            if ( !m_walkCarried[s] && u->getName() == kWalkKnob[s] && opensAt( s, u->snapshotValue() ) )
            {
                const float h = u->snapshotValue() * 9173.13f;
                if ( opening || h - floorf( h ) < 0.5f )
                {
                    const float v = closedClass( s, u->snapshotValue() );
                    fprintf( stderr, "%s: stage %s %.3f -> %.3f (openings: at most one, half as often)\n",
                             fragmentName(), kWalkName[s], u->snapshotValue(), v );
                    u->restoreValue( v );
                }
                opening = true;
            }
    float morph = -1.f;
    for ( const Uniform *u : m_uniforms )
        if ( u->getName() == "morphP" )
            morph = u->snapshotValue();
    const bool host = m_walkHostLoc >= 0 || ( M_Headless && sourceHasWalk( m_fragmentShaderFilename ) );
    m_walkMorph = morph;
    bool has_pieces = false; // the entry has the piece knob
    // The ranges the preset entry allows (its <float> knob ranges): the walk
    // stays inside them.  The classes are sorted calm .. wild, so a range is a
    // character -- an Ambient lab walks only the calm part, a gallery lab only
    // the photo and the relief look.
    for ( int s = 0; s < WalkN; ++s )
    {
        float lo = 0.f, hi = 1.f;
        for ( const Uniform *u : m_uniforms )
        {
            if ( u->getName() != kWalkKnob[s] )
                continue;
            if ( s == PieceStage )
                has_pieces = true;
            if ( u->floatRange( lo, hi ) )
                break;
        }
        m_walkLo[s] = lo < 0.f ? 0.f : ( lo > 1.f ? 1.f : lo );
        m_walkHi[s] = hi < m_walkLo[s] ? m_walkLo[s] : ( hi > 1.f ? 1.f : hi );
        m_seenPos[s] = -1;
    }
    static const bool NoActs = getenv( "KALEIDO_NO_ACTS" ) != nullptr;
    const bool        plays = host && !NoActs && !m_compileFile.empty() && has_pieces && m_walkHi[PieceStage] > 0.f
                              && m_pieceGroups.size() == PieceGroups && !M_Headless;
    m_walk.active = host && ( plays || morph >= ( !m_compileFile.empty() ? 0.15f : 0.5f ) );
    // The labs keep off their poor rolls (17.10.2026): the 3D lab off worlds that show mostly haze or a fine-grained
    // carpet from its camera (worldPoorness(), structure stages 5..7), the flat labs off chains that turn the photo
    // into mush or a blur (chainPoorness(), stages A..D).  A poor roll moves one stage to another class in the
    // entry's range, tried in an order hashed from the rolled knobs (no draw from the scene's random stream): the
    // first roll clearly good (WorldClear, ChainClear), else the best one tried, if it is not poor.  (The first one
    // just below the line often still read as carpet.)  A chain stage never moves onto an opening (the rule above).
    {
        float    x[WalkN] = {};
        Uniform *k[WalkN] = {};
        for ( int s = 0; s <= 7; ++s )
            for ( Uniform *u : m_uniforms )
                if ( s != 4 && u->getName() == kWalkKnob[s] )
                {
                    k[s] = u;
                    x[s] = u->snapshotValue();
                }
        const float wp = worldPoorness( x ), cp = chainPoorness( x );
        const bool  world = wp > WorldLine; // which stages can help: the world's or the chain's
        if ( world || cp > ChainLine )
        {
            const float before = world ? wp : cp, clear = world ? WorldClear : ChainClear;
            float       rolled[WalkN];
            for ( int s = 0; s < WalkN; ++s )
                rolled[s] = x[s];
            int   best_s = -1;
            float best_v = 0.f, best_p = world ? WorldLine : ChainLine;
            for ( int i = 1; i <= 120; ++i )
            {
                const int s = world ? 5 + i % 3 : i % 4;
                if ( !k[s] || m_walkCarried[s] || m_walkHi[s] <= m_walkLo[s] )
                    continue;
                const float h = sinf( rolled[0] * 17.3f + rolled[1] * 41.9f + rolled[2] * 23.1f + rolled[3] * 11.7f
                                      + rolled[5] * 127.1f + rolled[6] * 311.7f + rolled[7] * 74.7f
                                      + static_cast<float>( i ) * 12.9898f )
                                * 43758.5453f;
                const float v = m_walkLo[s] + ( m_walkHi[s] - m_walkLo[s] ) * ( h - floorf( h ) );
                x[s] = v < 0.999f ? v : 0.999f;
                const float p = ( s < 4 && opensAt( s, x[s] ) ) ? 1.f
                                                                : ( world ? worldPoorness( x ) : chainPoorness( x ) );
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
            if ( best_s >= 0 )
            {
                fprintf( stderr, "%s: stage %s %.3f -> %.3f (a poor %s, %.2f -> %.2f)\n", fragmentName(),
                         kWalkName[best_s], rolled[best_s], best_v,
                         world ? "world: haze, carpet or stripes" : "chain: mush or blur", before, best_p );
                k[best_s]->restoreValue( best_v );
            }
        }
    }
    m_seenValid = false;
    m_specOff = false;
    m_specWait = 0.f;
    for ( int s = 0; s < WalkN; ++s )
    {
        float v = 0.f;
        for ( const Uniform *u : m_uniforms )
            if ( u->getName() == kWalkKnob[s] )
                v = u->snapshotValue();
        v = v < 0.f ? 0.f : ( v > 0.999f ? 0.999f : v );
        m_walk.x0[s] = m_walk.x1[s] = v;
        m_walk.f[s] = 0.f;
        m_walk.fading[s] = false;
        m_walk.hold[s] = 9.f * static_cast<float>( s ); // staggered: the stages come due one after another
    }
    m_walk.lastSection = m_walk.lastDrop = -1;
    m_walk.rest = 0.f;
    m_walk.lastPhrase = -1.f;
    m_walk.phraseN = 0;
    m_walk.energy = 0.5f;
    m_walk.harmCool = 8.f;
    m_walk.sectionLook.clear();
    m_walk.hasLast = false;
    m_walk.rng.seed( static_cast<unsigned>( rand() ) + 1u );
    m_walk.tiltA = m_walk.tiltTarget = 6.2831853f * static_cast<float>( m_walk.rng() % 10000u ) / 10000.f;
    m_walk.sectionTilt.clear();
    // The acts (23.12.2026): only with the chain run as passes (the lab's own shader draws one world), and only where
    // the entry lets the pieces in.  Such a lab never stands still, whatever morphP says.
    m_walk.acts = plays && !m_chain3D;
    m_walk.skins = plays && m_chain3D;
    if ( m_trial.have && std::find( s_worldBag.begin(), s_worldBag.end(), m_trial.next.kind ) == s_worldBag.end() )
        s_worldBag.insert( s_worldBag.begin(), m_trial.next.kind ); // rolled at the last visit, never shown
    m_trial.have = m_trial.settled = m_trial.back = m_trial.shows = false;
    m_trial.form = -1;
    m_trial.formSettled = m_trial.formShows = false;
    m_trial.job = WorldTrial::JobE::NONE;
    m_trial.low = 0;
    m_trial.sinceShown = 0.f;
    m_trial.at = -1.0;
    m_walk.empty = m_walk.hurry = false;
    m_walk.todo.clear();
    m_walk.phase = 0;
    m_walk.mask = 1.f;
    m_walk.age = 0.f;
    m_walk.photoB = 0.f;
    m_walk.whole = 0.f;
    m_walk.restPhase = 0;
    m_walk.restLast = false;
    m_walk.sectionWorld.clear();
    // A lab whose pieces stand still (no acts): their cut comes from the rolled knobs.
    {
        const float h = sinf( m_walk.x0[0] * 17.3f + m_walk.x0[1] * 41.9f + m_walk.x0[2] * 23.1f + m_walk.x0[3] * 11.7f
                              + m_walk.x0[PieceStage] * 74.7f )
                        * 43758.5453f;
        m_walk.pieceW[0] = floorf( 97.f * ( h - floorf( h ) ) );
        m_walk.pieceW[1] = m_walk.pieceW[0] + 1.f;
        m_walk.pieceW[2] = m_walk.pieceW[0] + 2.f;
        m_walk.pieceW[3] = 0.f;
    }
    if ( m_walk.skins )
        nextSkin( nullptr, 0.5f, EngineClock::epochSeconds(), true );
}

void EffectShader::startWalk( int s, float target, float dur )
{
    if ( m_walk.fading[s] || ( m_walkLoc[s] < 0 && s != 0 ) )
        return;
    // The shader mixes two whole 3D worlds while a structure stage fades: one at a time.
    if ( isStructure( s ) )
        for ( int o = 5; o <= 7; ++o )
            if ( m_walk.fading[o] )
                return;
    m_walk.x1[s] = target < 0.f ? 0.f : ( target > 0.999f ? 0.999f : target );
    // The same on the walk: a stage fades to a class with an opening only every
    // other time, and only while no other stage shows one or is fading to one.
    if ( s < 4 && opensAt( s, m_walk.x1[s] ) )
    {
        bool other = std::uniform_real_distribution<float>( 0.f, 1.f )( m_walk.rng ) < 0.5f;
        for ( int o = 0; o < 4; ++o )
            if ( o != s && ( opensAt( o, m_walk.x0[o] ) || ( m_walk.fading[o] && opensAt( o, m_walk.x1[o] ) ) ) )
                other = true;
        if ( other )
            m_walk.x1[s] = closedClass( s, m_walk.x1[s] );
    }
    m_walk.f[s] = 0.f;
    // The world is another one now: what was picked ahead for it (this stage's target is taken) counts no more.
    if ( isStructure( s ) )
        std::fill( m_walk.hasNext + 5, m_walk.hasNext + 8, false );
    if ( auto c = m_chainClasses.find( kWalkKnob[s] ); c != m_chainClasses.end() && !c->second.empty() )
    {
        const int k = classPos( m_walk.x1[s], static_cast<int>( c->second.size() ) );
        if ( c->second[static_cast<size_t>( k )] != "none" )
            noteClass( kWalkKnob[s], c->second[static_cast<size_t>( k )] );
    }
    // dur is given at 120 BPM; with a steady beat it becomes the same number
    // of beats at the real tempo (so a fade spans whole bars of this song).
    const float bpm = 40.f + 160.f * m_lastAudioForBake.estimatedBPM;
    if ( m_lastAudioForBake.estimatedBPM > 0.01f && m_lastAudioForBake.rhythmStrength > 0.35f )
        dur = floorf( dur * 2.f + 0.5f ) * 60.f / bpm; // beats at 120 BPM -> seconds now
    dur = std::max( dur, M_CalmFadeMin ); // a calm preset: as long as its scene fades (the walk's rate stays <= 1)
    m_walk.fadeDur[s] = dur > 0.3f ? dur : 0.3f;
    m_walk.fading[s] = true;
    const auto  n = m_chainClasses.find( kWalkKnob[s] );
    const char *to = n == m_chainClasses.end() || n->second.empty()
                         ? ""
                         : n->second[static_cast<size_t>( classPos( target, static_cast<int>( n->second.size() ) ) )]
                               .c_str();
    fprintf( stderr, "WALK %s stage %s: %.3f -> %.3f %s, %.1f s at music speed %.2f\n", fragmentName(), kWalkName[s],
             m_walk.x0[s], m_walk.x1[s], to, m_walk.fadeDur[s], m_walk.rate );
}

float EffectShader::pickWalk( int s, float Eb, double now )
{
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    // In an act a stage of the chain never walks to 'none': the world would lose it.
    const auto  names = m_chainClasses.find( kWalkKnob[s] );
    const float none = ( m_walk.acts || m_walk.skins ) && s < 4 && names != m_chainClasses.end()
                               && !names->second.empty()
                           ? 1.f / static_cast<float>( names->second.size() )
                           : 0.f;
    // A target on the calm..energetic scale of the classes, with some spread.  The spread is
    // wider in calm music, which otherwise kept to a handful of classes for
    // hours, and a target past either end is reflected back: clamped, a drone
    // put a fifth of all its targets on the first class ('none').
    const float spread = 0.25f + 0.15f * ( 1.f - Eb );
    auto        pick = [&]()
    {
        float v = 0.08f + 0.84f * Eb + ( uni( m_walk.rng ) - 0.5f ) * 2.f * spread;
        v = v < 0.f ? -v : ( v > 1.f ? 2.f - v : v );
        return v < 0.f ? 0.f : ( v > 1.f ? 1.f : v );
    };
    // Taste and novelty: of six such targets for stage s -- mapped into the
    // range the preset entry allows for it (walkTarget) -- one with odds after
    // its class's learnt taste (classTaste) times its novelty (classNoveltyAt:
    // a class seen minutes ago is five times less likely than one not seen for
    // six hours).  With equal weights that is the same as one target.
    auto pick_one = [&]()
    {
        float c[6], w[6], sum = 0.f;
        for ( int i = 0; i < 6; ++i )
        {
            c[i] = walkTarget( pick(), std::max( m_walkLo[s], none ), std::max( m_walkHi[s], none ) );
            w[i] = classTaste( s, c[i] ) * classNoveltyAt( s, c[i], now );
            if ( s != OrderStage && names != m_chainClasses.end()
                 && classRepeats( kWalkKnob[s], names->second,
                                  classPos( c[i], static_cast<int>( names->second.size() ) ) ) )
                w[i] *= 0.02f; // the others first
            sum += w[i];
        }
        float r = uni( m_walk.rng ) * sum;
        for ( int i = 0; i < 5; ++i )
        {
            if ( r < w[i] )
                return c[i];
            r -= w[i];
        }
        return c[5];
    };
    // The labs walk only to good rolls (worldPoorness() up to WorldLine, chainPoorness() up to ChainLine): a
    // structure or chain target that would make a poor one is drawn again, a dozen times at most.
    float v = pick_one();
    if ( s == 4 || s > 7 )
        return v;
    float x[WalkN];
    for ( int o = 0; o < WalkN; ++o )
        x[o] = m_walk.x0[o];
    for ( int i = 0; i < 12; ++i )
    {
        x[s] = v;
        const bool plain = ( m_walk.acts || m_walk.skins ) && s == 0 && m_walk.kind == 1
                           && std::find( m_plainMaps.begin(), m_plainMaps.end(),
                                         classPos( v, static_cast<int>( m_chainClasses[kWalkKnob[0]].size() ) ) )
                                  != m_plainMaps.end();
        if ( !plain && ( isStructure( s ) ? worldPoorness( x ) <= WorldLine : chainPoorness( x ) <= ChainLine ) )
            break;
        v = pick_one();
    }
    return v;
}

int actSweep( float *secs )
{
    static const float hold = []()
    {
        const char *e = getenv( "KALEIDO_ACT_SWEEP" );
        return e && *e && e[1] ? static_cast<float>( atof( e + 1 ) ) : 8.f;
    }();
    if ( secs )
        *secs = hold;
    static const int stage = []()
    {
        const char *e = getenv( "KALEIDO_ACT_SWEEP" );
        if ( !e || !*e )
            return -1;
        return *e == 'P' ? PieceStage : ( *e >= 'A' && *e <= 'D' ? *e - 'A' : -1 );
    }();
    return stage;
}

// ---- The acts of the 2D lab (23.12.2026) ----------------------------------------
// The lab showed one kind of picture for its whole stay: a chain of up to four maps, nearly always with a mirror in it,
// so every roll read as a kaleidoscope a little more or less bent.  Now it plays in acts.  A world is of one of nine
// kinds -- a mirror chain, a map, the photo flowing, cut into pieces, laid out in space, nested in itself, or a mosaic
// with a chain in every piece -- and no kind returns before the others were shown.  A new world comes in behind a mask
// at a music section (or a drop, or a phrase boundary once the world has stood its time); at times the mask stops half
// way, and two worlds share the picture for a while.

bool EffectShader::stageOn( int s ) const
{
    const auto n = m_chainClasses.find( kWalkKnob[s] );
    return n != m_chainClasses.end() && !n->second.empty()
           && classPos( m_walk.x0[s], static_cast<int>( n->second.size() ) ) != 0;
}

int EffectShader::nextWorldKind()
{
    // Test hook KALEIDO_ACT_KINDS=7,8,0: these kinds in turn.
    static const char *Kinds = getenv( "KALEIDO_ACT_KINDS" );
    if ( Kinds && *Kinds )
    {
        static size_t     at = 0;
        const std::string all( Kinds );
        const size_t      end = std::min( all.find( ',', at ), all.size() );
        const int         k = std::clamp( atoi( all.substr( at, end - at ).c_str() ), 0, WorldKinds - 1 );
        at = end < all.size() ? end + 1 : 0;
        return k;
    }
    const bool flat = m_chainBake <= 0 && !m_chain3D;
    // The bag is shared by all labs: one that is a space of its own leaves the tunnel in it for the flat lab.
    if ( s_worldBag.empty() || ( !flat && s_worldBag.size() == 1 && s_worldBag[0] == TunnelKind ) )
    {
        s_worldBag.clear();
        for ( int k = 0; k < WorldKinds; ++k )
            s_worldBag.push_back( k );
        std::shuffle( s_worldBag.begin(), s_worldBag.end(), m_walk.rng );
        if ( s_worldBag.back() == s_worldLast )
            std::swap( s_worldBag.back(), s_worldBag.front() );
    }
    if ( !flat && s_worldBag.back() == TunnelKind )
        std::swap( s_worldBag.back(), s_worldBag.front() );
    s_worldLast = s_worldBag.back();
    s_worldBag.pop_back();
    return s_worldLast;
}

EffectShader::ChainWorld EffectShader::shownWorld() const
{
    ChainWorld c;
    c.kind = m_walk.kind;
    for ( int s = 0; s < WalkN; ++s )
    {
        c.x0[s] = m_walk.x0[s];
        c.x1[s] = m_walk.x1[s];
        c.f[s] = m_walk.f[s];
        c.fadeDur[s] = m_walk.fadeDur[s];
        c.fading[s] = m_walk.fading[s];
    }
    for ( int i = 0; i < 4; ++i )
    {
        c.pieceW[i] = m_walk.pieceW[i];
        c.tube[i] = m_walk.tube[i];
    }
    c.photoB = m_walk.photoB;
    c.farLight = m_walk.farLight;
    c.hall[0] = m_walk.hall[0];
    c.hall[1] = m_walk.hall[1];
    c.tubeSeed = m_walk.tubeSeed;
    c.whole = m_walk.whole;
    return c;
}

void EffectShader::buildWorld( int kind, float Eb, double now )
{
    ChainWalk                            &w = m_walk;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    w.kind = kind;
    for ( int s = 0; s < WalkN; ++s )
    {
        w.f[s] = 0.f;
        w.fading[s] = false;
        w.hold[s] = 20.f * uni( w.rng );
    }
    for ( int s : { 0, 1, 2, 3, PieceStage } ) // every stage 'none'; the kind sets its own below
        w.x0[s] = 0.5f / static_cast<float>( m_chainClasses[kWalkKnob[s]].size() );
    w.x0[OrderStage] = m_walkLo[OrderStage] + ( m_walkHi[OrderStage] - m_walkLo[OrderStage] ) * uni( w.rng );
    // A stage of the chain; at most one with an opening, and that only every other time (startWalk()).
    auto chain = [&]( int s )
    {
        float v = pickWalk( s, Eb, now );
        if ( opensAt( s, v ) )
        {
            bool other = uni( w.rng ) < 0.5f;
            for ( int o = 0; o < 4; ++o )
                other = other || ( o != s && opensAt( o, w.x0[o] ) );
            if ( other )
                v = closedClass( s, v );
        }
        w.x0[s] = v;
    };
    // The pieces: one of five classes of a group (cut, space, nested, whole), with odds after taste and novelty; big
    // keeps the sub-variant low, where the pieces are large.
    auto piece = [&]( int group, bool big )
    {
        const int all = static_cast<int>( m_chainClasses[kWalkKnob[PieceStage]].size() );
        int       first = 1;
        for ( int g = 0; g < group; ++g )
            first += m_pieceGroups[static_cast<size_t>( g )];
        float c[5], wt[5], sum = 0.f;
        for ( int i = 0; i < 5; ++i )
        {
            const int k = first
                          + static_cast<int>( w.rng()
                                              % static_cast<unsigned>( m_pieceGroups[static_cast<size_t>( group )] ) );
            c[i] = ( static_cast<float>( k ) + 0.03f + ( big ? 0.42f : 0.94f ) * uni( w.rng ) )
                   / static_cast<float>( all );
            wt[i] = classTaste( PieceStage, c[i] ) * classNoveltyAt( PieceStage, c[i], now );
            if ( classRepeats( kWalkKnob[PieceStage], m_chainClasses[kWalkKnob[PieceStage]], k ) )
                wt[i] *= 0.02f;
            sum += wt[i];
        }
        float r = uni( w.rng ) * sum;
        int   i = 0;
        while ( i < 4 && r >= wt[i] )
            r -= wt[i++];
        w.x0[PieceStage] = c[i];
    };
    switch ( kind )
    {
        case 0: // a mirror chain: the kaleidoscopes and lattices, two or three maps long
            chain( 1 );
            if ( uni( w.rng ) < 0.8f )
                chain( 0 );
            if ( uni( w.rng ) < 0.45f )
                chain( uni( w.rng ) < 0.5f ? 2 : 3 );
            break;
        case 1: // a map: the photo bent by one great map, no mirror over it
        {
            const int n = static_cast<int>( m_chainClasses[kWalkKnob[0]].size() );
            for ( int i = 0; i < 10; ++i )
            {
                chain( 0 );
                if ( std::find( m_plainMaps.begin(), m_plainMaps.end(), classPos( w.x0[0], n ) ) == m_plainMaps.end() )
                    break;
            }
            if ( uni( w.rng ) < 0.35f )
                chain( 2 );
            if ( uni( w.rng ) < 0.35f )
                chain( 3 );
            break;
        }
        case 2: // the photo left whole and flowing
            piece( 3, false );
            if ( uni( w.rng ) < 0.3f )
                chain( 3 );
            break;
        case 3: // cut into pieces
            piece( 0, false );
            break;
        case 4: // laid out in space (the tunnel and the 3D labs are spaces already: there cut up, or whole and moving)
            piece( m_chainBake <= 0 && !m_chain3D ? 1 : ( uni( w.rng ) < 0.5f ? 0 : 3 ), false );
            break;
        case 5: // nested in itself
            piece( 2, false );
            if ( uni( w.rng ) < 0.2f )
                chain( 3 );
            break;
        case TunnelKind: // a tunnel: pieces on its wall, or a chain
            if ( uni( w.rng ) < 0.6f )
            {
                const float r = uni( w.rng );
                piece( r < 0.5f ? 0 : ( r < 0.75f ? 3 : 4 ), false );
            }
            else
                chain( uni( w.rng ) < 0.6f ? 1 : 0 );
            break;
        case 8: // cut along the photo's own outlines
            piece( 4, false );
            break;
        default: // a mosaic: every large piece with a map or a mirror in it
            piece( uni( w.rng ) < 0.7f ? 0 : 2, true );
            chain( uni( w.rng ) < 0.5f ? 0 : 1 );
            break;
    }
    if ( const int sweep = actSweep(); sweep >= 0 )
    {
        static int k = 0;
        for ( int s : { 0, 1, 2, 3, PieceStage } )
            w.x0[s] = 0.5f / static_cast<float>( m_chainClasses[kWalkKnob[s]].size() );
        const int n = static_cast<int>( m_chainClasses[kWalkKnob[sweep]].size() );
        k = k % ( n - 1 ) + 1;
        w.x0[sweep] = ( static_cast<float>( k ) + 0.03f + 0.94f * uni( w.rng ) ) / static_cast<float>( n );
    }
    for ( int s = 0; s < WalkN; ++s )
        w.x1[s] = w.x0[s];
    w.pieceW[0] = static_cast<float>( w.rng() % 97u );
    w.pieceW[1] = static_cast<float>( w.rng() % 89u );
    w.pieceW[2] = static_cast<float>( 100u + w.rng() % 89u );
    w.pieceW[3] = 0.f;
    w.photoB = uni( w.rng ) < 0.4f ? 1.f : 0.f;
    w.glideWait = 9.f + 8.f * uni( w.rng );
    if ( m_chainBake > 0 || kind == TunnelKind )
        buildTube();
    if ( kind == TunnelKind )
    {
        // Pieces meet at a corner of the tube, so theirs has some, and they show.
        if ( classPos( w.x0[PieceStage], static_cast<int>( m_chainClasses[kWalkKnob[PieceStage]].size() ) ) > 0 )
        {
            if ( w.tube[0] < 3.f )
                w.tube[0] = 6.f;
            w.tube[1] = std::min( w.tube[1], 0.25f );
        }
        w.tube[2] *= 0.6f; // the camera flies closer to the wall here than in the tunnel lab
        w.hall[0] = uni( w.rng ) < 0.45f ? 0.f : 0.5f + 0.9f * uni( w.rng );
        w.hall[1] = 6.2831853f * uni( w.rng );
        w.tubeSeed = 6.2831853f * uni( w.rng );
    }
}

EffectShader::ChainWorld EffectShader::rollWorld( int kind, float Eb, double now )
{
    const ChainWalk was = m_walk;
    buildWorld( kind, Eb, now );
    const ChainWorld       c = shownWorld();
    const std::minstd_rand rng = m_walk.rng;
    m_walk = was;
    m_walk.rng = rng;
    return c;
}

void EffectShader::setWorld( const ChainWorld &c )
{
    ChainWalk                            &w = m_walk;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    w.kind = c.kind;
    for ( int s = 0; s < WalkN; ++s )
    {
        w.x0[s] = w.x1[s] = c.fading[s] ? c.x1[s] : c.x0[s];
        w.f[s] = 0.f;
        w.fading[s] = false;
        w.hold[s] = 20.f * uni( w.rng );
    }
    for ( int i = 0; i < 4; ++i )
    {
        w.pieceW[i] = c.pieceW[i];
        w.tube[i] = c.tube[i];
    }
    w.photoB = c.photoB;
    w.farLight = c.farLight;
    w.hall[0] = c.hall[0];
    w.hall[1] = c.hall[1];
    w.tubeSeed = c.tubeSeed;
    w.glideWait = 9.f + 8.f * uni( w.rng );
}

void EffectShader::announceWorld( double now )
{
    const ChainWalk &w = m_walk;
    // the log line of the world (the walk's own lines follow the stages)
    std::string line;
    for ( int s : { PieceStage, 0, 1, 2, 3 } )
    {
        const auto &names = m_chainClasses[kWalkKnob[s]];
        const int   k = classPos( w.x0[s], static_cast<int>( names.size() ) );
        if ( k > 0 )
        {
            line += std::string( line.empty() ? "" : " | " ) + kWalkName[s] + " " + names[static_cast<size_t>( k )];
            noteClass( kWalkKnob[s], names[static_cast<size_t>( k )] );
        }
    }
    static const double t0 = now; // seconds since the first world, to find a spot of an export in the log
    fprintf( stderr, "ACT %s world %s: %s%s, t=%.1f\n", fragmentName(), kWorldName[w.kind], line.c_str(),
             w.photoB > 0.5f ? " (second photo)" : "", now - t0 );
    if ( m_chainBake > 0 || w.kind == TunnelKind )
        fprintf( stderr, "ACT %s tube: %.0f sides, corners %.2f, turn %.2f, ribs %.2f, far light %.1f\n",
                 fragmentName(), w.tube[0], w.tube[1], w.tube[2], w.tube[3], w.farLight );
}

void EffectShader::nextSkin( const std::array<float, WalkStages> *back, float Eb, double now, bool at_once )
{
    ChainWalk               &w = m_walk;
    const ChainWalk          was = w;
    std::array<float, WalkN> to;
    auto                     pos = [&]( int s, float x )
    { return classPos( x, static_cast<int>( m_chainClasses[kWalkKnob[s]].size() ) ); };
    if ( back )
        to = *back;
    else
    {
        setWorld( takeWorld( Eb, now ) );
        for ( int s = 0; s < WalkN; ++s ) // a surface: the world under it is not its business
            if ( isStructure( s ) || s == 4 )
                w.x0[s] = was.x0[s];
        announceWorld( now );
        std::copy( w.x0, w.x0 + WalkN, to.begin() );
        std::copy( w.pieceW, w.pieceW + 4, w.skinW );
    }
    w.skinAge = 0.f;
    w.skin = to;
    if ( at_once )
    {
        for ( int s = 0; s < WalkN; ++s ) // the world itself stays as it was rolled
            if ( isStructure( s ) || s == 4 )
                w.x0[s] = w.x1[s] = was.x0[s];
        return;
    }
    // From here on the walk goes there stage by stage: what is on screen stays as it was.
    for ( int s = 0; s < WalkN; ++s )
    {
        w.x0[s] = was.x0[s];
        w.x1[s] = was.x1[s];
        w.f[s] = was.f[s];
        w.fading[s] = was.fading[s];
        w.hold[s] = was.hold[s];
    }
    std::copy( was.pieceW, was.pieceW + 4, w.pieceW );
    w.glideWait = was.glideWait;
    // First the old pieces join again, then the new maps come in before the old ones leave -- so the surface is never
    // bare -- and last it breaks into the new pieces.
    w.todo.clear();
    auto shown = [&]( int s )
    { return w.fading[s] ? w.x1[s] : w.x0[s]; };
    const bool pieces = pos( PieceStage, shown( PieceStage ) ) > 0;
    const bool other = pos( PieceStage, shown( PieceStage ) ) != pos( PieceStage, to[PieceStage] );
    if ( pieces && other )
        w.todo.push_back( { PieceStage, 0.f } );
    for ( const bool comes : { true, false } )
        for ( int s = 0; s < 4; ++s )
            if ( ( pos( s, to[s] ) > 0 ) == comes && pos( s, to[s] ) != pos( s, shown( s ) ) )
                w.todo.push_back( { s, to[s] } );
    if ( other && pos( PieceStage, to[PieceStage] ) > 0 )
        w.todo.push_back( { PieceStage, to[PieceStage] } );
}

void EffectShader::stepSkin( const AudioFeatures &f, float dt, float Eb, bool phrase_turn, double now )
{
    ChainWalk  &w = m_walk;
    const bool  calm = M_CalmFadeMin > 0.f;
    const float pace = std::clamp( w.rate, 0.6f, calm ? 1.f : 1.5f ), step = dt * pace;
    glidePieces( step, phrase_turn );
    w.skinAge += step;
    // Without a new section for long, a new surface all the same.
    if ( w.todo.empty() && w.skinAge > ( calm ? 75.f : 48.f ) )
        nextSkin( nullptr, Eb, now, false );
    for ( bool b : w.fading )
        if ( b )
            return;
    if ( w.todo.empty() )
        return;
    const std::pair<int, float> next = w.todo.front();
    w.todo.erase( w.todo.begin() );
    if ( next.first == PieceStage && next.second > 0.f )
        std::copy( w.skinW, w.skinW + 4, w.pieceW ); // nothing of the old pieces is left on screen
    startWalk( next.first, next.second, isStructure( next.first ) ? 9.f : 4.f );
    (void)f;
}

void EffectShader::glidePieces( float step, bool phrase_turn )
{
    ChainWalk                            &w = m_walk;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    const bool                            calm = M_CalmFadeMin > 0.f;
    if ( !stageOn( PieceStage ) )
        return;
    if ( w.pieceW[3] > 0.f )
    {
        w.pieceW[3] += step / ( calm ? 14.f : 8.f );
        if ( w.pieceW[3] >= 1.f )
        {
            w.pieceW[1] = w.pieceW[2];
            w.pieceW[2] = static_cast<float>( w.rng() % 997u ) + 0.5f;
            w.pieceW[3] = 0.f;
            w.glideWait = ( calm ? 26.f : 18.f - 9.f * w.energy ) * ( 0.8f + 0.5f * uni( w.rng ) );
        }
    }
    else
    {
        w.glideWait -= step;
        if ( ( phrase_turn && w.glideWait < 5.f ) || w.glideWait <= 0.f )
            w.pieceW[3] = 1e-5f;
    }
}

void EffectShader::buildTube()
{
    ChainWalk                            &w = m_walk;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    const float                           before = w.tube[0];
    // never the same number of sides twice running; a square and a hexagon more often than a round tube
    static const float Sides[8] = { 0.f, 3.f, 4.f, 4.f, 5.f, 6.f, 6.f, 8.f };
    do
        w.tube[0] = Sides[w.rng() % 8u];
    while ( w.tube[0] == before );
    w.tube[1] = uni( w.rng ) < 0.5f ? 0.f : 0.5f * uni( w.rng );
    w.tube[2] = uni( w.rng ) < 0.5f ? 0.f : ( uni( w.rng ) < 0.5f ? -1.f : 1.f ) * ( 0.06f + 0.2f * uni( w.rng ) );
    w.tube[3] = uni( w.rng ) < 0.65f ? 0.f : 0.06f + 0.08f * uni( w.rng );
    w.farLight = uni( w.rng ) < 0.6f ? 1.f : 1.8f + 1.4f * uni( w.rng );
}

void EffectShader::beginAct( const ChainWorld &to, bool back, float dur, bool two, double now )
{
    ChainWalk                            &w = m_walk;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    w.old = shownWorld();
    w.whole = 0.f;
    ++w.actN;
    setWorld( to );
    if ( back )
    {
        m_trial.back = true; // the photo is another one since: looked at while the mask is still shut
        fprintf( stderr, "ACT %s world %s: back with its section\n", fragmentName(), kWorldName[w.kind] );
    }
    else
    {
        if ( two && uni( w.rng ) < 0.7f && m_trial.ok[w.old.photoB > 0.5f ? 0 : 1] )
            w.photoB = 1.f - w.old.photoB; // side by side: two photos
        announceWorld( now );
    }
    m_trial.low = 0;
    m_trial.sinceShown = 0.f;
    const bool calm = M_CalmFadeMin > 0.f;
    w.age = 0.f;
    w.rest = 0.f;
    w.phase = 1;
    w.mask = w.maskFrom = w.maskU = 0.f;
    w.maskTo = two ? 0.44f + 0.12f * uni( w.rng ) : 1.f;
    w.maskDur = w.hurry ? std::min( dur, 2.8f ) : std::max( dur, M_CalmFadeMin ); // nothing to see: no calm fade of it
    w.maskKind = ( w.maskKind + 1 + static_cast<int>( w.rng() % 9u ) ) % 10;      // never the same mask twice running
    // Into a tunnel and out of it: mostly through its mouth, which comes nearer like a door one walks through.
    if ( m_chainBake <= 0 && ( w.kind == TunnelKind || w.old.kind == TunnelKind ) && uni( w.rng ) < 0.8f )
    {
        w.maskKind = 10;
        w.maskDur *= 1.25f;
    }
    w.maskSeed = static_cast<float>( w.rng() % 97u );
    // The edge: soft like a haze or narrow like a cut.  Clouds and the photo's own light and depth are always soft.
    const bool haze = w.maskKind == 0 || w.maskKind == 4 || w.maskKind == 5;
    const bool soft = w.maskKind != 10 && ( haze || uni( w.rng ) < ( calm ? 0.8f : 0.45f ) );
    w.maskEdge = soft ? 0.16f + 0.24f * uni( w.rng ) : 0.02f + 0.04f * uni( w.rng );
    if ( m_chainBake > 0 )
    {
        // A tunnel's next section begins in the haze and comes with the flight; so that it does not take minutes in
        // calm music it comes a little faster than that (a drop: a good deal).
        w.ahead = TubeAhead;
        w.maskKind %= 4;
        w.approach = TubeAhead
                     / std::max( w.maskDur < 3.f ? 5.f : ( calm ? 44.f : 26.f ), w.hurry ? 0.f : M_CalmFadeMin );
        fprintf( stderr, "ACT %s section, edge %d, %.1f units a second\n", fragmentName(), w.maskKind, w.approach );
        return;
    }
    fprintf( stderr, "ACT %s mask %d, edge %.2f, %.1f s%s\n", fragmentName(), w.maskKind, w.maskEdge, w.maskDur,
             two ? ", two worlds" : "" );
}

void EffectShader::stepRest( float step, float Eb, bool section, bool drop, bool phrase_turn, double now )
{
    ChainWalk                            &w = m_walk;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    const bool                            calm = M_CalmFadeMin > 0.f;
    w.restU += w.restPhase == 2 ? step : step / w.restDur;
    if ( w.restPhase == 1 && w.restU >= 1.f )
    {
        w.restPhase = 2;
        w.restU = 0.f;
    }
    else if ( w.restPhase == 2
              && ( drop || w.restU > w.restHold || ( ( section || phrase_turn ) && w.restU > 0.4f * w.restHold ) ) )
    {
        const float      photo = w.photoB;
        const ChainWorld next = takeWorld( Eb, now );
        // Out of the whole photo through the tunnel's mouth; and a world this photo does not show comes behind a mask,
        // with the other one.
        if ( next.kind == TunnelKind || !m_trial.ok[photo > 0.5f ? 1 : 0] )
        {
            w.whole = 1.f;
            w.restPhase = 0;
            beginAct( next, false, drop ? 2.f : 7.f, false, now );
            return;
        }
        // Both worlds are the same whole photo now, so the change itself cannot be seen.
        setWorld( next );
        w.photoB = photo;
        announceWorld( now );
        m_trial.low = 0;
        m_trial.sinceShown = 0.f;
        w.age = 0.f;
        w.restPhase = 3;
        w.restU = 0.f;
        w.restDur = drop ? 1.5f : std::max( 4.5f + 2.f * uni( w.rng ), calm ? 0.8f * M_CalmFadeMin : 0.f );
    }
    else if ( w.restPhase == 3 && w.restU >= 1.f )
        w.restPhase = 0;
    const float u = std::clamp( w.restU, 0.f, 1.f ), e = u * u * ( 3.f - 2.f * u );
    w.whole = w.restPhase == 1 ? e : ( w.restPhase == 2 ? 1.f : ( w.restPhase == 3 ? 1.f - e : 0.f ) );
}

bool EffectShader::leaveWorld( bool soon )
{
    ChainWalk &w = m_walk;
    if ( m_labProg == m_shProgId && m_labLoc[0] >= 0 )
        return m_lab.leave();
    if ( !w.active || actSweep() >= 0 )
        return false;
    if ( w.acts )
    {
        if ( w.phase != 0 || w.restPhase != 0 || w.age < 5.f )
            return false;
        w.empty = true;
        w.hurry = !soon;
        return true;
    }
    if ( !m_chain3D )
        return false;
    // What was tried out of sight and shows something: another surface on this world, or else another world under it.
    if ( triesWorlds() )
    {
        WorldTrial  &t = m_trial;
        const float  Eb = std::min( w.energy + 0.3f * m_audioSeen.buildUp, 1.f );
        const double now = EngineClock::epochSeconds();
        bool         busy = !w.todo.empty();
        for ( bool b : w.fading )
            busy = busy || b;
        if ( soon && busy )
            return false; // something is on its way already, and the look was at what comes of it: the next look
        if ( !busy && t.have && t.settled && t.shows )
        {
            nextSkin( nullptr, Eb, now, false );
            return true;
        }
        if ( const int s = nextForm(); s >= 0 && s == t.form && t.formSettled && t.formShows )
        {
            startWalk( s, takeWalk( s, Eb, now ), 5.f );
            return w.fading[s];
        }
        if ( soon )
            return false; // nothing better is known yet
    }
    for ( int s : { 6, 5 } ) // the fold core first: it is what pushes the bodies out of the cells
        if ( !w.fading[5] && !w.fading[6] && !w.fading[7] && w.x0[s] > 0.05f )
        {
            startWalk( s, 0.02f, 4.f );
            return w.fading[s];
        }
    return false;
}

void EffectShader::stepActs( const AudioFeatures &f, float dt, float Eb, bool section, bool drop, bool phrase_turn,
                             double now )
{
    ChainWalk                            &w = m_walk;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    const bool                            calm = M_CalmFadeMin > 0.f;
    const float E = w.energy, pace = std::clamp( w.rate, 0.75f, calm ? 1.f : 1.5f ), step = dt * pace;
    w.age += step;
    if ( w.restPhase != 0 )
        stepRest( step, Eb, section, drop, phrase_turn, now );
    float hold = 0.f;
    if ( actSweep( &hold ) >= 0 )
    {
        if ( w.phase == 0 && w.restPhase == 0 && w.age > ( hold - 1.f ) * pace )
            beginAct( rollWorld( nextWorldKind(), Eb, now ), false, 1.f, false, now );
        section = drop = phrase_turn = false;
    }

    // The pieces glide on to their next view: at a phrase boundary, or when they have stood long enough.
    glidePieces( step, phrase_turn );

    // The tunnel's flight (gT in Tools/scenegen/src/ChainLabTunnel.glsl): how far it has got since the last step.
    float flown = 0.f;
    if ( m_chainBake > 0 )
    {
        float speed_p = 0.5f;
        for ( const Uniform *u : m_uniforms )
            if ( u->getName() == "speedP" )
                speed_p = std::clamp( u->snapshotValue(), 0.f, 1.f );
        const double at = ( 0.3 + 0.5 * speed_p ) * m_lastSceneTime + 2.0 * f.audioAdvance;
        flown = static_cast<float>( at - w.way );
        w.way = at;
        if ( flown < 0.f || flown > 2.f ) // the scene's clock began again
            flown = 0.f;
    }

    // The mask between two worlds; the old one finishes what it had begun.
    if ( w.phase != 0 )
    {
        for ( int s = 0; s < WalkN; ++s )
            if ( w.old.fading[s] )
            {
                w.old.f[s] += dt * w.rate / std::max( w.old.fadeDur[s], 0.3f );
                if ( w.old.f[s] >= 1.f )
                {
                    w.old.x0[s] = w.old.x1[s];
                    w.old.f[s] = 0.f;
                    w.old.fading[s] = false;
                }
            }
        if ( w.old.pieceW[3] > 0.f )
        {
            w.old.pieceW[3] += step / ( calm ? 14.f : 8.f );
            if ( w.old.pieceW[3] >= 1.f )
            {
                w.old.pieceW[1] = w.old.pieceW[2];
                w.old.pieceW[3] = 0.f;
            }
        }
        if ( m_chainBake > 0 )
        {
            // The coming section: the flight brings it, at least as fast as it was told to come.
            w.ahead -= std::max( flown, dt * w.approach );
            w.mask = std::min( 1.f - w.ahead / TubeAhead, 1.f );
            if ( w.ahead < TubePassed )
                w.phase = 0;
        }
        else if ( w.phase == 2 )
        {
            // two worlds side by side: the border breathes
            w.maskU += step;
            w.mask = w.maskTo + 0.06f * ( 1.f - cosf( 0.17f * w.maskU ) );
            if ( section || ( drop && w.maskU > 4.f ) || ( phrase_turn && w.maskU > w.stand )
                 || w.maskU > 1.3f * w.stand )
            {
                w.phase = 3;
                w.maskFrom = w.mask;
                w.maskTo = 1.f;
                w.maskU = 0.f;
                w.maskDur = std::max( drop ? 1.6f : 5.f + 3.f * uni( w.rng ), 0.7f * M_CalmFadeMin );
            }
        }
        else
        {
            w.maskU += step / w.maskDur;
            const float u = w.maskU < 1.f ? w.maskU : 1.f;
            w.mask = w.maskFrom + ( w.maskTo - w.maskFrom ) * u * u * ( 3.f - 2.f * u );
            if ( w.maskU >= 1.f )
            {
                w.phase = w.maskTo < 1.f ? 2 : 0;
                w.maskU = 0.f;
                w.stand = 12.f + 14.f * uni( w.rng );
            }
        }
    }

    // The next world: with the music's section once the current one has been on for a while, on a drop, at a phrase
    // boundary when its time is up -- or without any of them a little later.
    // (The labs' stays were cut to a few minutes on 23.12.2026: an act of 30 to 55 seconds, so that a visit still shows
    // two to five of them.)
    const float len = ( calm ? 55.f : 46.f ) - 16.f * E;
    const bool  empty = w.empty; // nothing to see (leaveWorld())
    bool        turned = false;
    w.empty = false;
    if ( w.phase == 0 && w.restPhase == 0
         && ( empty || ( section && w.age > 14.f ) || ( drop && w.age > 8.f ) || ( phrase_turn && w.age > len )
              || w.age > 1.25f * len ) )
    {
        const ChainWorld *back = nullptr;
        if ( section && f.sectionKnown && f.sectionId >= 0 )
        {
            auto it = w.sectionWorld.find( f.sectionId );
            if ( it != w.sectionWorld.end()
                 && ( it->second.pieceW[0] != w.pieceW[0] || it->second.kind != w.kind ) )
                back = &it->second;
        }
        const ChainWorld world = back ? *back : ChainWorld();
        const float      dur = drop ? 1.8f : 6.f + 4.f * uni( w.rng ) - 1.5f * E;
        // Not always from one world straight into the next: at times the photo finds together, stands whole for a few
        // seconds, and breaks up anew.  A tunnel is left through its mouth instead.
        const bool through = m_chainBake <= 0 && !drop && !back && !empty && !w.restLast && w.kind != TunnelKind
                             && actSweep() < 0 && uni( w.rng ) < 0.5f;
        w.restLast = through;
        if ( through )
        {
            w.restPhase = 1;
            w.restU = 0.f;
            w.restDur = std::max( 5.5f + 1.5f * uni( w.rng ) - 1.5f * E, calm ? 0.8f * M_CalmFadeMin : 0.f );
            w.restHold = ( calm ? 4.5f : 2.5f ) + 2.5f * uni( w.rng );
            fprintf( stderr, "ACT %s rest: whole in %.1f s, for %.1f s\n", fragmentName(), w.restDur, w.restHold );
        }
        else
        {
            beginAct( back ? world : takeWorld( Eb, now ), back != nullptr, dur,
                      !drop && !empty && uni( w.rng ) < 0.45f, now );
            turned = true;
            w.hurry = false;
        }
    }
    if ( section && f.sectionId >= 0 && ( turned || !w.sectionWorld.count( f.sectionId ) ) )
        w.sectionWorld[f.sectionId] = shownWorld();
}

void EffectShader::stepChainWalk( const AudioFeatures &audio )
{
    // With score cues the generator says where the sections and drops are (as it
    // does for the scheduler): the walk counts those.  A cue section has no id.
    AudioFeatures cued;
    if ( M_CueLive )
    {
        cued = audio;
        cued.sectionCount = M_CueSections;
        cued.dropCount = M_CueDrops;
        cued.sectionId = -1;
        cued.sectionKnown = false;
    }
    const AudioFeatures &f = M_CueLive ? cued : audio;
    if ( m_walkProg != m_shProgId )
    {
        m_walkProg = m_shProgId;
        for ( int s = 0; s < WalkN; ++s )
            m_walkLoc[s] = glGetUniformLocation( m_shProgId, kWalkUni[s] );
        m_walkHostLoc = glGetUniformLocation( m_shProgId, "walkHost" );
        m_tiltALoc = glGetUniformLocation( m_shProgId, "tiltA" );
        m_pieceWLoc = glGetUniformLocation( m_shProgId, "pieceW" );
        if ( !m_walkProgSwap ) // a variant switch is not a new activation
            m_walk.pending = true;
        m_walkProgSwap = false;
    }
    if ( m_walkHostLoc < 0 )
        return; // not a chain lab
    if ( m_walk.pending )
    {
        m_walk.pending = false;
        resetChainWalk();
        if ( m_walk.acts ) // the first world; its values become the entry's rolled knobs (a like records them)
        {
            setWorld( takeWorld( 0.5f, EngineClock::epochSeconds() ) );
            announceWorld( EngineClock::epochSeconds() );
            // Every other visit begins with the whole photo, which then breaks up.
            if ( m_chainBake <= 0 && m_walk.kind != TunnelKind && actSweep() < 0 && m_walk.rng() % 2u == 0u )
            {
                m_walk.restPhase = 3;
                m_walk.restU = -0.5f;
                m_walk.restDur = 5.f;
                m_walk.whole = 1.f;
                m_walk.restLast = true;
            }
            for ( Uniform *u : m_uniforms )
                for ( int s : { 0, 1, 2, 3, OrderStage, PieceStage } )
                    if ( u->getName() == kWalkKnob[s] )
                        u->restoreValue( m_walk.x0[s] );
        }
    }
    glUniform1f( m_walkHostLoc, m_walk.active ? 1.f : 0.f );
    if ( m_pieceWLoc >= 0 )
        glUniform4f( m_pieceWLoc, m_walk.pieceW[0], m_walk.pieceW[1], m_walk.pieceW[2], m_walk.pieceW[3] );
    // what is on screen now, for a lab coming in after this one (carryChainOver)
    s_lastChain.who = this;
    s_lastChain.frag = fragmentName();
    s_lastChain.when = EngineClock::now();
    s_lastChain.cls.clear();
    // The viewer's memory of the classes (M_ClassSeen, read by classNoveltyAt()):
    // every class on screen is stamped with the wall clock, one that has just
    // come at once and the others every 30 s while they stay.  Only where the
    // host knows what is shown: a walking lab or a fixed chain (the shader's
    // own one-stage walk, morphP 0.15 .. 0.5, shows a class the host does not know).
    const auto   steady_now = EngineClock::now();
    const double wall_now = EngineClock::epochSeconds();
    const bool   seen_known = m_walk.active || m_walkMorph < 0.15f;
    const bool   seen_all = !m_seenValid || steady_now - m_seenAt > std::chrono::seconds( 30 );
    for ( int s = 0; s < WalkN; ++s )
    {
        auto n = m_chainClasses.find( kWalkKnob[s] );
        if ( n == m_chainClasses.end() || n->second.empty() || ( m_walk.active && m_walkLoc[s] < 0 ) )
            continue;
        auto c = m_chainConsts.find( kWalkKnob[s] );
        bool rolled = false; // the lab has this knob at all (the class lists are shared)
        for ( const Uniform *u : m_uniforms )
            if ( u->getName() == kWalkKnob[s] )
                rolled = true;
        if ( !rolled && c == m_chainConsts.end() )
            continue;
        const float x = c != m_chainConsts.end()                     ? c->second
                        : ( m_walk.fading[s] && m_walk.f[s] > 0.5f ) ? m_walk.x1[s]
                                                                     : m_walk.x0[s];
        const int   cnt = static_cast<int>( n->second.size() ), k = classPos( x, cnt );
        const float sub = x * cnt - static_cast<float>( k );
        if ( m_walk.acts && k == 0 && s != OrderStage && n->second[0] == "none" )
            continue; // an empty stage of an act's world is no class on screen
        s_lastChain.cls[kWalkKnob[s]] = { n->second[k], sub < 0.f ? 0.f : ( sub > 0.99f ? 0.99f : sub ) };
        if ( seen_known && ( seen_all || k != m_seenPos[s] ) )
        {
            const std::string key = classTasteKey( kWalkKnob[s], n->second[k] );
            M_ClassSeen[key] = wall_now;
            M_ClassSeenDirty.insert( key );
            m_seenPos[s] = k;
        }
    }
    if ( seen_known && seen_all )
    {
        m_seenAt = steady_now;
        m_seenValid = true;
    }
    if ( !m_walk.active )
        return;

    const auto now = EngineClock::now();
    float      dt = m_walk.hasLast ? std::chrono::duration<float>( now - m_walk.last ).count() : 0.f;
    if ( M_Frozen )
        dt = 0.f; // VJ freeze / comparison run: no walk either
    m_walk.last = now;
    m_walk.hasLast = true;
    if ( dt > 0.25f )
        dt = 0.016f; // back from a pause: no catch-up leap

    // Energy: arousal smoothed over ~8 s -- it picks the region of each class.
    m_walk.energy += ( f.arousal - m_walk.energy ) * ( dt / 8.f < 1.f ? dt / 8.f : 1.f );
    const float E = m_walk.energy;
    // Music time: the short-term energy and the flux set how fast fades and
    // holds run (a quiet passage lets a fade crawl, a burst rushes it).
    m_walk.energyFast += ( f.arousal - m_walk.energyFast ) * ( dt < 1.f ? dt : 1.f );
    m_walk.fluxS += ( f.spectralFlux - m_walk.fluxS ) * ( dt * 2.f < 1.f ? dt * 2.f : 1.f );
    {
        // a build-up hurries the walk toward the drop
        float       r = 0.35f + 0.9f * m_walk.energyFast + 1.2f * m_walk.fluxS + 0.8f * f.buildUp;
        const float top = M_CalmFadeMin > 0.f ? 1.f : 2.5f; // a calm preset: a burst never hurries a fade
        m_walk.rate = r < 0.25f ? 0.25f : ( r > top ? top : r );
    }
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    // A build-up pulls the targets toward the energetic end.
    const float Eb = E + 0.3f * f.buildUp < 1.f ? E + 0.3f * f.buildUp : 1.f;
    // (A structure target picked ahead, below, is the one to take: its geometry is forged.)
    auto pick_for = [&]( int s )
    { return m_walk.hasNext[s] ? m_walk.next[s] : takeWalk( s, Eb, wall_now ); };
    // In an act only the stages its world is made of walk.
    auto may_walk = [&]( int s )
    {
        if ( m_walk.skins )
            return s != PieceStage && ( s >= 4 || ( stageOn( s ) && m_walk.todo.empty() ) );
        return !m_walk.acts || ( s < 4 && stageOn( s ) && actSweep() < 0 );
    };
    auto lerp = []( float a, float b, float t )
    { return a + ( b - a ) * t; };
    auto any_fading = [&]()
    { for( bool b : m_walk.fading ) if( b ) return true; return false; };

    // adopt the counters at the start, and silently whenever the score cues come
    // or go: the two count apart, and the switch itself is no section
    if ( m_walk.lastSection < 0 || M_CueLive != m_walk.cueLive )
    {
        m_walk.lastSection = f.sectionCount;
        m_walk.lastDrop = f.dropCount;
        m_walk.cueLive = M_CueLive;
    }

    // 1. A new section: a new global map (often a new look too); a RETURNING
    //    section walks every stage back to the look it had the first time.
    //    In a lab that plays in acts the section turns the act instead (stepActs()).
    const bool section_turn = f.sectionCount != m_walk.lastSection;
    const bool drop_turn = f.dropCount != m_walk.lastDrop && M_CalmFadeMin <= 0.f;
    if ( f.sectionCount != m_walk.lastSection )
    {
        m_walk.lastSection = f.sectionCount;
        auto it = m_walk.sectionLook.find( f.sectionId );
        if ( m_walk.acts )
            ;
        else if ( m_walk.skins )
        {
            // A 3D lab: another surface, and the world turns with it -- its space, fold core or body, whichever has
            // stood longest.  A returning section brings both back.
            const bool back = f.sectionKnown && f.sectionId >= 0 && it != m_walk.sectionLook.end();
            nextSkin( back ? &it->second : nullptr, Eb, wall_now, false );
            int st = 5;
            for ( int s = 6; s <= 7; ++s )
                if ( m_walk.hold[s] > m_walk.hold[st] )
                    st = s;
            for ( int s = 5; s <= 7; ++s )
                if ( back ? fabsf( it->second[s] - m_walk.x0[s] ) > 1e-4f : s == st )
                {
                    m_walk.skin[s] = back ? it->second[s] : pick_for( s );
                    m_walk.todo.insert( m_walk.todo.begin(), { s, m_walk.skin[s] } );
                }
        }
        else if ( f.sectionKnown && f.sectionId >= 0 && it != m_walk.sectionLook.end() )
        {
            for ( int s = 0; s < WalkN; ++s )
                if ( fabsf( it->second[s] - m_walk.x0[s] ) > 1e-4f )
                    startWalk( s, it->second[s], 4.f );
        }
        else
        {
            startWalk( 0, pick_for( 0 ), 4.f );
            if ( uni( m_walk.rng ) < 0.5f )
                startWalk( 4, pick_for( 4 ), 6.f );
            // ... and in the 3D lab often a new space or fold core: the world itself turns.
            if ( uni( m_walk.rng ) < 0.6f )
            {
                const int s = 5 + static_cast<int>( m_walk.rng() % 2u );
                startWalk( s, pick_for( s ), lerp( 14.f, 8.f, E ) );
            }
        }
        if ( f.sectionId >= 0 )
        {
            std::array<float, WalkN> look;
            for ( int s = 0; s < WalkN; ++s )
                look[s] = m_walk.fading[s] ? m_walk.x1[s] : m_walk.x0[s];
            if ( m_walk.skins ) // where the walk is going
                for ( int s = 0; s < WalkN; ++s )
                    if ( s != 4 && s != OrderStage )
                        look[s] = m_walk.skin[s];
            m_walk.sectionLook[f.sectionId] = look;
            // the time tilt turns to the section's own direction (a new one: a clear turn)
            auto       tl = m_walk.sectionTilt.find( f.sectionId );
            const bool back = f.sectionKnown && tl != m_walk.sectionTilt.end();
            if ( back )
                m_walk.tiltTarget = tl->second;
            else
                m_walk.sectionTilt[f.sectionId] = m_walk.tiltTarget = m_walk.tiltA + 1.2f + 2.5f * uni( m_walk.rng );
            fprintf( stderr, "TILT %s section %d: %.2f rad (%s)\n", fragmentName(), f.sectionId,
                     fmodf( m_walk.tiltTarget, 6.2831853f ), back ? "its own again" : "new" );
        }
        else
        {
            // a section without an id (a score cue: CueReceiver rolls those fresh) turns the tilt too, without memory
            m_walk.tiltTarget = m_walk.tiltA + 1.2f + 2.5f * uni( m_walk.rng );
            fprintf( stderr, "TILT %s section (no id): %.2f rad (new)\n", fragmentName(),
                     fmodf( m_walk.tiltTarget, 6.2831853f ) );
        }
    }
    // The tilt's direction eases toward the section's (shortest way round, ~4 s).
    {
        float d = fmodf( m_walk.tiltTarget - m_walk.tiltA + 3.14159265f, 6.2831853f );
        if ( d < 0.f )
            d += 6.2831853f;
        m_walk.tiltA += ( d - 3.14159265f ) * ( dt / 4.f < 1.f ? dt / 4.f : 1.f );
        if ( m_tiltALoc >= 0 )
            glUniform1f( m_tiltALoc, m_walk.tiltA );
    }
    // 2. A drop: the frame, the warp and the look turn fast (about a bar).  Not in a calm preset, which never snaps on
    //    a drop (SceneScheduler: the same for the scene cut) -- ambient music fires the detector now and then.
    if ( f.dropCount != m_walk.lastDrop && ( M_CalmFadeMin > 0.f || m_walk.acts ) )
        m_walk.lastDrop = f.dropCount;
    if ( f.dropCount != m_walk.lastDrop )
    {
        m_walk.lastDrop = f.dropCount;
        if ( may_walk( 0 ) )
            startWalk( 0, pick_for( 0 ), 2.f );
        if ( may_walk( 3 ) )
            startWalk( 3, pick_for( 3 ), 1.5f );
        startWalk( 4, pick_for( 4 ), 1.5f );
    }
    // The rest after a walk (set where the last fade ends, below): in calm
    // music the chain stands for a while before the next change -- a drone
    // kept a fade running nearly all the time.  Sections and drops do not wait.
    m_walk.rest -= dt;
    bool resting = m_walk.rest > 0.f || m_walk.phase == 1 || m_walk.phase == 3; // (a mask is moving)
    // 3. A harmonic change: the symmetry or the second map.
    m_walk.harmCool -= dt;
    if ( !any_fading() && !resting && m_walk.harmCool <= 0.f && f.harmonicChange > 0.55f )
    {
        const int s = 1 + static_cast<int>( m_walk.rng() % 2u );
        if ( may_walk( s ) )
            startWalk( s, pick_for( s ), lerp( 8.f, 4.f, E ) );
        m_walk.harmCool = 12.f;
    }
    // 4. Phrases (with a steady beat): every 8-bar boundary moves the chain
    //    on -- alternately a new VARIANT of one transform (the same class with
    //    other mirrors, arms, lattice: the transform itself morphs) and a new
    //    transform for the stage held longest.  The fade spans two bars.
    const bool steady = f.estimatedBPM > 0.01f && f.rhythmStrength > 0.35f;
    const bool phrase_turn = steady && m_walk.lastPhrase >= 0.f && f.phrasePos + 0.5f < m_walk.lastPhrase;
    m_walk.lastPhrase = f.phrasePos;
    if ( phrase_turn && getenv( "KALEIDO_SPEC_LOG" ) )
        fprintf( stderr, "PHRASE turn (fading: %s)\n", any_fading() ? "yes" : "no" );
    if ( m_walk.acts )
    {
        stepActs( f, dt, Eb, section_turn, drop_turn, phrase_turn, wall_now );
        resting = resting || m_walk.phase == 1 || m_walk.phase == 3;
    }
    if ( m_walk.skins )
        stepSkin( f, dt, Eb, phrase_turn, wall_now );
    // When a stage is due: its hold against its share of the music's pace (the
    // look holds longer than the chain, the 3D structure longer still).
    auto due_ratio = [&]( int s )
    {
        return m_walk.hold[s] / ( lerp( 70.f, 30.f, E ) * ( s == 4 ? 1.6f : ( isStructure( s ) ? 1.4f : 1.f ) ) );
    };
    // 3D lab, steady beat: a structure stage that is due waits for the next
    // phrase boundary.  Its target is picked now and its geometry forged
    // meanwhile, so the new program's first draw (25-35 ms when it is new to
    // this session) falls on the boundary, not into a running phrase.
    // While the trial still looks for a world that shows something (formPending()), the change waits for it -- until
    // it is twice due.
    int struct_due = -1;
    if ( m_chain3D && steady && !any_fading() )
    {
        float best = 1.f;
        for ( int s = 5; s <= 7; ++s )
            if ( m_walkLoc[s] >= 0 && due_ratio( s ) >= best )
            {
                best = due_ratio( s );
                struct_due = s;
            }
        if ( struct_due >= 0 && !m_walk.hasNext[struct_due] && best < 2.f && formPending( struct_due ) )
            struct_due = -1;
    }
    if ( struct_due >= 0 )
    {
        if ( !m_walk.hasNext[struct_due] )
        {
            m_walk.next[struct_due] = pick_for( struct_due );
            m_walk.hasNext[struct_due] = true;
        }
        float x1[WalkN];
        bool  fd[WalkN];
        for ( int o = 0; o < WalkN; ++o )
        {
            x1[o] = m_walk.fading[o] ? m_walk.x1[o] : m_walk.x0[o];
            fd[o] = m_walk.fading[o];
        }
        x1[struct_due] = m_walk.next[struct_due];
        fd[struct_due] = true;
        geomProgram( m_walk.x0, x1, fd ); // queued on the helper; loaded, not yet drawn
    }
    if ( phrase_turn && !any_fading() && !resting && struct_due >= 0 )
    {
        startWalk( struct_due, m_walk.next[struct_due], lerp( 14.f, 8.f, E ) );
    }
    else if ( phrase_turn && !any_fading() && !resting )
    {
        ++m_walk.phraseN;
        if ( m_walk.phraseN % 2 == 1 )
        {
            int cand[4], nc = 0; // stages A..D that show a transform (not 'none')
            for ( int s = 0; s < 4; ++s )
            {
                auto it = m_chainClasses.find( kWalkKnob[s] );
                if ( m_walkLoc[s] < 0 || it == m_chainClasses.end() || it->second.empty() )
                    continue;
                if ( it->second[classPos( m_walk.x0[s], static_cast<int>( it->second.size() ) )] != "none" )
                    cand[nc++] = s;
            }
            if ( nc > 0 )
            {
                const int s = cand[m_walk.rng() % static_cast<unsigned>( nc )];
                const int n = static_cast<int>( m_chainClasses[kWalkKnob[s]].size() );
                const int k = classPos( m_walk.x0[s], n );
                startWalk( s, ( static_cast<float>( k ) + 0.05f + 0.9f * uni( m_walk.rng ) ) / static_cast<float>( n ),
                           4.f );
            }
        }
        else
        {
            int   best = -1;
            float bh = -1.f;
            for ( int s = 0; s <= 4; ++s ) // A..D and the look
                if ( m_walkLoc[s] >= 0 && may_walk( s ) && m_walk.hold[s] > bh )
                {
                    bh = m_walk.hold[s];
                    best = s;
                }
            if ( best >= 0 )
                startWalk( best, pick_for( best ), 4.f );
        }
    }
    // 5. Otherwise the stage held longest walks when its time is up (sooner
    //    the more energy; the look holds longer than the chain).
    for ( int s = 0; s < WalkN; ++s )
        if ( !m_walk.fading[s] )
            m_walk.hold[s] += dt * m_walk.rate;
    if ( !any_fading() && !resting )
    {
        int   best = -1;
        float best_r = 1.f;
        for ( int s = 0; s < WalkN; ++s )
        {
            if ( m_walkLoc[s] < 0 || s == PieceStage || !may_walk( s ) )
                continue; // stage absent in this shader, or no part of this act's world
            const float r = due_ratio( s );
            if ( m_chain3D && isStructure( s ) && steady && r < 1.5f )
                continue; // waits for a phrase boundary (above)
            if ( m_chain3D && isStructure( s ) && r < 2.f && !m_walk.hasNext[s] && formPending( s ) )
                continue; // waits for the trial
            if ( r >= best_r )
            {
                best_r = r;
                best = s;
            }
        }
        if ( best >= 0 )
            startWalk( best, pick_for( best ), isStructure( best ) ? lerp( 14.f, 8.f, E ) : lerp( 10.f, 5.f, E ) );
    }

    // Specialised variant (specDefines): while one is bound, a fade waits at
    // 0 % until the variant with its target is bound, and at 100 % until the
    // one after it is.  The wanted variant is requested after the fades moved
    // on (below the loop) and bound at the start of the next frame.
    // EXPERIMENTAL, off by default (KALEIDO_SPEC=1): a new variant costs a
    // 0.8-1.8 s stall on the NVIDIA driver (its compile blocks the render
    // thread even from a worker context) -- see docs/leistung-2026-10-01.md.
    static const bool SpecEnabled = getenv( "KALEIDO_SPEC" ) != 0;
    const bool spec_on = SpecEnabled && !m_specOff && !m_chainOrd.empty() && typeid( *this ) == typeid( EffectShader )
                         && ( m_walk.active || m_walkMorph < 0.15f );
    const bool        variant_bound = spec_on && !m_specBound.empty() && m_genericProg;
    const std::string want = variant_bound ? specDefines( m_walk.x0, m_walk.x1, m_walk.fading ) : std::string();
    bool              held = false;

    // Advance the fades and upload: (shown, target, progress) per stage.
    for ( int s = 0; s < WalkN; ++s )
    {
        if ( m_walk.fading[s] )
        {
            // 3D lab: a structure fade waits at 0 % for the geometry variant with both worlds
            if ( m_chain3D && isStructure( s ) && m_walk.f[s] <= 0.f && m_geomWait < 8.f
                 && !geomProgram( m_walk.x0, m_walk.x1, m_walk.fading ) )
            {
                m_geomWait += dt;
                goto upload;
            }
            // a bound variant without this fade's target: wait at 0 %
            if ( variant_bound && m_walk.f[s] <= 0.f && want != m_specBound )
            {
                held = true;
                goto upload;
            }
            m_walk.f[s] += dt * m_walk.rate / m_walk.fadeDur[s]; // music time: never backwards, never a jump
            if ( m_chain3D && isStructure( s ) && m_walk.f[s] >= 1.f && steady && !phrase_turn
                 && m_walk.endHold < 24.f )
            {
                // The fade's own geometry already shows the new world (f = 1): it
                // stays until the next phrase boundary, where the world's own
                // program (forged meanwhile) takes over -- its first draw on the beat.
                m_walk.f[s] = 1.f;
                m_walk.endHold += dt;
                float x0[WalkN];
                bool  fd[WalkN];
                for ( int o = 0; o < WalkN; ++o )
                {
                    x0[o] = m_walk.x0[o];
                    fd[o] = m_walk.fading[o];
                }
                x0[s] = m_walk.x1[s];
                fd[s] = false;
                geomProgram( x0, m_walk.x1, fd );
                goto upload;
            }
            if ( m_chain3D && isStructure( s ) && m_walk.f[s] >= 1.f && m_geomWait < 8.f )
            {
                // ... and at 100 % for the variant of the world after it
                float x0[WalkN];
                bool  fd[WalkN];
                for ( int o = 0; o < WalkN; ++o )
                {
                    x0[o] = m_walk.x0[o];
                    fd[o] = m_walk.fading[o];
                }
                x0[s] = m_walk.x1[s];
                fd[s] = false;
                if ( !geomProgram( x0, m_walk.x1, fd ) )
                {
                    m_walk.f[s] = 1.f;
                    m_geomWait += dt;
                    goto upload;
                }
            }
            if ( m_chain3D && isStructure( s ) )
                m_geomWait = 0.f;
            if ( m_walk.f[s] >= 1.f && variant_bound )
            {
                // the state after this fade needs its own variant: wait at 100 %
                float x0[WalkN];
                bool  fd[WalkN];
                for ( int o = 0; o < WalkN; ++o )
                {
                    x0[o] = m_walk.x0[o];
                    fd[o] = m_walk.fading[o];
                }
                x0[s] = m_walk.x1[s];
                fd[s] = false;
                const std::string after = specDefines( x0, m_walk.x1, fd );
                if ( !after.empty() && after != m_specBound )
                {
                    m_walk.f[s] = 1.f;
                    held = true;
                    auto   it = m_specProgs.find( after );
                    GLuint prog = it != m_specProgs.end() ? it->second : 0;
                    if ( !prog && shaderVariantStart( m_fragmentShaderFilename.c_str(), after ) )
                    {
                        prog = shaderVariantTake( m_fragmentShaderFilename.c_str(), after );
                        if ( prog )
                            m_specProgs[after] = prog;
                    }
                    if ( prog && m_specNextKey != after )
                    {
                        m_specNext = prog;
                        m_specNextKey = after;
                    }
                    goto upload;
                }
            }
            if ( m_walk.f[s] >= 1.f )
            {
                m_walk.x0[s] = m_walk.x1[s];
                m_walk.f[s] = 0.f;
                m_walk.fading[s] = false;
                m_walk.hold[s] = 0.f;
                m_walk.endHold = 0.f;
                // the rest before the next walk: ~22 s in a drone, a second at full energy
                m_walk.rest = 24.f * ( 1.f - E ) * ( 1.f - E );
            }
        }
    upload:
        if ( m_walkLoc[s] >= 0 )
            glUniform3f( m_walkLoc[s], m_walk.x0[s], m_walk.fading[s] ? m_walk.x1[s] : m_walk.x0[s],
                         m_walk.fading[s] ? m_walk.f[s] : 0.f );
    }
    // The variant for the state the fades left: start its build, bind it at
    // the start of the next frame (unless a 100 % hold already asked for one).
    if ( spec_on )
    {
        const std::string cur = specDefines( m_walk.x0, m_walk.x1, m_walk.fading );
        if ( !cur.empty() && cur != m_specBound && m_specNextKey.empty() )
        {
            auto              it = m_specProgs.find( cur );
            GLuint            prog = it != m_specProgs.end() ? it->second : 0;
            static const bool SpecLog = getenv( "KALEIDO_SPEC_LOG" ) != 0;
            if ( !prog && SpecLog && m_specProgs.find( cur ) == m_specProgs.end() )
                fprintf( stderr, "SPEC want %zu bytes\n", cur.size() );
            const auto t_s0 = std::chrono::steady_clock::now();
            const bool started = !prog && shaderVariantStart( m_fragmentShaderFilename.c_str(), cur );
            const auto t_s1 = std::chrono::steady_clock::now();
            if ( started )
            {
                prog = shaderVariantTake( m_fragmentShaderFilename.c_str(), cur );
                if ( SpecLog )
                {
                    const auto   t_s2 = std::chrono::steady_clock::now();
                    const double a = std::chrono::duration<double, std::milli>( t_s1 - t_s0 ).count();
                    const double b = std::chrono::duration<double, std::milli>( t_s2 - t_s1 ).count();
                    if ( a > 5.0 || b > 5.0 )
                        fprintf( stderr, "SPEC start %.1f ms  take %.1f ms\n", a, b );
                }
                if ( prog )
                    m_specProgs[cur] = prog;
                else if ( shaderVariantFailed( m_fragmentShaderFilename.c_str(), cur ) )
                {
                    m_specOff = true;
                    m_specRevert = true;
                }
            }
            if ( prog )
            {
                m_specNext = prog;
                m_specNextKey = cur;
            }
        }
        if ( !cur.empty() )
        {
            m_specLru.erase( std::remove( m_specLru.begin(), m_specLru.end(), cur ), m_specLru.end() );
            m_specLru.push_back( cur );
            while ( m_specLru.size() > 12 ) // keep a dozen variants per lab
            {
                const std::string old = m_specLru.front();
                m_specLru.erase( m_specLru.begin() );
                auto it = m_specProgs.find( old );
                if ( it != m_specProgs.end() && old != m_specBound && old != m_specNextKey )
                {
                    shaderProgramRelease( it->second );
                    m_specProgs.erase( it );
                }
            }
        }
    }
    else if ( m_genericProg )
        m_specRevert = true;
    // A variant that keeps a fade waiting for more than 4 s (a slow driver):
    // back to the generic program for the rest of this activation.
    m_specWait = held ? m_specWait + dt : 0.f;
    if ( m_specWait > 4.f )
    {
        fprintf( stderr, "%s: specialised variant too slow, generic program\n", fragmentName() );
        m_specOff = true;
        m_specRevert = true;
        m_specWait = 0.f;
    }
}

void EffectShader::simulateWalk()
{
    if ( m_walk.pending )
    {
        m_walk.pending = false;
        resetChainWalk();
    }
}

bool EffectShader::isWalkingLab()
{
    if ( m_walkingLab < 0 )
    {
        m_walkingLab = 0;
        float lo = 0.f, hi = 0.f;
        bool  ranged = false;
        for ( const Uniform *u : m_uniforms )
            if ( u->getName() == "morphP" && u->floatRange( lo, hi ) )
                ranged = true;
        // the same thresholds as resetChainWalk(): every roll of morphP walks
        if ( ranged && lo >= ( m_compileFile.empty() ? 0.5f : 0.15f ) && sourceHasWalk( m_fragmentShaderFilename ) )
            m_walkingLab = 1;
    }
    return m_walkingLab == 1;
}

std::vector<std::pair<std::string, float>> EffectShader::bumpClassTaste( float mul )
{
    std::vector<std::pair<std::string, float>> out;
    // a walking lab or a fixed chain (morphP < 0.15): what is on screen is known; the
    // shader's own one-stage walk (0.15 .. 0.5) shows a class the host does not know
    if ( m_walkHostLoc < 0 || ( !m_walk.active && m_walkMorph >= 0.15f ) )
        return out;
    for ( int s = 0; s < WalkN; ++s )
    {
        auto n = m_chainClasses.find( kWalkKnob[s] );
        if ( m_walkLoc[s] < 0 || n == m_chainClasses.end() || n->second.empty() )
            continue; // stage absent in this lab
        // what is on screen: a fade past its middle shows its target
        const float        x = ( m_walk.fading[s] && m_walk.f[s] > 0.5f ) ? m_walk.x1[s] : m_walk.x0[s];
        const std::string &cls = n->second[classPos( x, static_cast<int>( n->second.size() ) )];
        if ( cls == "none" )
            continue;
        const std::string key = classTasteKey( kWalkKnob[s], cls );
        float             v = ( M_ClassTaste.count( key ) ? M_ClassTaste[key] : 1.f ) * mul;
        v = v < 0.6f ? 0.6f : ( v > 1.6f ? 1.6f : v );
        M_ClassTaste[key] = v;
        out.emplace_back( key, v );
        fprintf( stderr, "Class taste: %s -> %.2f\n", key.c_str(), v );
    }
    return out;
}

// ---- Camera host of the 3D chains --------------------------------------------
// Speed of the flight per gaze -- the order of gazeAngles() in the shader:
// ahead, ahead-right, slanted down, ahead-left, slanted up, floating, ahead-right and up.
static const int GazeN = 7; ///< Number of gazes (the shader's gazeAngles()).
/** Flight speed per gaze, in the order above. */
static const float GazeSpeed[GazeN] = { 1.f, 0.7f, 0.85f, 0.7f, 0.85f, 0.08f, 0.5f };

void EffectShader::stepChainCam( const AudioFeatures &f )
{
    if ( m_camProg != m_shProgId )
    {
        m_camProg = m_shProgId;
        m_camHostLoc = glGetUniformLocation( m_shProgId, "camHost" );
        m_camZLoc = glGetUniformLocation( m_shProgId, "camZ" );
        m_camGazeLoc = glGetUniformLocation( m_shProgId, "camGaze" );
    }
    if ( m_camHostLoc < 0 || m_camZLoc < 0 || m_camGazeLoc < 0 )
        return; // not a 3D chain
    float cam_p = 0.f;
    for ( const Uniform *u : m_uniforms )
        if ( u->getName() == "camP" )
            cam_p = u->snapshotValue();
    const auto now = EngineClock::now();
    if ( m_cam.pending )
    {
        m_cam.pending = false;
        // A comparison run flies the same flight every time; otherwise the activation's own seed (resetParameters(),
        // not from the scene's rand() stream: pinned under KALEIDO_SEED, from the clock in the show).
        m_cam.rng.seed( M_FreezeTime >= 0.f ? 12345u : m_cam.seed );
        m_cam.z = std::uniform_real_distribution<float>( 0.f, 500.f )( m_cam.rng ); // a fresh stretch of the world
        m_cam.g0 = m_cam.g1 = static_cast<int>( ( cam_p < 0.f ? 0.f : ( cam_p > 0.999f ? 0.999f : cam_p ) ) * GazeN );
        m_cam.f = 0.f;
        m_cam.hold = 0.f;
        m_cam.holdDur = std::uniform_real_distribution<float>( 120.f, 300.f )( m_cam.rng );
        m_cam.hasLast = false;
    }
    float dt = m_cam.hasLast ? std::chrono::duration<float>( now - m_cam.last ).count() : 0.f;
    if ( M_Frozen )
        dt = 0.f; // VJ freeze / comparison run: the flight stands too
    float d_adv = m_cam.hasLast ? f.audioAdvance - m_cam.lastAdv : 0.f;
    m_cam.last = now;
    m_cam.lastAdv = f.audioAdvance;
    m_cam.hasLast = true;
    if ( dt > 0.25f )
        dt = 0.016f; // back from a pause: no catch-up leap
    if ( d_adv < 0.f || d_adv > 1.f )
        d_adv = 0.f;

    // The gaze: hold, then pan to another one (never the same).
    if ( m_cam.g1 == m_cam.g0 )
    {
        m_cam.hold += dt;
        if ( m_cam.hold >= m_cam.holdDur )
        {
            m_cam.g1 = ( m_cam.g0 + 1 + static_cast<int>( m_cam.rng() % static_cast<unsigned>( GazeN - 1 ) ) ) % GazeN;
            m_cam.f = 0.f;
            m_cam.panDur = std::uniform_real_distribution<float>( 40.f, 60.f )( m_cam.rng );
            fprintf( stderr, "CAM %s gaze %d -> %d, %.0f s pan\n", fragmentName(), m_cam.g0, m_cam.g1, m_cam.panDur );
        }
    }
    else
    {
        m_cam.f += dt / m_cam.panDur;
        if ( m_cam.f >= 1.f )
        {
            m_cam.g0 = m_cam.g1;
            m_cam.f = 0.f;
            m_cam.hold = 0.f;
            m_cam.holdDur = std::uniform_real_distribution<float>( 120.f, 300.f )( m_cam.rng );
        }
    }
    flyChainCam( dt, d_adv );
    uploadChainCam();
}

void EffectShader::flyChainCam( float dt, float d_adv )
{
    // The flight: the shader's old closed form (0.15 + 0.25 speed_p) * time +
    // 1.5 * audioAdvance, differentiated, times the speed of the gaze.
    float speed_p = 0.5f;
    for ( const Uniform *u : m_uniforms )
        if ( u->getName() == "speedP" )
            speed_p = u->snapshotValue();
    const float s = m_cam.f * m_cam.f * ( 3.f - 2.f * m_cam.f ); // smoothstep, as the shader pans
    const float sp = GazeSpeed[m_cam.g0] + ( GazeSpeed[m_cam.g1] - GazeSpeed[m_cam.g0] ) * s;
    const float speed_k = 0.15f + 0.25f * ( speed_p < 0.f ? 0.f : ( speed_p > 1.f ? 1.f : speed_p ) );
    m_cam.z += sp * ( speed_k * dt + 1.5f * d_adv );
}

void EffectShader::uploadChainCam() const
{
    if ( m_camHostLoc < 0 || m_camZLoc < 0 || m_camGazeLoc < 0 )
        return;
    glUniform1f( m_camHostLoc, 1.f );
    glUniform1f( m_camZLoc, m_cam.z );
    glUniform3f( m_camGazeLoc, static_cast<float>( m_cam.g0 ), static_cast<float>( m_cam.g1 ), m_cam.f );
}

std::string EffectShader::chainInfo()
{
    parseChainSource();
    if ( m_chainParsed != 1 )
        return std::string();

    // The rolled value of a knob (or its frozen constant); -1 if the shader has neither.
    auto knob_value = [this]( const char *knob ) -> float
    {
        for ( const Uniform *u : m_uniforms )
            if ( u->getName() == knob )
                return u->snapshotValue();
        auto it = m_chainConsts.find( knob );
        return it != m_chainConsts.end() ? it->second : -1.f;
    };
    auto class_name = [this]( const std::string &knob, float x ) -> std::string
    {
        auto it = m_chainClasses.find( knob );
        if ( it == m_chainClasses.end() || it->second.empty() )
            return "?";
        const int n = static_cast<int>( it->second.size() );
        int       k = static_cast<int>( ( x < 0.f ? 0.f : ( x > 1.f ? 1.f : x ) ) * n );
        if ( k > n - 1 )
            k = n - 1;
        return it->second[k];
    };
    // Display order: the order first, then the stages, the look, the 3D structure.
    static const int   Show[WalkN] = { 9, 8, 0, 1, 2, 3, 4, 5, 6, 7 };
    static const char *Label[WalkN] = { "A", "B", "C", "D", "Look",
                                        "Raum", "Kern", "Koerper", "Reihenfolge", "Teile" };
    std::string        out;
    char               buf[64];
    for ( int i = 0; i < WalkN; ++i )
    {
        const int   s = Show[i];
        const float rolled = knob_value( kWalkKnob[s] );
        if ( rolled < 0.f || m_chainClasses.find( kWalkKnob[s] ) == m_chainClasses.end() )
            continue;
        const bool  walking = m_walk.active && ( m_walkLoc[s] >= 0 );
        const float x0 = walking ? m_walk.x0[s] : rolled;
        std::string line = std::string( "  " ) + Label[s];
        line.resize( 14, ' ' );
        line += class_name( kWalkKnob[s], x0 );
        if ( walking && m_walk.fading[s] )
        {
            snprintf( buf, sizeof buf, "  (%d%%)", static_cast<int>( m_walk.f[s] * 100.f + 0.5f ) );
            const std::string to = class_name( kWalkKnob[s], m_walk.x1[s] );
            line += " -> " + ( to == class_name( kWalkKnob[s], x0 ) ? std::string( "neue Variante" ) : to ) + buf;
        }
        if ( !out.empty() )
            out += "\n";
        out += line;
    }
    if ( !out.empty() )
    {
        snprintf( buf, sizeof buf, "%.2f", m_walk.rate );
        out = ( m_walk.active ? std::string( "  KETTE (wandert, Musiktempo " ) + buf + ")\n"
                              : std::string( "  KETTE (fest)\n" ) )
              + out;
        if ( m_walk.acts )
        {
            std::string act = std::string( "  AKT           " ) + kWorldName[m_walk.kind];
            if ( m_walk.phase != 0 )
            {
                snprintf( buf, sizeof buf, "  (%d%%, vorher ", static_cast<int>( m_walk.mask * 100.f + 0.5f ) );
                act += buf + std::string( kWorldName[m_walk.old.kind] ) + ")";
            }
            out = act + "\n" + out;
        }
    }
    return out;
}
