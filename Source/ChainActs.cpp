//---------------------------------------------------------------------------
//                              ChainActs
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  A chain laboratory: the worlds it rolls, and how one follows the other -- the acts of the flat labs, the surfaces of
 *  the 3D labs; see ChainLab.h.
 *
 *  @author René Weller
 */

#include "glcore.h"

#include "ChainLab.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>

#include "ChainMemory.h"
#include "coreclock.h"

static const float TubeAhead = 28.f;   ///< The tunnel lab's next section begins this far ahead, in the haze.
static const float TubePassed = -1.4f; ///< Here it is behind the camera with all of its edge.

static std::vector<int> s_worldBag;       ///< Kinds of world still to come before one returns (nextWorldKind()).
static int              s_worldLast = -1; ///< The kind drawn last, so a new bag never starts with it.
static std::vector<int> s_mirrorBag;      ///< Sets of mirrors still to come before one returns (rollGlass()).

int ChainLab::actSweep( float *secs )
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

int ChainLab::nextWorldKind()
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
    // Neither a tunnel nor a kaleidoscope has a whole photo to go back to: none on a journey through several labs
    // (LabStand).
    const bool  flat = m_source.isFlat() && !m_scene.stand.together;
    const float mirrors = flat ? m_scene.knobs.value( "mirrorP", 0.f ) : 0.f;
    if ( mirrors > 0.f && std::uniform_real_distribution<float>( 0.f, 1.f )( m_walk.rng ) < mirrors )
        return KaleidoKind;
    // The bag is shared by all labs: one that is a space of its own leaves the flat lab's kinds in it.
    const auto fits = [flat]( int kind )
    { return flat || !isFlatOnly( kind ); };
    if ( std::none_of( s_worldBag.begin(), s_worldBag.end(), fits ) )
    {
        s_worldBag.clear();
        for ( int k = 0; k < WorldKinds; ++k )
            s_worldBag.push_back( k );
        std::shuffle( s_worldBag.begin(), s_worldBag.end(), m_walk.rng );
        if ( s_worldBag.back() == s_worldLast )
            std::swap( s_worldBag.back(), s_worldBag.front() );
    }
    if ( !fits( s_worldBag.back() ) )
        std::swap( s_worldBag.back(), *std::find_if( s_worldBag.begin(), s_worldBag.end(), fits ) );
    s_worldLast = s_worldBag.back();
    s_worldBag.pop_back();
    return s_worldLast;
}

void ChainLab::returnWorldKind( int kind )
{
    if ( std::find( s_worldBag.begin(), s_worldBag.end(), kind ) == s_worldBag.end() )
        s_worldBag.insert( s_worldBag.begin(), kind );
}

ChainWorld ChainLab::rollWorld( int kind, float Eb, double now )
{
    std::minstd_rand                     &rng = m_walk.rng;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    ChainWorld                            w = m_walk.shown();
    w.kind = kind;
    for ( int s = 0; s < WalkN; ++s )
    {
        w.f[s] = 0.f;
        w.fading[s] = false;
        static_cast<void>( uni( rng ) ); // (a hold time once: the draw stays, so a seed rolls the worlds it always has)
    }
    // A knob value for the first class of a stage, which is 'none'.
    const auto none = [&]( int s )
    { return 0.5f / static_cast<float>( m_source.count( s ) ); };
    for ( int s : { 0, 1, 2, 3, PieceStage } ) // every stage 'none'; the kind sets its own below
        w.x0[s] = none( s );
    w.x0[OrderStage] = m_lo[OrderStage] + ( m_hi[OrderStage] - m_lo[OrderStage] ) * uni( rng );
    // A stage of the chain; at most one with an opening, and that only every other time (startWalk()).
    auto chain = [&]( int s )
    {
        float v = pickWalk( w, s, Eb, now );
        if ( m_source.opensAt( s, v ) )
        {
            bool other = uni( rng ) < 0.5f;
            for ( int o = 0; o < 4; ++o )
                other = other || ( o != s && m_source.opensAt( o, w.x0[o] ) );
            if ( other )
                v = m_source.closedClass( s, v );
        }
        w.x0[s] = v;
    };
    // The pieces: one of five classes of a group (cut, space, nested, whole), with odds after taste and novelty; big
    // keeps the sub-variant low, where the pieces are large.  In the flight through a 3D world they always are: small
    // ones on bodies that are cut up already were crumbs (26.12.2026).
    const bool flight = m_source.is3D() && !m_source.isSlice();
    auto       piece = [&]( int group, bool big )
    {
        const std::vector<int> &size = m_source.pieceGroups();
        const int               all = m_source.count( PieceStage );
        int                     first = 1;
        for ( int g = 0; g < group; ++g )
            first += size[static_cast<size_t>( g )];
        float c[5], odds[5], sum = 0.f;
        for ( int i = 0; i < 5; ++i )
        {
            const int k = first
                          + static_cast<int>( rng() % static_cast<unsigned>( size[static_cast<size_t>( group )] ) );
            c[i] = ( static_cast<float>( k ) + 0.03f + ( big || flight ? 0.42f : 0.94f ) * uni( rng ) )
                   / static_cast<float>( all );
            odds[i] = ChainMemory::odds( PieceStage, m_source.classes( PieceStage ), k, now );
            sum += odds[i];
        }
        float r = uni( rng ) * sum;
        int   i = 0;
        while ( i < 4 && r >= odds[i] )
            r -= odds[i++];
        w.x0[PieceStage] = c[i];
    };
    switch ( kind )
    {
        case 0: // a mirror chain: the kaleidoscopes and lattices, two or three maps long
            for ( int i = 0; i < 10; ++i )
            {
                chain( 1 );
                if ( !m_source.isPlain( 1, w.x0[1] ) )
                    break;
            }
            if ( uni( rng ) < 0.8f )
                chain( 0 );
            if ( uni( rng ) < 0.45f )
                chain( uni( rng ) < 0.5f ? 2 : 3 );
            // The mirrors stand nearest to the eye: only the orders whose first pass on the screen is stage B.
            if ( const std::vector<int> &codes = m_source.orders(); codes.size() == 24 )
                for ( int i = 0; i < 40 && ( codes[static_cast<size_t>( classPos( w.x0[OrderStage], 24 ) )] & 3 ) != 1;
                      ++i )
                    w.x0[OrderStage] = m_lo[OrderStage] + ( m_hi[OrderStage] - m_lo[OrderStage] ) * uni( rng );
            break;
        case 1: // a map: the photo bent by one great map, no mirror over it
            for ( int i = 0; i < 10; ++i )
            {
                chain( 0 );
                if ( !m_source.isPlain( 0, w.x0[0] ) )
                    break;
            }
            if ( uni( rng ) < 0.35f )
                chain( 2 );
            if ( uni( rng ) < 0.35f )
                chain( 3 );
            break;
        case 2: // the photo left whole and flowing
            piece( 3, false );
            if ( uni( rng ) < 0.3f )
                chain( 3 );
            break;
        case 3: // cut into pieces
            piece( 0, false );
            break;
        case 4: // laid out in space (the tunnel and the 3D labs are spaces already: there cut up, or whole and moving)
            piece( m_source.isFlat() ? 1 : ( uni( rng ) < 0.5f ? 0 : 3 ), false );
            break;
        case 5: // nested in itself
            piece( 2, false );
            if ( uni( rng ) < 0.2f )
                chain( 3 );
            break;
        case TunnelKind: // a tunnel: pieces on its wall, or a chain
            if ( uni( rng ) < 0.6f )
            {
                const float r = uni( rng );
                piece( r < 0.5f ? 0 : ( r < 0.75f ? 3 : 4 ), false );
            }
            else
                chain( uni( rng ) < 0.6f ? 1 : 0 );
            break;
        case KaleidoKind: // a real kaleidoscope: no stage of the chain, it would smear the pieces or bend the mirrors
            rollGlass( w );
            break;
        case 8: // cut along the photo's own outlines
            piece( 4, false );
            break;
        default: // a mosaic: every large piece with a map or a mirror in it
            piece( uni( rng ) < 0.7f ? 0 : 2, true );
            chain( uni( rng ) < 0.5f ? 0 : 1 );
            break;
    }
    if ( const int sweep = actSweep(); sweep >= 0 )
    {
        static int k = 0;
        for ( int s : { 0, 1, 2, 3, PieceStage } )
            w.x0[s] = none( s );
        const int n = m_source.count( sweep );
        k = k % ( n - 1 ) + 1;
        w.x0[sweep] = ( static_cast<float>( k ) + 0.03f + 0.94f * uni( rng ) ) / static_cast<float>( n );
    }
    std::copy( w.x0, w.x0 + WalkN, w.x1 );
    w.pieceW[0] = static_cast<float>( rng() % 97u );
    w.pieceW[1] = static_cast<float>( rng() % 89u );
    w.pieceW[2] = static_cast<float>( 100u + rng() % 89u );
    w.pieceW[3] = 0.f;
    w.photoB = uni( rng ) < 0.4f ? 1.f : 0.f;
    if ( m_scene.stand.together )
        w.photoB = 0.f;              // a journey through several labs is one of the first photo
    static_cast<void>( uni( rng ) ); // (the pieces' first wait once, see above)
    if ( m_source.bake() > 0 || kind == TunnelKind )
        rollTube( w );
    if ( kind == TunnelKind )
    {
        // Pieces meet at a corner of the tube, so theirs has some, and they show.
        if ( m_source.shows( PieceStage, w.x0[PieceStage] ) )
        {
            if ( w.tube[0] < 3.f )
                w.tube[0] = 6.f;
            w.tube[1] = std::min( w.tube[1], 0.25f );
        }
        w.tube[2] *= 0.6f; // the camera flies closer to the wall here than in the tunnel lab
        w.hall[0] = uni( rng ) < 0.45f ? 0.f : 0.5f + 0.9f * uni( rng );
        w.hall[1] = 6.2831853f * uni( rng );
        w.tubeSeed = 6.2831853f * uni( rng );
    }
    return w;
}

void ChainLab::rollTube( ChainWorld &w )
{
    std::minstd_rand                     &rng = m_walk.rng;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    const float                           before = w.tube[0];
    // never the same number of sides twice running; a square and a hexagon more often than a round tube
    static const float Sides[8] = { 0.f, 3.f, 4.f, 4.f, 5.f, 6.f, 6.f, 8.f };
    do
        w.tube[0] = Sides[rng() % 8u];
    while ( w.tube[0] == before );
    w.tube[1] = uni( rng ) < 0.5f ? 0.f : 0.5f * uni( rng );
    w.tube[2] = uni( rng ) < 0.5f ? 0.f : ( uni( rng ) < 0.5f ? -1.f : 1.f ) * ( 0.06f + 0.2f * uni( rng ) );
    w.tube[3] = uni( rng ) < 0.65f ? 0.f : 0.06f + 0.08f * uni( rng );
    w.farLight = uni( rng ) < 0.6f ? 1.f : 1.8f + 1.4f * uni( rng );
}

void ChainLab::rollGlass( ChainWorld &w )
{
    std::minstd_rand                     &rng = m_walk.rng;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    if ( s_mirrorBag.empty() )
    {
        // The eight sets of glassRay() (kaleido_lib.glsl); the last one, round mirrors, is the busiest picture and
        // comes every other time.
        const int n = uni( rng ) < 0.5f ? 8 : 7;
        for ( int k = 0; k < n; ++k )
            s_mirrorBag.push_back( k );
        std::shuffle( s_mirrorBag.begin(), s_mirrorBag.end(), rng );
        if ( s_mirrorBag.back() == static_cast<int>( w.glass[0] ) ) // never the one on screen again
            std::swap( s_mirrorBag.back(), s_mirrorBag.front() );
    }
    // It leaves the bag when it is seen (announceWorld()): a roll the judge does not like changes what lies behind the
    // mirrors, not the mirrors, or the sets with the finest pictures (the wells) would never come.
    w.glass[0] = static_cast<float>( s_mirrorBag.back() );
    w.glass[1] = uni( rng );
    w.glass[2] = 0.1f + 0.7f * uni( rng );
    w.glass[3] = 0.2f + 0.6f * uni( rng );
    for ( int i = 4; i < 8; ++i )
        w.glass[i] = uni( rng );
    const float r = uni( rng );
    w.chamber = r < 0.6f ? 0.f : ( r < 0.8f ? 1.f : 2.f );
}

void ChainLab::announceWorld( double now )
{
    const ChainWalk &w = m_walk;
    // the log line of the world (the walk's own lines follow the stages)
    std::string line;
    for ( int s : { PieceStage, 0, 1, 2, 3 } )
        if ( m_source.shows( s, w.x0[s] ) )
        {
            const std::string &cls = m_source.className( s, w.x0[s] );
            line += std::string( line.empty() ? "" : " | " ) + kWalkName[s] + " " + cls;
            ChainMemory::begins( s, cls );
        }
    if ( w.kind == KaleidoKind )
    {
        if ( !s_mirrorBag.empty() && s_mirrorBag.back() == static_cast<int>( w.glass[0] ) )
            s_mirrorBag.pop_back();
        char b[96];
        snprintf( b, sizeof b, "mirrors %.0f, seed %.3f, pieces %.2f, chamber %.0f", w.glass[0], w.glass[1], w.glass[2],
                  w.chamber );
        line = b;
    }
    static const double t0 = now; // seconds since the first world, to find a spot of an export in the log
    fprintf( stderr, "ACT %s world %s: %s%s, t=%.1f\n", name(), kWorldName[w.kind], line.c_str(),
             w.photoB > 0.5f ? " (second photo)" : "", now - t0 );
    if ( m_source.bake() > 0 || w.kind == TunnelKind )
        fprintf( stderr, "ACT %s tube: %.0f sides, corners %.2f, turn %.2f, ribs %.2f, far light %.1f\n", name(),
                 w.tube[0], w.tube[1], w.tube[2], w.tube[3], w.farLight );
}

void ChainLab::firstWorld( double now )
{
    ChainWalk &w = m_walk;
    w.show( takeWorld( 0.5f, now ) );
    announceWorld( now );
    if ( m_scene.stand.home ) // handed on by the lab before: whole until that one has gone
    {
        w.restStays = w.restLast = true;
        w.restPhase = 2;
        w.restU = 0.f;
        w.whole = 1.f;
        w.mirror = 1.f;
    }
    // Every other visit begins with the whole photo, which then breaks up.
    else if ( m_source.bake() <= 0 && !isFlatOnly( w.kind ) && actSweep() < 0 && w.rng() % 2u == 0u )
    {
        w.restPhase = 3;
        w.restU = -0.5f;
        w.restDur = 5.f;
        w.whole = 1.f;
        w.mirror = 1.f;
        w.restLast = true;
    }
    for ( int s : { 0, 1, 2, 3, OrderStage, PieceStage } )
        if ( Uniform *u = m_scene.knobs.find( kWalkKnob[s] ) )
            u->restoreValue( w.x0[s] );
}

// ---- The surfaces of the 3D labs -------------------------------------------------

void ChainLab::nextSkin( const std::array<float, WalkN> *back, float Eb, double now, bool atOnce )
{
    ChainWalk               &w = m_walk;
    const ChainWorld         was = w.shown();
    const float              glide = w.glideWait;
    float                    hold[WalkN];
    std::array<float, WalkN> to;
    std::copy( w.hold, w.hold + WalkN, hold );
    if ( back )
        to = *back;
    else
    {
        w.show( takeWorld( Eb, now ) );
        for ( int s = 0; s < WalkN; ++s ) // a surface: the world under it is not its business
            if ( isStructure( s ) || s == LookStage )
                w.x0[s] = was.x0[s];
        announceWorld( now );
        std::copy( w.x0, w.x0 + WalkN, to.begin() );
        std::copy( w.pieceW, w.pieceW + 4, w.skinW );
    }
    w.skinAge = 0.f;
    w.skin = to;
    if ( atOnce )
    {
        for ( int s = 0; s < WalkN; ++s ) // the world itself stays as it was rolled
            if ( isStructure( s ) || s == LookStage )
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
        w.hold[s] = hold[s];
    }
    std::copy( was.pieceW, was.pieceW + 4, w.pieceW );
    w.glideWait = glide;
    // First the old pieces join again, then the new maps come in before the old ones leave -- so the surface is never
    // bare -- and last it breaks into the new pieces.
    const auto comes = [&]( int s )
    { return m_source.at( s, to[s] ); }; // the class to come, and the one shown
    const auto shown = [&]( int s )
    { return m_source.at( s, w.goal( s ) ); };
    const bool other = shown( PieceStage ) != comes( PieceStage );
    w.todo.clear();
    if ( shown( PieceStage ) > 0 && other )
        w.todo.push_back( { PieceStage, 0.f } );
    for ( const bool in : { true, false } )
        for ( int s = 0; s < 4; ++s )
            if ( ( comes( s ) > 0 ) == in && comes( s ) != shown( s ) )
                w.todo.push_back( { s, to[s] } );
    if ( other && comes( PieceStage ) > 0 )
        w.todo.push_back( { PieceStage, to[PieceStage] } );
}

void ChainLab::stepSkin( float dt, float Eb, bool phrase, double now )
{
    ChainWalk  &w = m_walk;
    const bool  calm = M_CalmFadeMin > 0.f;
    const float pace = std::clamp( w.rate, 0.6f, calm ? 1.f : 1.5f ), step = dt * pace;
    glidePieces( step, phrase );
    w.skinAge += step;
    // Without a new section for long, a new surface all the same.
    if ( w.todo.empty() && w.skinAge > ( calm ? 75.f : 48.f ) )
        nextSkin( nullptr, Eb, now, false );
    if ( w.fades() || w.todo.empty() )
        return;
    const std::pair<int, float> next = w.todo.front();
    w.todo.erase( w.todo.begin() );
    if ( next.first == PieceStage && next.second > 0.f )
        std::copy( w.skinW, w.skinW + 4, w.pieceW ); // nothing of the old pieces is left on screen
    startWalk( next.first, next.second, isStructure( next.first ) ? 9.f : 4.f );
}

void ChainLab::glidePieces( float step, bool phrase )
{
    ChainWalk                            &w = m_walk;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    const bool                            calm = M_CalmFadeMin > 0.f;
    if ( !m_source.shows( PieceStage, w.x0[PieceStage] ) )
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
        if ( ( phrase && w.glideWait < 5.f ) || w.glideWait <= 0.f )
            w.pieceW[3] = 1e-5f;
    }
}

// ---- One world after the other ---------------------------------------------------

void ChainLab::beginAct( const ChainWorld &to, bool back, float dur, bool two, double now )
{
    ChainWalk                            &w = m_walk;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    w.old = w.shown();
    w.whole = 0.f;
    w.mirror = 0.f;
    ++w.actN;
    w.show( to );
    if ( back )
    {
        m_trial.back = true; // the photo is another one since: looked at while the mask is still shut
        fprintf( stderr, "ACT %s world %s: back with its section\n", name(), kWorldName[w.kind] );
    }
    else
    {
        if ( two && uni( w.rng ) < 0.7f && m_trial.ok[w.old.photoB > 0.5f ? 0 : 1] && !m_scene.stand.together )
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
    if ( m_source.bake() <= 0 && ( w.kind == TunnelKind || w.old.kind == TunnelKind ) && uni( w.rng ) < 0.8f )
    {
        w.maskKind = 10;
        w.maskDur *= 1.25f;
    }
    // A kaleidoscope opens and closes round its own middle, softly: any other border would cut its star in two.
    const bool star = w.maskKind != 10 && ( w.kind == KaleidoKind || w.old.kind == KaleidoKind );
    if ( star )
        w.maskKind = 10;
    w.maskSeed = static_cast<float>( w.rng() % 97u );
    // The edge: soft like a haze or narrow like a cut.  Clouds and the photo's own light and depth are always soft.
    const bool haze = w.maskKind == 0 || w.maskKind == 4 || w.maskKind == 5;
    const bool soft = star || ( w.maskKind != 10 && ( haze || uni( w.rng ) < ( calm ? 0.8f : 0.45f ) ) );
    w.maskEdge = soft ? 0.16f + 0.24f * uni( w.rng ) : 0.02f + 0.04f * uni( w.rng );
    if ( m_source.bake() > 0 )
    {
        // A tunnel's next section begins in the haze and comes with the flight; so that it does not take minutes in
        // calm music it comes a little faster than that (a drop: a good deal).
        w.ahead = TubeAhead;
        w.maskKind %= 4;
        w.approach = TubeAhead
                     / std::max( w.maskDur < 3.f ? 5.f : ( calm ? 44.f : 26.f ), w.hurry ? 0.f : M_CalmFadeMin );
        fprintf( stderr, "ACT %s section, edge %d, %.1f units a second\n", name(), w.maskKind, w.approach );
        return;
    }
    fprintf( stderr, "ACT %s mask %d, edge %.2f, %.1f s%s\n", name(), w.maskKind, w.maskEdge, w.maskDur,
             two ? ", two worlds" : "" );
}

void ChainLab::goHome()
{
    ChainWalk &w = m_walk;
    if ( w.restStays || w.restPhase == 3 ) // it is on its way, or still breaking up: then as soon as it has
        return;
    w.restStays = w.restLast = true; // a photo that is finding together or stands by itself stays that way
    if ( w.restPhase != 0 )
        return;
    w.restPhase = 1;
    w.restU = 0.f;
    w.restDur = std::max( m_scene.stand.way, 0.5f );
    fprintf( stderr, "ACT %s rest: whole in %.1f s, for the next lab\n", name(), w.restDur );
}

void ChainLab::stepRest( float step, float Eb, bool section, bool drop, bool phrase, double now )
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
    else if ( w.restPhase == 2 && w.restStays )
    {
        if ( !m_scene.stand.home ) // the lab before has gone (or the hand-over is off): the world breaks up
        {
            w.restStays = false;
            w.age = 0.f;
            w.restPhase = 3;
            w.restU = 0.f;
            w.restDur = std::max( m_scene.stand.way, 0.5f );
        }
    }
    else if ( w.restPhase == 2
              && ( drop || w.restU > w.restHold || ( ( section || phrase ) && w.restU > 0.4f * w.restHold ) ) )
    {
        const float      photo = w.photoB;
        const ChainWorld next = takeWorld( Eb, now );
        // Out of the whole photo through the tunnel's mouth or a kaleidoscope's middle; and a world this photo does not
        // show comes behind a mask, with the other one.
        if ( isFlatOnly( next.kind ) || !m_trial.ok[photo > 0.5f ? 1 : 0] )
        {
            w.whole = 1.f;
            w.restPhase = 0;
            beginAct( next, false, drop ? 2.f : 7.f, false, now );
            return;
        }
        // Both worlds are the same whole photo now, so the change itself cannot be seen.
        w.show( next );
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
    // How far the world still is from the whole photo on its way, 0..1.  On the first fifth of it the surroundings of
    // the photo fade into its mirror image, on the rest the coordinate goes over into the photo itself.
    const float u = std::clamp( w.restU, 0.f, 1.f );
    const float way = w.restPhase == 1 ? u : ( w.restPhase == 2 ? 1.f : ( w.restPhase == 3 ? 1.f - u : 0.f ) );
    const auto  soft = []( float x )
    {
        x = std::clamp( x, 0.f, 1.f );
        return x * x * ( 3.f - 2.f * x );
    };
    w.mirror = soft( way / 0.2f );
    w.whole = soft( ( way - 0.2f ) / 0.8f );
    if ( w.restStays && w.phase != 0 ) // two worlds behind a mask: both join, the edge goes with them
    {
        w.old.mirror = std::max( w.old.mirror, w.mirror );
        w.old.whole = std::max( w.old.whole, w.whole );
    }
}

bool ChainLab::leaveWorld( bool soon )
{
    ChainWalk &w = m_walk;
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
    if ( !m_source.is3D() )
        return false;
    // What was tried out of sight and shows something: another surface on this world, or else another world under it.
    if ( triesWorlds() )
    {
        const TrialS &t = m_trial;
        const float   Eb = energyAhead();
        const double  now = EngineClock::epochSeconds();
        const bool    busy = !w.todo.empty() || w.fades();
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

float ChainLab::flownInTunnel( const AudioFeatures &f )
{
    if ( m_source.bake() <= 0 )
        return 0.f;
    const float  speed = std::clamp( m_scene.knobs.value( "speedP", 0.5f ), 0.f, 1.f );
    const double at = ( 0.3 + 0.5 * speed ) * m_scene.sceneTime + 2.0 * f.audioAdvance;
    const float  flown = static_cast<float>( at - m_walk.way );
    m_walk.way = at;
    return flown < 0.f || flown > 2.f ? 0.f : flown; // 0: the scene's clock began again
}

void ChainLab::stepMask( float dt, float step, float flown, bool section, bool drop, bool phrase )
{
    ChainWalk                            &w = m_walk;
    ChainWorld                           &old = w.old;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    for ( int s = 0; s < WalkN; ++s )
        if ( old.fading[s] )
        {
            old.f[s] += dt * w.rate / std::max( old.fadeDur[s], 0.3f );
            if ( old.f[s] >= 1.f )
            {
                old.x0[s] = old.x1[s];
                old.f[s] = 0.f;
                old.fading[s] = false;
            }
        }
    if ( old.pieceW[3] > 0.f )
    {
        old.pieceW[3] += step / ( M_CalmFadeMin > 0.f ? 14.f : 8.f );
        if ( old.pieceW[3] >= 1.f )
        {
            old.pieceW[1] = old.pieceW[2];
            old.pieceW[3] = 0.f;
        }
    }
    if ( m_source.bake() > 0 )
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
        if ( section || ( drop && w.maskU > 4.f ) || ( phrase && w.maskU > w.stand ) || w.maskU > 1.3f * w.stand )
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

void ChainLab::stepActs( const AudioFeatures &f, float dt, float Eb, bool section, bool drop, bool phrase, double now )
{
    ChainWalk                            &w = m_walk;
    std::uniform_real_distribution<float> uni( 0.f, 1.f );
    const bool                            calm = M_CalmFadeMin > 0.f;
    const float E = w.energy, pace = std::clamp( w.rate, 0.75f, calm ? 1.f : 1.5f ), step = dt * pace;
    w.age += step;
    if ( m_scene.stand.home )
        goHome();
    if ( w.restPhase != 0 )
        stepRest( step, Eb, section, drop, phrase, now );
    float hold = 0.f;
    if ( actSweep( &hold ) >= 0 )
    {
        if ( w.phase == 0 && w.restPhase == 0 && w.age > ( hold - 1.f ) * pace )
            beginAct( rollWorld( nextWorldKind(), Eb, now ), false, 1.f, false, now );
        section = drop = phrase = false;
    }

    // The pieces glide on to their next view: at a phrase boundary, or when they have stood long enough.
    glidePieces( step, phrase );
    const float flown = flownInTunnel( f );
    if ( w.phase != 0 )
        stepMask( dt, step, flown, section, drop, phrase );

    // The next world: with the music's section once the current one has been on for a while, on a drop, at a phrase
    // boundary when its time is up -- or without any of them a little later.
    // (The labs' stays were cut to a few minutes on 23.12.2026: an act of 30 to 55 seconds, so that a visit still shows
    // two to five of them.)
    const float len = ( calm ? 55.f : 46.f ) - 16.f * E;
    const bool  empty = w.empty; // nothing to see (leave())
    bool        turned = false;
    w.empty = false;
    if ( w.phase == 0 && w.restPhase == 0
         && ( empty || ( section && w.age > 14.f ) || ( drop && w.age > 8.f ) || ( phrase && w.age > len )
              || w.age > 1.25f * len ) )
    {
        const ChainWorld *back = nullptr;
        if ( section && f.sectionKnown && f.sectionId >= 0 )
        {
            const auto it = w.sectionWorld.find( f.sectionId );
            if ( it != w.sectionWorld.end()
                 && ( it->second.pieceW[0] != w.pieceW[0] || it->second.kind != w.kind ) )
                back = &it->second;
        }
        const float dur = drop ? 1.8f : 6.f + 4.f * uni( w.rng ) - 1.5f * E;
        // Not always from one world straight into the next: at times the photo finds together, stands whole for a few
        // seconds, and breaks up anew.  A tunnel is left through its mouth instead, a kaleidoscope from its middle.
        const bool through = m_source.bake() <= 0 && !drop && !back && !empty && !w.restLast && !isFlatOnly( w.kind )
                             && actSweep() < 0 && uni( w.rng ) < 0.5f;
        w.restLast = through;
        if ( through )
        {
            w.restPhase = 1;
            w.restU = 0.f;
            w.restDur = std::max( 5.5f + 1.5f * uni( w.rng ) - 1.5f * E, calm ? 0.8f * M_CalmFadeMin : 0.f );
            w.restHold = ( calm ? 4.5f : 2.5f ) + 2.5f * uni( w.rng );
            fprintf( stderr, "ACT %s rest: whole in %.1f s, for %.1f s\n", name(), w.restDur, w.restHold );
        }
        else
        {
            const bool       side = !drop && !empty && uni( w.rng ) < 0.45f;
            const ChainWorld world = back ? *back : takeWorld( Eb, now );
            const bool       two = side && w.kind != KaleidoKind && world.kind != KaleidoKind; // half a star is none
            beginAct( world, back != nullptr, dur, two, now );
            turned = true;
            w.hurry = false;
        }
    }
    if ( section && f.sectionId >= 0 && ( turned || !w.sectionWorld.count( f.sectionId ) ) )
        w.sectionWorld[f.sectionId] = w.shown();
}
