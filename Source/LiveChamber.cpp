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
#include <unordered_set>

static const size_t MemoryLength = 12; ///< So many guests wait before one comes again.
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

bool LiveChamber::isHost( const char *frag )
{
    // The library's kaleidoscopes with the photo in the chamber.  Not here: those with an object of their own in it (a
    // ship, crystals, gas, beams), those that read its light as a landscape (KaleidoFiligree, whose threads would jump
    // with every lamp), and the first ones, which read the photo for its colours only.
    static const char *names[] = {
        "KaleidoBrilliant",
        "KaleidoCurvedWorlds",
        "KaleidoGeodesicGlide",
        "KaleidoGlassBeads",
        "KaleidoLongTube",
        "KaleidoMirrorTube",
        "KaleidoMirrorWell",
        "KaleidoPetalBloom",
        "KaleidoSectorBirth",
        "KaleidoShardChamber",
        "KaleidoSphereInterior",
        "KaleidoStarGlass",
        "KaleidoTaperedBall",
        "KaleidoTouchingCircles",
        "KaleidoTwinWheels",
        "KaleidoTwoWells",
        "KaleidoWithinKaleido",
    };
    if ( !frag )
        return false;
    const char  *base = baseOf( frag );
    const size_t len = strcspn( base, "." );
    return std::any_of( std::begin( names ), std::end( names ), [base, len]( const char *n )
    { return strlen( n ) == len && strncmp( n, base, len ) == 0; } );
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
                         const std::function<bool( unsigned int )> &suits, bool ( *loads )( EffectShader * ) )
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
    if ( roll() >= m_share )
        return -1;
    const auto fits = [&]( int i )
    {
        return i != host && !isHost( tex[i]->fragmentName() ) && fillsChamber( tex[i]->fragmentName() )
               && suits( static_cast<unsigned int>( i ) )
               && ( tex[i]->isCompiled() ? canEnter( tex[i] ) : loads( tex[i] ) );
    };
    // The scene that goes out goes into the mirrors.
    if ( other >= 0 && tex[other]->isCompiled() && fits( other ) && roll() < FollowShare )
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

void LiveChamber::plan( const std::vector<EffectShader *> &tex, unsigned int act, unsigned int next, bool fading,
                        const std::function<bool( unsigned int )> &suits, bool ( *loads )( EffectShader * ) )
{
    if ( act >= tex.size() || next >= tex.size() )
        return;
    // (the next scene is known a whole scene ahead; it may still be rolled anew: then its slot is free again)
    const int seen[2] = { static_cast<int>( act ), next != act ? static_cast<int>( next ) : -1 };
    for ( SlotS &s : m_slot )
    {
        if ( s.host < 0 || s.host == seen[0] || s.host == seen[1] )
            continue;
        const int guest = s.guest;
        s.host = s.guest = -1;
        s.drawn = s.out = false;
        // Nobody shows it any more: what the scheduler left undone while it ran in here (setKeepCallback()).
        if ( guest >= 0 && guest != seen[0] && guest != seen[1] && !holds( static_cast<unsigned int>( guest ) ) )
            tex[guest]->resetParameters();
    }
    if ( m_share <= 0.f && m_wish.empty() )
        return;
    for ( int k = 0; k < 2; ++k )
    {
        const int scene = seen[k];
        if ( scene < 0 || !isHost( tex[scene]->fragmentName() ) || m_slot[0].host == scene || m_slot[1].host == scene )
            continue;
        SlotS &s = m_slot[m_slot[0].host < 0 ? 0 : 1];
        s.host = scene;
        s.guest = choose( tex, scene, seen[1 - k], suits, loads );
        s.out = s.guest >= 0 && s.guest != seen[1 - k] && m_wish.empty() && roll() < UnveilShare;
        s.drawn = false;
        if ( s.guest < 0 )
            continue;
        if ( tex[s.guest]->meshWarmupPending() )
            tex[s.guest]->requestMeshWarmup();
        m_lately.push_back( s.guest );
        if ( m_lately.size() > MemoryLength )
            m_lately.erase( m_lately.begin() );
        fprintf( stderr, "CHAMBER %s holds %s%s\n", baseOf( tex[scene]->fragmentName() ),
                 baseOf( tex[s.guest]->fragmentName() ),
                 s.guest == seen[1 - k] ? " (it was on screen)" : ( s.out ? " (it comes out)" : "" ) );
    }
}

bool LiveChamber::ensurePicture( SlotS &s )
{
    if ( s.fbo )
        return true;
    GLint fbo = 0;
    glGetIntegerv( GL_FRAMEBUFFER_BINDING, &fbo );
    glGenTextures( 1, &s.tex );
    glBindTexture( GL_TEXTURE_2D, s.tex );
    // Eight bits, as a photo has: what the scene has above white ends there.
    glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA8, Size, Size, 0, GL_RGBA, GL_UNSIGNED_BYTE, nullptr );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_MIRRORED_REPEAT );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_MIRRORED_REPEAT );
    glGenFramebuffers( 1, &s.fbo );
    glBindFramebuffer( GL_FRAMEBUFFER, s.fbo );
    glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, s.tex, 0 );
    const bool ok = glCheckFramebufferStatus( GL_FRAMEBUFFER ) == GL_FRAMEBUFFER_COMPLETE;
    glBindFramebuffer( GL_FRAMEBUFFER, static_cast<GLuint>( fbo ) );
    if ( !ok )
    {
        glDeleteFramebuffers( 1, &s.fbo );
        glDeleteTextures( 1, &s.tex );
        s.fbo = s.tex = 0;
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

void LiveChamber::draw( const std::vector<EffectShader *> &tex, unsigned int act, unsigned int next, bool fading,
                        float time, float photos, const AudioFeatures &audio )
{
    for ( SlotS &s : m_slot )
    {
        if ( s.guest < 0 || static_cast<size_t>( s.guest ) >= tex.size() )
            continue;
        const bool shown = s.host == static_cast<int>( act ) || ( fading && s.host == static_cast<int>( next ) );
        // The model goes to the card as soon as it has arrived.  (An export waits for it in the scene's draw().)
        if ( !shown )
        {
            tex[s.guest]->finishMeshWarmup();
            continue;
        }
        if ( !s.drawn && !EngineClock::isVirtual() && tex[s.guest]->meshWarmupPending() )
        {
            fprintf( stderr, "CHAMBER the guest has no model yet: the photo\n" );
            s.guest = -1;
            s.out = false;
            continue;
        }
        glActiveTexture( GL_TEXTURE2 ); // (the photos on units 0 and 1 stay)
        GLint had = 0;
        glGetIntegerv( GL_TEXTURE_BINDING_2D, &had );
        if ( ensurePicture( s ) )
        {
            EffectShader *e = tex[s.guest];
            // On its way out of the mirrors it finds back to its own pace.
            const bool outside = s.guest == static_cast<int>( act )
                                 || ( fading && s.guest == static_cast<int>( next ) );
            const bool leaves = outside && s.host == static_cast<int>( act );
            e->setPace( leaves ? 1.f : Pace, !s.drawn && !outside );
            const bool solid = e->is3D() && ensureSolid();
            glBindFramebuffer( GL_FRAMEBUFFER, solid ? m_solidFbo : s.fbo );
            glViewport( 0, 0, Size, Size );
            glDisable( GL_DEPTH_TEST );
            glDisable( GL_BLEND );
            if ( solid )
                glEnable( GL_MULTISAMPLE );
            e->drawSized( Size, Size, time, photos, audio );
            if ( solid )
            {
                glBindFramebuffer( GL_READ_FRAMEBUFFER, m_solidFbo );
                glBindFramebuffer( GL_DRAW_FRAMEBUFFER, s.fbo );
                glBlitFramebuffer( 0, 0, Size, Size, 0, 0, Size, Size, GL_COLOR_BUFFER_BIT, GL_NEAREST );
            }
            glActiveTexture( GL_TEXTURE2 );
            glBindTexture( GL_TEXTURE_2D, s.tex );
            glGenerateMipmap( GL_TEXTURE_2D );
            s.drawn = true;
        }
        glActiveTexture( GL_TEXTURE2 );
        glBindTexture( GL_TEXTURE_2D, static_cast<GLuint>( had ) );
        glActiveTexture( GL_TEXTURE0 );
    }
}

GLuint LiveChamber::pictureFor( unsigned int scene ) const
{
    for ( const SlotS &s : m_slot )
        if ( s.host == static_cast<int>( scene ) && s.guest >= 0 && s.drawn )
            return s.tex;
    return 0;
}

bool LiveChamber::holds( unsigned int scene ) const
{
    return m_slot[0].guest == static_cast<int>( scene ) || m_slot[1].guest == static_cast<int>( scene );
}

bool LiveChamber::wantsSpectro( const std::vector<EffectShader *> &tex ) const
{
    return std::any_of( std::begin( m_slot ), std::end( m_slot ), [&tex]( const SlotS &s )
    { return s.guest >= 0 && static_cast<size_t>( s.guest ) < tex.size() && tex[s.guest]->usesSpectro(); } );
}

int LiveChamber::unveils( unsigned int host ) const
{
    for ( const SlotS &s : m_slot )
        if ( s.host == static_cast<int>( host ) && s.out )
            return s.guest;
    return -1;
}

void LiveChamber::reset()
{
    for ( SlotS &s : m_slot )
    {
        s.host = s.guest = -1;
        s.drawn = s.out = false;
    }
    m_lately.clear();
}

void LiveChamber::release()
{
    for ( SlotS &s : m_slot )
    {
        if ( s.fbo )
            glDeleteFramebuffers( 1, &s.fbo );
        if ( s.tex )
            glDeleteTextures( 1, &s.tex );
        s.fbo = s.tex = 0;
        s.drawn = false;
    }
    if ( m_solidFbo )
        glDeleteFramebuffers( 1, &m_solidFbo );
    if ( m_solidColor )
        glDeleteTextures( 1, &m_solidColor );
    if ( m_solidDepth )
        glDeleteTextures( 1, &m_solidDepth );
    m_solidFbo = m_solidColor = m_solidDepth = 0;
}
