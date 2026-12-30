//---------------------------------------------------------------------------
//                              LiveChamber
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Implementation of LiveChamber (see the header).
 *
 *  @author René Weller
 */

#include "LiveChamber.h"

#include "EffectShader.h"
#include "coreclock.h"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iterator>
#include <unordered_map>
#include <unordered_set>

static const size_t MemoryLength = 12; ///< So many guests wait before one comes again.
static const int    WorldKinds = 13;   ///< So many worlds Engine/PhotoWorlds.frag draws (its Worlds).
static const size_t WorldMemory = 8;   ///< So many others come before one of them comes again.
static const float  MostGpuMs = 1.5f;  ///< A guest costs no more than this a frame at 1080p, where it was measured.

/**  A shader's name without its folder.
 *
 * @param frag  The path. (in)
 *
 * @return
 *   Where the name begins.
 **/
static const char *baseOf( const char *frag )
{
    const char *base = frag;
    for ( const char *q = frag; *q; ++q )
        if ( *q == '\\' || *q == '/' )
            base = q + 1;
    return base;
}

/**  Whether a scene's picture is full enough for the mirrors: a ship before a black sky makes a grey smear of a
 * kaleidoscope.  Judged beforehand from the catalogue's pictures (Tools/chamber_guests.py, Engine/chamber_guests.tsv).
 *
 * @param frag  The fragment shader's path. (in)
 *
 * @return
 *   True for a scene the table names, and for every scene where there is no table.
 **/
static bool fillsChamber( const char *frag )
{
    static const std::unordered_set<std::string> Names = []
    {
        std::unordered_set<std::string> s;
        std::ifstream                   in( "../Engine/chamber_guests.tsv" ); // forward slashes: Windows and Linux
        std::string                     line;
        while ( std::getline( in, line ) )
            if ( !line.empty() && line[0] != '#' )
                s.insert( line.substr( 0, line.find( '\t' ) ) );
        return s;
    }();
    if ( Names.empty() )
        return true;
    const char *base = frag ? baseOf( frag ) : "";
    return Names.count( std::string( base, strcspn( base, "." ) ) ) > 0;
}

/**  Whether a path leads to the shader of this name.
 *
 * @param frag  The path, or none. (in)
 * @param name  The name without its folder and ending. (in)
 *
 * @return
 *   True for the same name.
 **/
static bool isNamed( const char *frag, const char *name )
{
    if ( !frag )
        return false;
    const char  *base = baseOf( frag );
    const size_t len = strcspn( base, "." );
    return strlen( name ) == len && strncmp( name, base, len ) == 0;
}

bool LiveChamber::isHost( const char *frag )
{
    // The library's kaleidoscopes with the photo in the chamber.  Not here: those with an object of their own in it (a
    // ship, crystals, gas, beams), those that read its light as a landscape (KaleidoFiligree, whose threads would jump
    // with every lamp), and the first ones, which read the photo for its colours only.
    static const char *names[] = {
        "KaleidoBrilliant",
        "KaleidoCurvedWorlds",
        "KaleidoFreeMirrors",
        "KaleidoGeodesicGlide",
        "KaleidoGlassBeads",
        "KaleidoLateMirrors",
        "KaleidoLongTube",
        "KaleidoMirrorDoors",
        "KaleidoMirrorTube",
        "KaleidoMirrorWell",
        "KaleidoNeverTwice",
        "KaleidoPetalBloom",
        "KaleidoSectorBirth",
        "KaleidoShardChamber",
        "KaleidoSphereInterior",
        "KaleidoStarGlass",
        "KaleidoTaperedBall",
        "KaleidoTouchingCircles",
        "KaleidoTurningStars",
        "KaleidoTwinWheels",
        "KaleidoTwoWells",
        "KaleidoWithinKaleido",
    };
    return std::any_of( std::begin( names ), std::end( names ), [frag]( const char *n )
    { return isNamed( frag, n ); } );
}

const LiveChamber::ViewS *LiveChamber::worldView( const char *frag )
{
    static const std::unordered_map<std::string, ViewS> Views = []
    {
        std::unordered_map<std::string, ViewS> v;
        // scene, heights shown, stretched, second photo (2: a world only in its place), quiet
        std::ifstream in( "../Engine/photo_worlds.tsv" );
        std::string   line;
        while ( std::getline( in, line ) )
        {
            const size_t tab = line.find( '\t' );
            ViewS        w;
            int          stretched = 0, second = 0, quiet = 0;
            if ( line.empty() || line[0] == '#' || tab == std::string::npos
                 || sscanf( line.c_str() + tab, "%f %d %d %d", &w.shown, &stretched, &second, &quiet ) < 2 )
                continue;
            w.shown = std::clamp( w.shown, 0.2f, 3.f );
            w.stretched = stretched != 0;
            w.second = second != 0;
            w.first = second != 2;
            w.quiet = quiet != 0;
            v[line.substr( 0, tab )] = w;
        }
        return v;
    }();
    const char *base = frag ? baseOf( frag ) : "";
    const auto  it = Views.find( std::string( base, strcspn( base, "." ) ) );
    return it == Views.end() ? nullptr : &it->second;
}

bool LiveChamber::wantsTwo( const char *frag )
{
    return isNamed( frag, "KaleidoMirrorDoors" );
}

bool LiveChamber::wantsPast( const char *frag )
{
    return isNamed( frag, "KaleidoLateMirrors" );
}

bool LiveChamber::canEnter( EffectShader *e )
{
    return e && e->isCompiled() && ( e->plainFragment() || e->is3D() ) && !e->isWalkingLab() && !e->walksWithMusic()
           && !e->usesState() && !e->usesBake() && !e->usesMandelbrot() && !e->usesShadow() && !e->usesShadow2()
           && !e->usesOit() && !e->usesSim() && !e->usesFluid() && !e->usesSmoke3D() && !e->usesPhysarum()
           && !e->usesSSM() && e->cfxMask() == 0 && e->gpuMs() <= MostGpuMs;
}

float LiveChamber::roll()
{
    if ( m_state == 0 )
    {
        const char *seed = getenv( "KALEIDO_SEED" );
        m_state = 0x9E3779B97F4A7C15ull
                  ^ ( seed ? static_cast<unsigned long long>( atoll( seed ) + 1 ) * 0x100000001B3ull
                           : static_cast<unsigned long long>(
                                 std::chrono::steady_clock::now().time_since_epoch().count() ) );
        if ( m_state == 0 )
            m_state = 1;
    }
    m_state ^= m_state << 13;
    m_state ^= m_state >> 7;
    m_state ^= m_state << 17;
    return static_cast<float>( ( m_state >> 40 ) & 0xFFFFFFull ) / 16777216.f;
}

int LiveChamber::choose( const std::vector<EffectShader *> &tex, int host, int other,
                         const std::function<bool( unsigned int )> &suits, bool ( *loads )( EffectShader * ),
                         float share, bool enter )
{
    const int n = static_cast<int>( tex.size() );
    if ( !m_wish.empty() )
    {
        for ( int i = 0; i < n; ++i )
        {
            const char *base = tex[i]->fragmentName() ? baseOf( tex[i]->fragmentName() ) : "";
            if ( i == host || strcspn( base, "." ) != m_wish.size()
                 || strncmp( base, m_wish.c_str(), m_wish.size() ) != 0 )
                continue;
            tex[i]->ensureCompiled();
            return canEnter( tex[i] ) ? i : -1;
        }
        return -1;
    }
    if ( roll() >= share )
        return -1;
    const auto fits = [&]( int i )
    {
        return i != host && !isHost( tex[i]->fragmentName() ) && fillsChamber( tex[i]->fragmentName() )
               && suits( static_cast<unsigned int>( i ) )
               && ( tex[i]->isCompiled() ? canEnter( tex[i] ) : loads( tex[i] ) );
    };
    // The scene that goes out goes into the mirrors.
    if ( enter && other >= 0 && tex[other]->isCompiled() && fits( other ) && roll() < FollowShare )
        return other;
    std::vector<int> pool;
    for ( int i = 0; i < n; ++i )
        if ( i != other && std::find( m_lately.begin(), m_lately.end(), i ) == m_lately.end() && fits( i ) )
            pool.push_back( i );
    // One whose program lies on the disk is loaded now; only then it can be asked what it needs (canEnter()).
    for ( int k = 0; k < 3 && !pool.empty(); ++k )
    {
        const size_t at = std::min( static_cast<size_t>( roll() * pool.size() ), pool.size() - 1 );
        const int    guest = pool[at];
        tex[guest]->ensureCompiled();
        if ( canEnter( tex[guest] ) )
            return guest;
        pool.erase( pool.begin() + static_cast<std::ptrdiff_t>( at ) );
    }
    return -1;
}

void LiveChamber::rollWorlds( SlotS &s, const ViewS &view )
{
    s.world = true;
    s.view = view;
    s.two = view.second;
    s.guest[0].drawn = false;
    for ( int j = view.first ? 0 : 1; j < ( s.two ? 2 : 1 ); ++j )
    {
        GuestS &g = s.guest[j];
        if ( !g.own )
        {
            g.own = new EffectShader( "..\\Engine\\PhotoWorlds.frag", 600, 601, 1, 2 );
            g.own->keepConstants(); // mirrors at moved angles close to no pattern
        }
        g.own->resetParameters();
        g.drawn = false;
        static const char *Wish = getenv( "KALEIDO_PHOTO_WORLD" ); // a test run: this one always, -1: in turn
        int                kind = 0;
        do
            kind = std::min( static_cast<int>( roll() * WorldKinds ), WorldKinds - 1 );
        while ( std::find( m_worldsLately.begin(), m_worldsLately.end(), kind ) != m_worldsLately.end() );
        if ( Wish )
        {
            static int turn = 0;
            kind = atoi( Wish ) < 0 ? turn++ % WorldKinds : std::clamp( atoi( Wish ), 0, WorldKinds - 1 );
        }
        m_worldsLately.push_back( kind );
        if ( m_worldsLately.size() > WorldMemory )
            m_worldsLately.erase( m_worldsLately.begin() );
        g.at[0] = ( static_cast<float>( kind ) + 0.5f ) / static_cast<float>( WorldKinds );
        g.at[1] = roll();
    }
}

void LiveChamber::drawWorlds( SlotS &s, float time, float photos, const AudioFeatures &audio )
{
    GLint view[4] = { 0, 0, 0, 0 }, had[4] = { 0, 0, 0, 0 };
    glGetIntegerv( GL_VIEWPORT, view );
    const float up = 1.f / s.view.shown;
    // A world that is the skin of things keeps still under the drums: enlarged on a stone, its swelling on the kick
    // made the whole stone change its colour within one frame (measured 29.12.2026: hundreds of tiles a film, now a
    // few).
    AudioFeatures calm;
    if ( s.view.quiet )
    {
        calm = audio;
        calm.kickVis = calm.snareVis = calm.hatVis = 0.f;
    }
    const AudioFeatures &heard = s.view.quiet ? calm : audio;
    const float          wide = static_cast<float>( view[2] ) / static_cast<float>( std::max( view[3], 1 ) );
    for ( int j = s.view.first ? 0 : 1; j < ( s.two ? 2 : 1 ); ++j )
    {
        GuestS &g = s.guest[j];
        if ( !g.own || !g.own->isCompiled() )
            continue;
        // As fine as the part of it the scene shows; a photo has 1024 texels, twice that is enough for its pieces.
        const int size = static_cast<float>( view[3] ) * up > 1250.f ? 2 * Size : Size;
        if ( !ensurePicture( g, size ) )
            continue;
        float fade = photos;
        if ( j == 1 ) // the second photo's two slots in the photos' place, the newer one first
        {
            for ( int k = 0; k < 4; ++k )
            {
                glActiveTexture( k < 2 ? GL_TEXTURE0 + k : GL_TEXTURE0 + EffectShader::PhotoBUnit + k - 2 );
                glGetIntegerv( GL_TEXTURE_BINDING_2D, &had[k] );
            }
            glActiveTexture( GL_TEXTURE0 );
            glBindTexture( GL_TEXTURE_2D, static_cast<GLuint>( had[3] ) );
            glActiveTexture( GL_TEXTURE1 );
            glBindTexture( GL_TEXTURE_2D, static_cast<GLuint>( had[2] ) );
            const float m = std::clamp( EffectShader::M_PhotoBMix, 0.f, 1.f );
            fade = m * m * ( 3.f - 2.f * m );
        }
        glBindFramebuffer( GL_FRAMEBUFFER, g.fbo );
        glViewport( 0, 0, size, size );
        glDisable( GL_DEPTH_TEST );
        glDisable( GL_BLEND );
        const float at[4] = { g.at[0], g.at[1], s.view.stretched ? up * wide : up, up };
        std::copy( at, at + 4, EffectShader::M_WorldAt );
        EffectShader::M_PhotoLives = j == 1 ? 1.f : 0.f; // (the surroundings at hand are the photos', not the second
                                                         // one's)
        g.own->drawSized( size, size, time, fade, heard );
        EffectShader::M_PhotoLives = 0.f;
        glActiveTexture( GL_TEXTURE2 );
        glBindTexture( GL_TEXTURE_2D, g.tex );
        glGenerateMipmap( GL_TEXTURE_2D );
        if ( j == 1 )
        {
            glActiveTexture( GL_TEXTURE1 );
            glBindTexture( GL_TEXTURE_2D, static_cast<GLuint>( had[1] ) );
            glActiveTexture( GL_TEXTURE0 );
            glBindTexture( GL_TEXTURE_2D, static_cast<GLuint>( had[0] ) );
        }
        g.drawn = true;
    }
    glViewport( view[0], view[1], view[2], view[3] );
}

void LiveChamber::plan( const std::vector<EffectShader *> &tex, unsigned int act, unsigned int next, bool fading,
                        const std::function<bool( unsigned int )> &suits, bool ( *loads )( EffectShader * ),
                        bool ( *waits )( EffectShader * ) )
{
    if ( act >= tex.size() || next >= tex.size() )
        return;
    // (the next scene is known a whole scene ahead; it may still be rolled anew: then its slot is free again)
    const int seen[2] = { static_cast<int>( act ), next != act ? static_cast<int>( next ) : -1 };
    for ( SlotS &s : m_slot )
    {
        if ( s.host < 0 || s.host == seen[0] || s.host == seen[1] )
            continue;
        const int had[2] = { s.guest[0].scene, s.guest[1].scene };
        s.host = s.guest[0].scene = s.guest[1].scene = -1;
        s.guest[0].drawn = s.guest[1].drawn = s.out = s.world = false;
        s.pastCount = 0;
        // Nobody shows it any more: what the scheduler left undone while it ran in here (setKeepCallback()).
        for ( const int guest : had )
            if ( guest >= 0 && guest != seen[0] && guest != seen[1] && !holds( static_cast<unsigned int>( guest ) ) )
                tex[guest]->resetParameters();
    }
    // The scenes that show the photo as it is: one of its worlds instead.
    for ( int k = 0; k < 2 && m_worlds; ++k )
    {
        const ViewS *view = seen[k] >= 0 ? worldView( tex[seen[k]]->fragmentName() ) : nullptr;
        if ( !view || m_slot[0].host == seen[k] || m_slot[1].host == seen[k] )
            continue;
        SlotS &s = m_slot[m_slot[0].host < 0 ? 0 : 1];
        s.host = seen[k];
        s.out = false;
        s.pastCount = 0;
        s.turn = -1;
        rollWorlds( s, *view );
        const GuestS &g = s.guest[view->first ? 0 : 1];
        fprintf( stderr, "WORLD %s sees the photo's world %d (%.3f)\n", baseOf( tex[seen[k]]->fragmentName() ),
                 static_cast<int>( g.at[0] * WorldKinds ), g.at[1] );
    }
    // Their shader is there before they are: a scene goes by from the plan to the first picture.
    for ( const SlotS &s : m_slot )
        for ( const GuestS &g : s.guest )
            if ( s.world && g.own && !g.own->isCompiled() && ( &g == s.guest || s.two )
                 && ( s.host == seen[0] || fading || !waits( g.own ) ) )
                g.own->ensureCompiled();
    if ( m_share <= 0.f && m_wish.empty() )
        return;
    for ( int k = 0; k < 2; ++k )
    {
        const int scene = seen[k];
        if ( scene < 0 || !isHost( tex[scene]->fragmentName() ) || m_slot[0].host == scene || m_slot[1].host == scene )
            continue;
        SlotS &s = m_slot[m_slot[0].host < 0 ? 0 : 1];
        s.host = scene;
        // Doors and late mirrors are nothing without a running scene; the others are as good with the photo.
        s.two = wantsTwo( tex[scene]->fragmentName() );
        const float share = s.two || wantsPast( tex[scene]->fragmentName() ) ? 1.f : m_share;
        s.pastCount = 0;
        for ( int j = 0; j < ( s.two && m_wish.empty() ? 2 : 1 ); ++j )
        {
            GuestS &g = s.guest[j];
            g.scene = choose( tex, scene, seen[1 - k], suits, loads, share, j == 0 );
            g.drawn = false;
            if ( g.scene < 0 )
                break;
            const bool was = g.scene == seen[1 - k];
            if ( j == 0 )
                s.out = !was && m_wish.empty() && roll() < UnveilShare;
            if ( tex[g.scene]->meshWarmupPending() )
                tex[g.scene]->requestMeshWarmup();
            m_lately.push_back( g.scene );
            if ( m_lately.size() > MemoryLength )
                m_lately.erase( m_lately.begin() );
            fprintf( stderr, "CHAMBER %s holds %s%s\n", baseOf( tex[scene]->fragmentName() ),
                     baseOf( tex[g.scene]->fragmentName() ),
                     was ? " (it was on screen)" : ( s.out && j == 0 ? " (it comes out)" : "" ) );
        }
    }
}

bool LiveChamber::ensurePicture( GuestS &g, int size )
{
    if ( g.fbo && g.size == size )
        return true;
    if ( g.fbo )
    {
        glDeleteFramebuffers( 1, &g.fbo );
        glDeleteTextures( 1, &g.tex );
        g.fbo = g.tex = 0;
    }
    g.size = size;
    GLint fbo = 0;
    glGetIntegerv( GL_FRAMEBUFFER_BINDING, &fbo );
    glGenTextures( 1, &g.tex );
    glBindTexture( GL_TEXTURE_2D, g.tex );
    // Eight bits, as a photo has: what the scene has above white ends there.
    glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA8, size, size, 0, GL_RGBA, GL_UNSIGNED_BYTE, nullptr );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_MIRRORED_REPEAT );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_MIRRORED_REPEAT );
    glGenFramebuffers( 1, &g.fbo );
    glBindFramebuffer( GL_FRAMEBUFFER, g.fbo );
    glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, g.tex, 0 );
    const bool ok = glCheckFramebufferStatus( GL_FRAMEBUFFER ) == GL_FRAMEBUFFER_COMPLETE;
    glBindFramebuffer( GL_FRAMEBUFFER, static_cast<GLuint>( fbo ) );
    if ( !ok )
    {
        glDeleteFramebuffers( 1, &g.fbo );
        glDeleteTextures( 1, &g.tex );
        g.fbo = g.tex = 0;
    }
    return ok;
}

bool LiveChamber::ensureSolid()
{
    if ( m_solidFbo )
        return true;
    if ( !glTexImage2DMultisample )
        return false;
    GLint samples = 0, fbo = 0;
    glGetIntegerv( GL_MAX_SAMPLES, &samples );
    glGetIntegerv( GL_FRAMEBUFFER_BINDING, &fbo );
    samples = std::max( 1, std::min( samples, 4 ) );
    glGenTextures( 1, &m_solidColor );
    glBindTexture( GL_TEXTURE_2D_MULTISAMPLE, m_solidColor );
    glTexImage2DMultisample( GL_TEXTURE_2D_MULTISAMPLE, samples, GL_RGBA8, Size, Size, GL_TRUE );
    glGenTextures( 1, &m_solidDepth );
    glBindTexture( GL_TEXTURE_2D_MULTISAMPLE, m_solidDepth );
    glTexImage2DMultisample( GL_TEXTURE_2D_MULTISAMPLE, samples, GL_DEPTH_COMPONENT24, Size, Size, GL_TRUE );
    glBindTexture( GL_TEXTURE_2D_MULTISAMPLE, 0 );
    glGenFramebuffers( 1, &m_solidFbo );
    glBindFramebuffer( GL_FRAMEBUFFER, m_solidFbo );
    glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D_MULTISAMPLE, m_solidColor, 0 );
    glFramebufferTexture2D( GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_TEXTURE_2D_MULTISAMPLE, m_solidDepth, 0 );
    const bool ok = glCheckFramebufferStatus( GL_FRAMEBUFFER ) == GL_FRAMEBUFFER_COMPLETE;
    glBindFramebuffer( GL_FRAMEBUFFER, static_cast<GLuint>( fbo ) );
    if ( !ok )
    {
        glDeleteFramebuffers( 1, &m_solidFbo );
        glDeleteTextures( 1, &m_solidColor );
        glDeleteTextures( 1, &m_solidDepth );
        m_solidFbo = m_solidColor = m_solidDepth = 0;
    }
    return ok;
}

void LiveChamber::drawGuest( GuestS &g, EffectShader *e, float pace, bool fresh, float time, float photos,
                             const AudioFeatures &audio )
{
    e->setPace( pace, fresh );
    const bool solid = e->is3D() && ensureSolid();
    glBindFramebuffer( GL_FRAMEBUFFER, solid ? m_solidFbo : g.fbo );
    glViewport( 0, 0, Size, Size );
    glDisable( GL_DEPTH_TEST );
    glDisable( GL_BLEND );
    if ( solid )
        glEnable( GL_MULTISAMPLE );
    e->drawSized( Size, Size, time, photos, audio );
    if ( solid )
    {
        glBindFramebuffer( GL_READ_FRAMEBUFFER, m_solidFbo );
        glBindFramebuffer( GL_DRAW_FRAMEBUFFER, g.fbo );
        glBlitFramebuffer( 0, 0, Size, Size, 0, 0, Size, Size, GL_COLOR_BUFFER_BIT, GL_NEAREST );
    }
    glActiveTexture( GL_TEXTURE2 );
    glBindTexture( GL_TEXTURE_2D, g.tex );
    glGenerateMipmap( GL_TEXTURE_2D );
    g.drawn = true;
}

void LiveChamber::draw( const std::vector<EffectShader *> &tex, unsigned int act, unsigned int next, bool fading,
                        float time, float photos, const AudioFeatures &audio )
{
    for ( SlotS &s : m_slot )
        if ( s.world && ( s.host == static_cast<int>( act ) || ( fading && s.host == static_cast<int>( next ) ) ) )
        {
            const int turn = tex[static_cast<size_t>( s.host )]->pictureTurn();
            if ( s.turn >= 0 && turn != s.turn ) // a lab whose worlds of the moment do not show it: another one
                rollWorlds( s, s.view );
            s.turn = turn;
            glActiveTexture( GL_TEXTURE2 );
            GLint had = 0;
            glGetIntegerv( GL_TEXTURE_BINDING_2D, &had );
            drawWorlds( s, time, photos, audio );
            glActiveTexture( GL_TEXTURE2 );
            glBindTexture( GL_TEXTURE_2D, static_cast<GLuint>( had ) );
            glActiveTexture( GL_TEXTURE0 );
        }
    for ( SlotS &s : m_slot )
        for ( GuestS &g : s.guest )
        {
            if ( g.scene < 0 || static_cast<size_t>( g.scene ) >= tex.size() )
                continue;
            const bool shown = s.host == static_cast<int>( act ) || ( fading && s.host == static_cast<int>( next ) );
            // The model goes to the card as soon as it has arrived.  (An export waits for it in the scene's draw().)
            if ( !shown )
            {
                tex[g.scene]->finishMeshWarmup();
                continue;
            }
            if ( !g.drawn && !EngineClock::isVirtual() && tex[g.scene]->meshWarmupPending() )
            {
                fprintf( stderr, "CHAMBER the guest has no model yet: the photo\n" );
                g.scene = -1;
                s.out = s.out && &g != s.guest;
                continue;
            }
            glActiveTexture( GL_TEXTURE2 ); // (the photos on units 0 and 1 stay)
            GLint had = 0;
            glGetIntegerv( GL_TEXTURE_BINDING_2D, &had );
            if ( ensurePicture( g ) )
            {
                // On its way out of the mirrors it finds back to its own pace.
                const bool  outside = g.scene == static_cast<int>( act )
                                      || ( fading && g.scene == static_cast<int>( next ) );
                const bool  late = wantsPast( tex[static_cast<size_t>( s.host )]->fragmentName() );
                const float pace = outside && s.host == static_cast<int>( act ) ? 1.f : late ? LatePace
                                                                                             : Pace;
                drawGuest( g, tex[g.scene], pace, !g.drawn && !outside, time, photos, audio );
                if ( &g == s.guest && late )
                    keepPast( s, time );
            }
            glActiveTexture( GL_TEXTURE2 );
            glBindTexture( GL_TEXTURE_2D, static_cast<GLuint>( had ) );
            glActiveTexture( GL_TEXTURE0 );
        }
}

void LiveChamber::keepPast( SlotS &s, float time )
{
    // Half a frame early rather than up to a whole one late, so that the steps are as even as the frames allow.
    const float frame = std::clamp( time - s.pastFrame, 0.f, PastStep );
    s.pastFrame = time;
    if ( s.pastCount > 0 && time >= s.pastTime && time - s.pastTime < PastStep - 0.5f * frame )
        return;
    static const int Levels = 7; // 512 .. 8 texels
    if ( !s.past )
    {
        glGenTextures( 1, &s.past );
        glBindTexture( GL_TEXTURE_2D_ARRAY, s.past );
        for ( int l = 0; l < Levels; ++l )
            glTexImage3D( GL_TEXTURE_2D_ARRAY, l, GL_RGBA8, PastSize >> l, PastSize >> l, PastLayers, 0, GL_RGBA,
                          GL_UNSIGNED_BYTE, nullptr );
        glTexParameteri( GL_TEXTURE_2D_ARRAY, GL_TEXTURE_MAX_LEVEL, Levels - 1 );
        glTexParameteri( GL_TEXTURE_2D_ARRAY, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR );
        glTexParameteri( GL_TEXTURE_2D_ARRAY, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D_ARRAY, GL_TEXTURE_WRAP_S, GL_MIRRORED_REPEAT );
        glTexParameteri( GL_TEXTURE_2D_ARRAY, GL_TEXTURE_WRAP_T, GL_MIRRORED_REPEAT );
        glBindTexture( GL_TEXTURE_2D_ARRAY, 0 );
        s.pastCount = 0;
    }
    if ( !m_pastFbo[0] )
        glGenFramebuffers( 2, m_pastFbo );
    s.pastHead = ( s.pastHead + 1 ) % PastLayers;
    s.pastCount = std::min( s.pastCount + 1, static_cast<int>( PastLayers ) );
    s.pastTime = time;
    // Every level of the picture from the second on is a level of the kept one: nothing has to be made smaller anew.
    glBindFramebuffer( GL_READ_FRAMEBUFFER, m_pastFbo[0] );
    glBindFramebuffer( GL_DRAW_FRAMEBUFFER, m_pastFbo[1] );
    for ( int l = 0; l < Levels; ++l )
    {
        const int e = PastSize >> l;
        glFramebufferTexture2D( GL_READ_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, s.guest[0].tex, l + 1 );
        glFramebufferTextureLayer( GL_DRAW_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, s.past, l, s.pastHead );
        glBlitFramebuffer( 0, 0, e, e, 0, 0, e, e, GL_COLOR_BUFFER_BIT, GL_NEAREST );
    }
}

GLuint LiveChamber::pictureFor( unsigned int scene ) const
{
    for ( const SlotS &s : m_slot )
        if ( s.host == static_cast<int>( scene ) && ( s.world || s.guest[0].scene >= 0 ) && s.guest[0].drawn )
            return s.guest[0].tex;
    return 0;
}

GLuint LiveChamber::secondFor( unsigned int scene ) const
{
    for ( const SlotS &s : m_slot )
        if ( s.host == static_cast<int>( scene ) && s.two )
            return ( s.world || s.guest[1].scene >= 0 ) && s.guest[1].drawn ? s.guest[1].tex : 0;
    // (a world is the photo's, not the second one's)
    return std::any_of( std::begin( m_slot ), std::end( m_slot ), [scene]( const SlotS &s )
    { return s.world && s.host == static_cast<int>( scene ); } )
               ? 0
               : pictureFor( scene );
}

void LiveChamber::bindPast( int scene, float time ) const
{
    const SlotS *of = nullptr;
    for ( const SlotS &s : m_slot )
        if ( scene >= 0 && s.host == scene && s.guest[0].drawn && s.past && s.pastCount > 0 )
            of = &s;
    glActiveTexture( GL_TEXTURE0 + PastUnit );
    glBindTexture( GL_TEXTURE_2D_ARRAY, of ? of->past : 0 );
    glActiveTexture( GL_TEXTURE0 );
    EffectShader::M_PastAt[0] = of ? static_cast<float>( of->pastHead ) : 0.f;
    EffectShader::M_PastAt[1] = of ? std::clamp( ( time - of->pastTime ) / PastStep, 0.f, 1.f ) : 0.f;
    EffectShader::M_PastAt[2] = of ? static_cast<float>( of->pastCount ) : 0.f;
    EffectShader::M_PastAt[3] = PastStep;
}

bool LiveChamber::holds( unsigned int scene ) const
{
    const int i = static_cast<int>( scene );
    return std::any_of( std::begin( m_slot ), std::end( m_slot ), [i]( const SlotS &s )
    { return s.guest[0].scene == i || s.guest[1].scene == i; } );
}

bool LiveChamber::wantsSpectro( const std::vector<EffectShader *> &tex ) const
{
    for ( const SlotS &s : m_slot )
        for ( const GuestS &g : s.guest )
            if ( g.scene >= 0 && static_cast<size_t>( g.scene ) < tex.size() && tex[g.scene]->usesSpectro() )
                return true;
    return false;
}

int LiveChamber::unveils( unsigned int host ) const
{
    for ( const SlotS &s : m_slot )
        if ( s.host == static_cast<int>( host ) && s.out )
            return s.guest[0].scene;
    return -1;
}

void LiveChamber::reset()
{
    for ( SlotS &s : m_slot )
    {
        s.host = s.guest[0].scene = s.guest[1].scene = -1;
        s.guest[0].drawn = s.guest[1].drawn = s.out = s.world = false;
        s.pastCount = 0;
    }
    m_lately.clear();
}

void LiveChamber::release()
{
    for ( SlotS &s : m_slot )
    {
        for ( GuestS &g : s.guest )
        {
            if ( g.fbo )
                glDeleteFramebuffers( 1, &g.fbo );
            if ( g.tex )
                glDeleteTextures( 1, &g.tex );
            g.fbo = g.tex = 0;
            g.drawn = false;
            delete g.own;
            g.own = nullptr;
        }
        if ( s.past )
            glDeleteTextures( 1, &s.past );
        s.past = 0;
        s.pastCount = 0;
    }
    if ( m_pastFbo[0] )
        glDeleteFramebuffers( 2, m_pastFbo );
    m_pastFbo[0] = m_pastFbo[1] = 0;
    if ( m_solidFbo )
        glDeleteFramebuffers( 1, &m_solidFbo );
    if ( m_solidColor )
        glDeleteTextures( 1, &m_solidColor );
    if ( m_solidDepth )
        glDeleteTextures( 1, &m_solidDepth );
    m_solidFbo = m_solidColor = m_solidDepth = 0;
}
