//---------------------------------------------------------------------------
//                              ChainPasses
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The chain laboratories of EffectShader: the chain drawn as one small pass per transform, for the flat
 *  labs and for the three planes of the 3D labs.
 *
 *  @author René Weller
 */

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <map>
#include <set>
#include <string>
#include <vector>

#include "ChainWalk.h"
#include "EffectShader.h"
#include "ShaderForge.h"
#include "coreclock.h"
#include "shader_setup.h"

namespace
{
std::set<EffectShader *> s_chainHolders; ///< Labs holding chain textures (retireIdleChains)
}

void EffectShader::freeChainTextures()
{
    s_chainHolders.erase( this );
    freeTargets();
    WorldTrial &t = m_trial;
    swapTargets( t.targets );
    freeTargets();
    swapTargets( t.targets );
    t.tiny.release();
    t.job = WorldTrial::JobE::NONE; // its looks went with the buffer
}

void EffectShader::swapTargets( ChainTargets &t )
{
    std::swap( m_cpTex, t.cpTex );
    std::swap( m_cpFbo, t.cpFbo );
    std::swap( m_piTex, t.piTex );
    std::swap( m_piFbo, t.piFbo );
    std::swap( m_pvTex, t.pvTex );
    std::swap( m_pvFbo, t.pvFbo );
    std::swap( m_tbTex, t.tbTex );
    std::swap( m_tbFbo, t.tbFbo );
    std::swap( m_cpW, t.cpW );
    std::swap( m_cpH, t.cpH );
    std::swap( m_pvW, t.pvW );
    std::swap( m_pvH, t.pvH );
    std::swap( m_cpLast, t.last );
    std::swap( m_cpAct, t.act );
    std::swap( m_cpLastAt, t.lastAt );
    std::swap( m_gbTex, t.gbTex );
    std::swap( m_gbFbo, t.gbFbo );
    std::swap( m_stTex, t.stTex );
    std::swap( m_stFbo, t.stFbo );
    std::swap( m_cpLast3, t.last3 );
    std::swap( m_geomHide, t.hide );
    std::swap( m_geomHideT, t.hideT );
}

void EffectShader::freeTargets()
{
    const int n = m_chain3D ? 8 : 5;
    if ( m_cpTex[0] )
    {
        glDeleteTextures( n, m_cpTex );
        glDeleteFramebuffers( n, m_cpFbo );
    }
    if ( m_gbTex[0] )
    {
        glDeleteTextures( 2, m_gbTex );
        glDeleteFramebuffers( 1, &m_gbFbo );
    }
    if ( m_stTex )
    {
        glDeleteTextures( 1, &m_stTex );
        glDeleteFramebuffers( 1, &m_stFbo );
    }
    for ( int i = 0; i < 3; ++i )
    {
        if ( m_piTex[i] )
        {
            glDeleteTextures( 1, &m_piTex[i] );
            glDeleteFramebuffers( 1, &m_piFbo[i] );
        }
        m_piTex[i] = m_piFbo[i] = 0;
        m_cpLast3[i] = -1;
    }
    for ( int i = 0; i < 2; ++i )
    {
        if ( m_pvTex[i] )
        {
            glDeleteTextures( 1, &m_pvTex[i] );
            glDeleteFramebuffers( 1, &m_pvFbo[i] );
        }
        m_pvTex[i] = m_pvFbo[i] = 0;
        m_cpLast[i] = -1;
    }
    m_pvW = m_pvH = 0;
    for ( int i = 0; i < 8; ++i )
    {
        m_cpTex[i] = 0;
        m_cpFbo[i] = 0;
    }
    if ( m_tbTex )
    {
        glDeleteTextures( 1, &m_tbTex );
        glDeleteFramebuffers( 1, &m_tbFbo );
    }
    m_tbTex = m_tbFbo = 0;
    m_gbTex[0] = m_gbTex[1] = 0;
    m_gbFbo = 0;
    m_stTex = 0;
    m_stFbo = 0;
    m_cpW = m_cpH = 0;
}

void EffectShader::retireIdleChains()
{
    // A lab keeps its coordinate textures between frames (75-525 MB at
    // 2880x1620); a preset with four labs held them all for its whole life.
    // The textures of a lab not run for 25 s go (as ComputeFX::retireIdle).
    m_chainUsed = EngineClock::now();
    s_chainHolders.insert( this );
    retireIdleChainTextures();
}

void EffectShader::retireIdleChainTextures()
{
    const auto now = EngineClock::now();
    for ( auto it = s_chainHolders.begin(); it != s_chainHolders.end(); )
    {
        EffectShader *e = *it++;
        if ( now - e->m_chainUsed > std::chrono::seconds( 25 ) )
            e->freeChainTextures(); // erases e: the iterator has moved on
    }
}

// ---- Chain runner ----------------------------------------------------------
extern GLuint fullscreenVAO();
namespace
{
/** One pass shader of the chain runner: its program and the locations of its uniforms. */
struct PassProg
{
    GLuint prog = 0; ///< The linked program.
    /** @name Uniform locations
     *  @{ */
    /** Location of one uniform in prog (passProg() names the uniform of each); -1 where the shader lacks it. */
    GLint texIn = -1, texB = -1, firstPass = -1, subV = -1, mixF = -1, chainOff = -1, bakeSize = -1, texStart = -1,
          useStart = -1, res = -1, sceneTime = -1, adv = -1, phase = -1, spread = -1, speed = -1, tilt = -1, swell = -1,
          scale = -1, tiltA = -1, walkHost = -1, pieceW = -1, rawIn = -1, flightW = -1, tubeW = -1, hallW = -1,
          parts0 = -1, parts1 = -1, partsW = -1;
    /** @} */
};
/**  Whether a pass writes the chain's start as it is, unmirrored.  Every pass mirrors the coordinate it takes over into
 * the photo, except the first: that one reads the start itself, which reaches beyond the photo.  Without this, the
 * first stage read a mirrored start as soon as something faded in before it, and the picture jumped in the fade's first
 * or last frame (the 3D labs, 23.12.2026).
 *
 * @param file  The pass's shader file. (in)
 * @param in    The texture it reads, -1: the start. (in)
 * @param inB   The second texture of a mix, else -1. (in)
 * @param raw   Which textures hold an unmirrored start. (in)
 *
 * @return
 *   True for the identity of a start and for every mix (which has mirrored what was to be mirrored).
 **/
bool startsRaw( const std::string &file, int in, int inB, const bool *raw )
{
    static const std::string Id = "\\Id.frag";
    const bool id = file.size() > Id.size() && file.compare( file.size() - Id.size(), Id.size(), Id ) == 0;
    return inB >= 0 || ( id && ( in < 0 || raw[in] ) );
}
std::map<std::string, PassProg> s_passProgs;            ///< pass shader file -> program and locations
std::vector<std::string>        s_passWarm;             ///< pass files still to build in the background
bool                            s_passWarmInit = false; ///< Whether s_passWarm was filled (once per session)

/**  The file of one pass shader.
 *
 * @param stage   Walk stage, 'A' to 'D', or 'P' for the pieces. (in)
 * @param branch  Branch of that stage. (in)
 *
 * @return
 *   The path, Engine/ChainPass/A3.frag for stage 'A', branch 3 (relative to the run directory, Windows separators).
 **/
std::string passFile( char stage, int branch )
{
    char b[64];
    snprintf( b, sizeof b, "..\\Engine\\ChainPass\\%c%d.frag", stage, branch );
    return b;
}

/**  The program and uniform locations of a pass shader, looked up once and then cached in s_passProgs.
 *
 * @param file  Path of the pass shader. (in)
 *
 * @return
 *   The cached entry.
 *
 * The program comes from setShaders(), a cache hit once warmPasses() had it built in the background.
 *
 * @sideeffects
 *   Changes s_passProgs.
 **/
const PassProg &passProg( const std::string &file )
{
    auto it = s_passProgs.find( file );
    if ( it != s_passProgs.end() )
        return it->second;
    PassProg p;
    p.prog = setShaders( nullptr, file.c_str() ); // a cache hit once the background build is done
    p.texIn = glGetUniformLocation( p.prog, "texIn" );
    p.texB = glGetUniformLocation( p.prog, "texB" );
    p.firstPass = glGetUniformLocation( p.prog, "firstPass" );
    p.rawIn = glGetUniformLocation( p.prog, "rawIn" );
    p.subV = glGetUniformLocation( p.prog, "subV" );
    p.mixF = glGetUniformLocation( p.prog, "mixF" );
    p.chainOff = glGetUniformLocation( p.prog, "chainOff" );
    p.bakeSize = glGetUniformLocation( p.prog, "bakeSize" );
    p.texStart = glGetUniformLocation( p.prog, "texStart" );
    p.useStart = glGetUniformLocation( p.prog, "useStart" );
    p.res = glGetUniformLocation( p.prog, "resolution" );
    p.sceneTime = glGetUniformLocation( p.prog, "sceneTime" );
    p.adv = glGetUniformLocation( p.prog, "audioAdvance" );
    p.phase = glGetUniformLocation( p.prog, "audioPhase" );
    p.spread = glGetUniformLocation( p.prog, "audioSpread" );
    p.speed = glGetUniformLocation( p.prog, "speedP" );
    p.tilt = glGetUniformLocation( p.prog, "tiltP" ); // the time tilt (chainTiltZ), 0 in labs without it
    p.swell = glGetUniformLocation( p.prog, "audioSwell" );
    p.scale = glGetUniformLocation( p.prog, "passScale" ); // the pass grid relative to the frame
    p.tiltA = glGetUniformLocation( p.prog, "tiltA" );     // the tilt's direction while walking
    p.walkHost = glGetUniformLocation( p.prog, "walkHost" );
    p.pieceW = glGetUniformLocation( p.prog, "pieceW" );   // the seeds of the pieces (stage P)
    p.flightW = glGetUniformLocation( p.prog, "flightW" ); // a tunnel among the flat worlds (Tube.frag)
    p.tubeW = glGetUniformLocation( p.prog, "tubeW" );
    p.hallW = glGetUniformLocation( p.prog, "hallW" );
    p.parts0 = glGetUniformLocation( p.prog, "texParts0" ); // the photo's parts (the pieces of the group motif)
    p.parts1 = glGetUniformLocation( p.prog, "texParts1" );
    p.partsW = glGetUniformLocation( p.prog, "partsW" );
    return s_passProgs[file] = p;
}
/**  Hands a pass the parts of the two photos (EffectShader::M_PhotoPartsTex), if it cuts along them.
 *
 * @param p      The pass; its program is bound. (in)
 * @param share  The share of the photo in tex0, 0..1. (in)
 *
 * @sideeffects
 *   Binds texture units 50 and 51.
 **/
void bindParts( const PassProg &p, float share )
{
    if ( p.partsW < 0 )
        return;
    const GLuint a = EffectShader::M_PhotoPartsTex[0], b = EffectShader::M_PhotoPartsTex[1];
    glActiveTexture( GL_TEXTURE0 + 50 );
    glBindTexture( GL_TEXTURE_2D, a ? a : glcoreDummyTex2D() );
    glActiveTexture( GL_TEXTURE0 + 51 );
    glBindTexture( GL_TEXTURE_2D, b ? b : glcoreDummyTex2D() );
    if ( p.parts0 >= 0 )
        glUniform1i( p.parts0, 50 );
    if ( p.parts1 >= 0 )
        glUniform1i( p.parts1, 51 );
    glUniform3f( p.partsW, a ? 1.f : 0.f, b ? 1.f : 0.f, std::clamp( share, 0.f, 1.f ) );
}
/**  The middle of a tunnel among the flat worlds (axisAt() in Tools/scenegen/flight_lib.glsl).
 *
 * @param z     The place along the way. (in)
 * @param s     The seed of the way. (in)
 * @param x     Its sideways place. (out)
 * @param y     Its height. (out)
 **/
void tubeAxis( float z, float s, float &x, float &y )
{
    x = 0.8f * sinf( z * 0.11f + 1.7f * s ) + 0.22f * sinf( z * 0.27f + 2.9f * s );
    y = 0.62f * sinf( z * 0.087f + 0.6f + 2.3f * s ) + 0.18f * cosf( z * 0.21f + s );
}
/**  Pass shaders built in the background a few at a time, once per session (every chain runner lab, each frame).
 *
 * @param ord     The lab's stage orders ("// @chainord"); their branches are the passes to build. (in,out)
 * @param with3D  Whether the 3D passes are wanted as well. (in)
 *
 * @sideeffects
 *   Changes s_passWarmInit.
 **/
void warmPasses( std::map<std::string, std::vector<int>> &ord, bool with3D )
{
    static const char Stage[4] = { 'A', 'B', 'C', 'D' };
    if ( !s_passWarmInit )
    {
        s_passWarmInit = true;
        for ( int s = 0; s < 4; ++s )
            for ( int b : ord[kWalkKnob[s]] )
                s_passWarm.push_back( passFile( Stage[s], b ) );
        s_passWarm.push_back( "..\\Engine\\ChainPass\\Id.frag" );
        s_passWarm.push_back( "..\\Engine\\ChainPass\\Mix.frag" );
        s_passWarm.push_back( "..\\Engine\\ChainPass\\Fallback.frag" );
    }
    static bool pieces_done = false;
    if ( !pieces_done && ord.count( kWalkKnob[PieceStage] ) )
    {
        pieces_done = true;
        for ( int b : ord[kWalkKnob[PieceStage]] )
            if ( b > 0 )
                s_passWarm.push_back( passFile( 'P', b ) );
        s_passWarm.push_back( "..\\Engine\\ChainPass\\Tube.frag" );
        s_passWarm.push_back( "..\\Engine\\ChainPass\\Rest.frag" );
    }
    static bool with_3d_done = false;
    if ( with3D && !with_3d_done )
    {
        with_3d_done = true;
        s_passWarm.push_back( "..\\Engine\\ChainPass\\Start3D.frag" ); // popped from the back: first
    }
    // A trickle, not a flood: collecting a finished build still blocks 5-15 ms
    // on NVIDIA (shaderPrebuildPoll), and 120 at once held the lab's first
    // seconds at 17-90 fps.  One every 150 ms costs one slightly long frame in
    // twenty; a class the walk needs before its turn is built on use.
    static auto last_start = std::chrono::steady_clock::time_point();
    const auto  now = std::chrono::steady_clock::now();
    if ( shaderPrebuildPoll() == 0 && !s_passWarm.empty() && now - last_start > std::chrono::milliseconds( 150 ) )
    {
        last_start = now;
        const std::string w = s_passWarm.back();
        s_passWarm.pop_back();
        if ( !shaderPrebuildStart( w.c_str() ) )
            s_passWarm.clear(); // no background compile: build on use
    }
}
/**  Hermite smoothstep from 0 to 1.
 *
 * @param x  The input; clamped to [0, 1] first. (in)
 *
 * @return
 *   3x^2 - 2x^3 of the clamped input.
 **/
float smooth01( float x )
{
    x = x < 0.f ? 0.f : ( x > 1.f ? 1.f : x );
    return x * x * ( 3.f - 2.f * x );
}
} // namespace

void EffectShader::runChainPasses( const AudioFeatures &f )
{
    static const char Stage[4] = { 'A', 'B', 'C', 'D' };
    static const int  Weak[4] = { 0, 2, 1, 2 }; // positions up to which a class barely changes the photo (gIdW in the
                                                // shader)
    parseChainSource();
    for ( int s = 0; s < 4; ++s )
        if ( m_chainOrd.find( kWalkKnob[s] ) == m_chainOrd.end() )
            return;
    const bool fixed_order = m_permCodes.size() != 24; // a lab without an order knob: A -> B -> C -> D

    warmPasses( m_chainOrd, false );
    retireIdleChains();

    // GL state this function changes, restored at the end.
    GLint vp[4], draw_fb = 0, read_fb = 0, active_tex = 0, vao = 0;
    glGetIntegerv( GL_VIEWPORT, vp );
    glGetIntegerv( 0x8CA6 /* GL_DRAW_FRAMEBUFFER_BINDING */, &draw_fb );
    glGetIntegerv( 0x8CAA /* GL_READ_FRAMEBUFFER_BINDING */, &read_fb );
    glGetIntegerv( 0x84E0 /* GL_ACTIVE_TEXTURE */, &active_tex );
    glActiveTexture( GL_TEXTURE0 + 41 ); // textures made here are bound on a pass's own unit, not over the photo's
    glGetIntegerv( 0x85B5 /* GL_VERTEX_ARRAY_BINDING */, &vao );
    const GLboolean blend = glIsEnabled( GL_BLEND ), depth = glIsEnabled( GL_DEPTH_TEST ),
                    scissor = glIsEnabled( GL_SCISSOR_TEST );

    // A coarser chain (chainScale < 1): the passes on a smaller grid, the last pass reads it bilinearly.
    // A finer one (2) while a class that sparkles is on screen: the last pass averages four photo samples
    // per pixel.  It switches with the walk's fades (on as one heads for such a class, off once none is shown).
    static const bool SsEnv = !( getenv( "KALEIDO_CHAIN_SS" ) && atoi( getenv( "KALEIDO_CHAIN_SS" ) ) == 0 );
    const bool        ss = m_chainBake <= 0 && M_ChainSS && SsEnv && M_ChainScale >= 0.999f && chainWantsSS();
    const float       cs = m_chainBake > 0 ? 1.f
                           : ss ? 2.f
                                : ( M_ChainScale < 0.5f ? 0.5f : ( M_ChainScale > 1.f ? 1.f : M_ChainScale ) );
    const int         W = m_chainBake > 0 ? m_chainBake : ( vp[2] > 0 ? static_cast<int>( ceilf( vp[2] * cs ) ) : 1 );
    const int         H = m_chainBake > 0 ? m_chainBake : ( vp[3] > 0 ? static_cast<int>( ceilf( vp[3] * cs ) ) : 1 );
    // The acts' last pass wants to know how fast a world's coordinate moves (acCalmLod()): last frame's is kept on a
    // quarter of the picture's grid before the passes overwrite it.  When the coming world has taken over it is the
    // shown one.
    const bool two = m_walk.acts && m_walk.phase != 0;
    if ( m_walk.acts && m_chainBake <= 0 )
    {
        const int w4 = std::max( vp[2] / 4, 1 ), h4 = std::max( vp[3] / 4, 1 );
        if ( w4 != m_pvW || h4 != m_pvH )
        {
            for ( int i = 0; i < 2; ++i )
            {
                if ( !m_pvTex[i] )
                {
                    glGenTextures( 1, &m_pvTex[i] );
                    glGenFramebuffers( 1, &m_pvFbo[i] );
                }
                glBindTexture( GL_TEXTURE_2D, m_pvTex[i] );
                glTexImage2D( GL_TEXTURE_2D, 0, GL_RG32F, w4, h4, 0, GL_RG, GL_FLOAT, nullptr );
                glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST );
                glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST );
                glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
                glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
                glBindFramebuffer( GL_FRAMEBUFFER, m_pvFbo[i] );
                glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_pvTex[i], 0 );
            }
            m_pvW = w4;
            m_pvH = h4;
        }
        // (An act may end and the next begin in the same frame: then there is no frame with one world between them.)
        if ( ( !two || m_walk.actN != m_cpAct ) && m_cpLast[1] >= 0 )
        {
            m_cpLast[0] = m_cpLast[1];
            m_cpLast[1] = -1;
        }
        m_cpAct = m_walk.actN;
        for ( int i = 0; i < 2 && m_cpTex[0]; ++i )
            if ( m_cpLast[i] >= 0 )
            {
                glBindFramebuffer( GL_READ_FRAMEBUFFER, m_cpFbo[m_cpLast[i]] );
                glBindFramebuffer( GL_DRAW_FRAMEBUFFER, m_pvFbo[i] );
                glBlitFramebuffer( 0, 0, m_cpW, m_cpH, 0, 0, w4, h4, GL_COLOR_BUFFER_BIT, GL_NEAREST );
            }
    }
    const double clock_s = std::chrono::duration<double>( EngineClock::now().time_since_epoch() ).count();
    const float  since = static_cast<float>( clock_s - m_cpLastAt );
    const float  rate = m_walk.acts && since > 1e-4f && since < 0.25f ? 1.f / since : 0.f;
    const float  prev_w[2] = { m_cpLast[0] >= 0 ? rate : 0.f, two && m_cpLast[1] >= 0 ? rate : 0.f };
    m_cpLastAt = clock_s;
    if ( W != m_cpW || H != m_cpH || !m_cpTex[0] )
    {
        if ( m_cpTex[0] )
        {
            glDeleteTextures( 5, m_cpTex );
            glDeleteFramebuffers( 5, m_cpFbo );
        }
        if ( m_tbTex )
        {
            glDeleteTextures( 1, &m_tbTex );
            glDeleteFramebuffers( 1, &m_tbFbo );
            m_tbTex = m_tbFbo = 0;
        }
        for ( int i = 0; i < 3; ++i )
            if ( m_piTex[i] )
            {
                glDeleteTextures( 1, &m_piTex[i] );
                glDeleteFramebuffers( 1, &m_piFbo[i] );
                m_piTex[i] = m_piFbo[i] = 0;
            }
        glGenTextures( 5, m_cpTex );
        glGenFramebuffers( 5, m_cpFbo );
        for ( int i = 0; i < 5; ++i )
        {
            glBindTexture( GL_TEXTURE_2D, m_cpTex[i] );
            glTexImage2D( GL_TEXTURE_2D, 0, GL_RG32F, W, H, 0, GL_RG, GL_FLOAT, nullptr );
            // baked: read bilinearly at any point of the mirrored square (passes use texelFetch)
            const GLint filt = m_chainBake > 0 ? GL_LINEAR : GL_NEAREST;
            const GLint wrap = m_chainBake > 0 ? 0x8370 /* GL_MIRRORED_REPEAT */ : GL_CLAMP_TO_EDGE;
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, filt );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, filt );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, wrap );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, wrap );
            glBindFramebuffer( GL_FRAMEBUFFER, m_cpFbo[i] );
            glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_cpTex[i], 0 );
        }
        m_cpW = W;
        m_cpH = H;
    }
    glDisable( GL_BLEND );
    glDisable( GL_DEPTH_TEST );
    glDisable( GL_SCISSOR_TEST );
    glViewport( 0, 0, W, H );
    glBindVertexArray( fullscreenVAO() );

    float speed_p = 0.5f, tilt_p = 0.f;
    for ( const Uniform *u : m_uniforms )
    {
        if ( u->getName() == "speedP" )
            speed_p = u->snapshotValue();
        if ( u->getName() == "tiltP" )
            tilt_p = u->snapshotValue();
    }

    // Whether a world takes the photo apart (stage P), and whether it is a tunnel.
    auto has_pieces = [&]( const ChainWorld &wd )
    {
        const auto o = m_chainOrd.find( kWalkKnob[PieceStage] );
        return o != m_chainOrd.end() && !o->second.empty()
               && classPos( wd.x0[PieceStage], static_cast<int>( o->second.size() ) ) > 0;
    };
    auto is_tunnel = [&]( const ChainWorld &wd )
    { return m_walk.acts && m_chainBake <= 0 && wd.kind == TunnelKind; };
    // The flight through a tunnel follows the scene's clock, a little faster with the music's flow.
    const float       way = ( 0.22f + 0.4f * std::clamp( speed_p, 0.f, 1.f ) ) * m_lastSceneTime
                            + 1.3f * ( f.audioAdvance - m_advanceAtReset );
    const ChainWorld *tube = nullptr;    // the tunnel being drawn
    GLuint            start_tex = 0;     // where the chain starts per pixel (0: on the screen)
    GLuint            target = 0;        // the framebuffer of the next pass (0: the coordinate texture's own)
    const float      *piece_w = nullptr; // the seeds of the world being drawn
    bool              raw[8] = {};       // which coordinate textures hold an unmirrored start (startsRaw())
    // One pass: `file` reads texture `in` (-1: start from the screen) [and `inB`], writes `out`.
    auto pass = [&]( const std::string &file, int in, int inB, int out, float subV, float mixF )
    {
        const PassProg &p = passProg( file );
        if ( !p.prog )
            return;
        glBindFramebuffer( GL_FRAMEBUFFER, target ? target : m_cpFbo[out] );
        glUseProgram( p.prog );
        if ( p.pieceW >= 0 && piece_w )
            glUniform4f( p.pieceW, piece_w[0], piece_w[1], piece_w[2], piece_w[3] );
        bindParts( p, m_lastInterp );
        if ( p.flightW >= 0 && tube ) // Tube.frag's own three
            glUniform4f( p.flightW, way, tube->tubeSeed, tube->farLight, has_pieces( *tube ) ? 1.f : 0.f );
        if ( p.tubeW >= 0 && tube )
            glUniform4f( p.tubeW, tube->tube[0], tube->tube[1], tube->tube[2], tube->tube[3] );
        if ( p.hallW >= 0 && tube )
            glUniform2f( p.hallW, tube->hall[0], tube->hall[1] );
        glActiveTexture( GL_TEXTURE0 + 41 );
        glBindTexture( GL_TEXTURE_2D, in >= 0 ? m_cpTex[in] : glcoreDummyTex2D() );
        glActiveTexture( GL_TEXTURE0 + 42 );
        glBindTexture( GL_TEXTURE_2D, inB >= 0 ? m_cpTex[inB] : glcoreDummyTex2D() );
        // The pass programs are shared with the 3D labs (s_passProgs), and a program keeps its uniforms: the 3D lab
        // starts its first pass from its own start texture (useStart 1, unit 47) and left that switch on.  A flat lab
        // whose first stage then used the same pass read the 3D lab's stale start texture instead of the screen --
        // an empty, flickering picture (ChainLabTunnel after ChainLab3D, the jump screening of the labs,
        // 02.12.2026).  Every pass sets every switch it reads.
        glActiveTexture( GL_TEXTURE0 + 47 );
        glBindTexture( GL_TEXTURE_2D, start_tex ? start_tex : glcoreDummyTex2D() );
        if ( p.texIn >= 0 )
            glUniform1i( p.texIn, 41 );
        if ( p.texB >= 0 )
            glUniform1i( p.texB, 42 );
        if ( p.texStart >= 0 )
            glUniform1i( p.texStart, 47 );
        if ( p.useStart >= 0 )
            glUniform1i( p.useStart, start_tex ? 1 : 0 );
        if ( p.firstPass >= 0 )
            glUniform1i( p.firstPass, in < 0 ? 1 : 0 );
        if ( p.rawIn >= 0 )
            glUniform1i( p.rawIn, ( in >= 0 && raw[in] ? 1 : 0 ) | ( inB >= 0 && raw[inB] ? 2 : 0 ) );
        raw[out] = startsRaw( file, in, inB, raw );
        if ( p.subV >= 0 )
            glUniform1f( p.subV, subV );
        if ( p.mixF >= 0 )
            glUniform1f( p.mixF, mixF );
        if ( p.chainOff >= 0 )
            glUniform2f( p.chainOff, m_chainBake > 0 ? 0.f : static_cast<float>( vp[0] ),
                         m_chainBake > 0 ? 0.f : static_cast<float>( vp[1] ) );
        if ( p.bakeSize >= 0 )
            glUniform1f( p.bakeSize, static_cast<float>( m_chainBake ) );
        if ( p.res >= 0 )
            glUniform2f( p.res, static_cast<float>( m_width ), static_cast<float>( m_height ) );
        if ( p.sceneTime >= 0 )
            glUniform1f( p.sceneTime, m_lastSceneTime );
        if ( p.adv >= 0 )
            glUniform1f( p.adv, f.audioAdvance );
        if ( p.phase >= 0 )
            glUniform1f( p.phase, f.audioRotPhase );
        if ( p.spread >= 0 )
            glUniform1f( p.spread, f.spectralSpread );
        if ( p.speed >= 0 )
            glUniform1f( p.speed, speed_p );
        if ( p.tilt >= 0 )
            glUniform1f( p.tilt, tilt_p );
        if ( p.swell >= 0 )
            glUniform1f( p.swell, f.swell );
        if ( p.scale >= 0 )
            glUniform1f( p.scale, cs );
        if ( p.tiltA >= 0 )
            glUniform1f( p.tiltA, m_walk.tiltA );
        if ( p.walkHost >= 0 )
            glUniform1f( p.walkHost, m_walk.active ? 1.f : 0.f );
        glDrawArrays( GL_TRIANGLES, 0, 3 );
    };
    unsigned busy = 0; // textures holding a result still needed
    auto     free_tex = [&]( unsigned also )
    { for( int i = 0; i < 5; ++i ) if( !( ( busy | also ) & ( 1u << i ) ) ) return i; return 0; };

    // The chain of world wd in one order, from texture `start` (-1: the screen, else its pieces); returns the texture
    // holding its coordinate.
    auto run_order = [&]( const ChainWorld &wd, int start, int code ) -> int
    {
        int cur = start;
        for ( int pos = 0; pos < 4; ++pos )
        {
            const int               s = ( code >> ( 2 * pos ) ) & 3;
            const std::vector<int> &ord = m_chainOrd[kWalkKnob[s]];
            const int               n = static_cast<int>( ord.size() );
            const float             x0 = wd.x0[s], x1 = wd.x1[s];
            const int               p0 = classPos( x0, n );
            const float v0 = ( x0 < 0.f ? 0.f : ( x0 > 0.9999f ? 0.9999f : x0 ) ) * n - static_cast<float>( p0 );
            const bool              fade = m_walk.active && wd.fading[s] && wd.f[s] > 0.f;
            const unsigned          keep = cur >= 0 ? ( 1u << cur ) : 0u;
            if ( !fade )
            {
                if ( p0 == 0 )
                    continue; // 'none': the next pass mirrors its input itself
                const int out = free_tex( keep );
                pass( passFile( Stage[s], ord[p0] ), cur, -1, out, v0, 0.f );
                cur = out;
                continue;
            }
            const int   p1 = classPos( x1, n );
            const float v1 = ( x1 < 0.f ? 0.f : ( x1 > 0.9999f ? 0.9999f : x1 ) ) * n - static_cast<float>( p1 );
            const int   ta = free_tex( keep );
            pass( p0 == 0 ? std::string( "..\\Engine\\ChainPass\\Id.frag" ) : passFile( Stage[s], ord[p0] ), cur, -1,
                  ta, v0, 0.f );
            const int tb = free_tex( keep | ( 1u << ta ) );
            pass( p1 == 0 ? std::string( "..\\Engine\\ChainPass\\Id.frag" ) : passFile( Stage[s], ord[p1] ), cur, -1,
                  tb, v1, 0.f );
            const int out = free_tex( ( 1u << ta ) | ( 1u << tb ) );
            pass( "..\\Engine\\ChainPass\\Mix.frag", ta, tb, out, 0.f, smooth01( wd.f[s] ) );
            cur = out;
        }
        if ( cur < 0 ) // every stage 'none'
        {
            cur = free_tex( 0 );
            pass( "..\\Engine\\ChainPass\\Id.frag", -1, -1, cur, 0.f, 0.f );
        }
        return cur;
    };

    auto order_code = [&]( float x )
    { return fixed_order ? 228 : m_permCodes[classPos( x, 24 )]; }; // 228: A, B, C, D
    // One world: its pieces (into slot 0 or 1 of the piece textures), its chain, its order fade, and the lattice where
    // the chain is too weak to carry a picture.  Returns the texture holding its coordinate.
    auto run_world = [&]( const ChainWorld &wd, int slot ) -> int
    {
        const unsigned kept = busy;
        int            start = -1;
        const GLenum   both[2] = { GL_COLOR_ATTACHMENT0, GL_COLOR_ATTACHMENT1 };
        if ( ( has_pieces( wd ) || is_tunnel( wd ) ) && !m_piTex[slot] )
        {
            glGenTextures( 1, &m_piTex[slot] );
            glGenFramebuffers( 1, &m_piFbo[slot] );
            glActiveTexture( GL_TEXTURE0 + 41 );
            glBindTexture( GL_TEXTURE_2D, m_piTex[slot] );
            glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA16F, W, H, 0, GL_RGBA, GL_FLOAT, nullptr );
            const GLint filt = m_chainBake > 0 ? GL_LINEAR : GL_NEAREST; // as the coordinates' textures
            const GLint wrap = m_chainBake > 0 ? 0x8370 /* GL_MIRRORED_REPEAT */ : GL_CLAMP_TO_EDGE;
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, filt );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, filt );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, wrap );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, wrap );
        }
        if ( is_tunnel( wd ) )
        {
            // The place on the tunnel's wall behind every pixel: there the pieces and the chain begin.
            if ( !m_tbTex )
            {
                glGenTextures( 1, &m_tbTex );
                glGenFramebuffers( 1, &m_tbFbo );
                glActiveTexture( GL_TEXTURE0 + 41 );
                glBindTexture( GL_TEXTURE_2D, m_tbTex );
                glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA32F, W, H, 0, GL_RGBA, GL_FLOAT, nullptr );
                glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST );
                glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST );
            }
            glBindFramebuffer( GL_FRAMEBUFFER, m_tbFbo );
            glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_tbTex, 0 );
            glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT1, GL_TEXTURE_2D, m_piTex[slot], 0 );
            glDrawBuffers( 2, both );
            target = m_tbFbo;
            tube = &wd;
            pass( "..\\Engine\\ChainPass\\Tube.frag", -1, -1, 7, 0.f, 0.f );
            tube = nullptr;
            target = 0;
            start_tex = m_tbTex;
        }
        if ( has_pieces( wd ) )
        {
            const std::vector<int> &ord = m_chainOrd[kWalkKnob[PieceStage]];
            const int               n = static_cast<int>( ord.size() ), k = classPos( wd.x0[PieceStage], n );
            start = free_tex( 0u );
            glBindFramebuffer( GL_FRAMEBUFFER, m_piFbo[slot] );
            glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_cpTex[start], 0 );
            glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT1, GL_TEXTURE_2D, m_piTex[slot], 0 );
            glDrawBuffers( 2, both );
            const float x = std::clamp( wd.x0[PieceStage], 0.f, 0.9999f ) * static_cast<float>( n );
            target = m_piFbo[slot];
            piece_w = wd.pieceW;
            pass( passFile( 'P', ord[static_cast<size_t>( k )] ), -1, -1, start, x - static_cast<float>( k ), 0.f );
            target = 0;
        }
        int        res = run_order( wd, start, order_code( wd.x0[OrderStage] ) );
        const bool order_fade = !fixed_order && m_walk.active && !m_walk.acts && wd.fading[OrderStage]
                                && wd.f[OrderStage] > 0.f
                                && classPos( wd.x1[OrderStage], 24 ) != classPos( wd.x0[OrderStage], 24 );
        if ( order_fade )
        {
            busy = kept | ( 1u << res );
            const int res2 = run_order( wd, start, order_code( wd.x1[OrderStage] ) );
            busy = kept;
            const int out = free_tex( ( 1u << res ) | ( 1u << res2 ) );
            pass( "..\\Engine\\ChainPass\\Mix.frag", res, res2, out, 0.f, smooth01( wd.f[OrderStage] ) );
            res = out;
        }
        // Never an empty chain: where the stages are 'none' or too weak, the calm lattice fades in.  Pieces are a
        // picture of their own and need none.
        float w = start >= 0 ? 0.f : 1.f;
        for ( int s = 0; s < 4; ++s )
        {
            const int n = static_cast<int>( m_chainOrd[kWalkKnob[s]].size() );
            const int p0 = classPos( wd.x0[s], n );
            if ( m_walk.active && wd.fading[s] && wd.f[s] > 0.f )
            {
                const float fs = smooth01( wd.f[s] );
                const int   p1 = classPos( wd.x1[s], n );
                w *= ( p0 <= Weak[s] ? 1.f - fs : 0.f ) + ( p1 <= Weak[s] ? fs : 0.f );
            }
            else
                w *= p0 <= Weak[s] ? 1.f : 0.f;
        }
        if ( w > 0.f )
        {
            const int out = free_tex( 1u << res );
            pass( "..\\Engine\\ChainPass\\Fallback.frag", res, -1, out, 0.f, w );
            res = out;
        }
        else if ( m_chainBake > 0 )
        {
            // baked coordinates are interpolated: store them mirrored (continuous)
            const int out = free_tex( 1u << res );
            pass( "..\\Engine\\ChainPass\\Id.frag", res, -1, out, 0.f, 0.f );
            res = out;
        }
        start_tex = 0;
        if ( wd.whole > 0.f ) // on its way to the whole photo, or back
        {
            const int out = free_tex( 1u << res );
            pass( "..\\Engine\\ChainPass\\Rest.frag", res, -1, out, 0.f, wd.whole );
            res = out;
        }
        return res;
    };
    // The world on screen; while an act changes, the old one first and the coming one behind the mask.
    const ChainWorld now_on = shownWorld(), &first = two ? m_walk.old : now_on;
    const int        res = run_world( first, 0 );
    int              res_b = -1;
    if ( two )
    {
        busy = 1u << res;
        res_b = run_world( now_on, 1 );
        busy = 0;
    }
    m_cpLast[0] = res;
    m_cpLast[1] = res_b;

    // Restore, and hand the result to the lab.
    glBindFramebuffer( 0x8CA9 /* GL_DRAW_FRAMEBUFFER */, draw_fb );
    glBindFramebuffer( 0x8CA8 /* GL_READ_FRAMEBUFFER */, read_fb );
    glViewport( vp[0], vp[1], vp[2], vp[3] );
    if ( blend )
        glEnable( GL_BLEND );
    if ( depth )
        glEnable( GL_DEPTH_TEST );
    if ( scissor )
        glEnable( GL_SCISSOR_TEST );
    glBindVertexArray( static_cast<GLuint>( vao ) );
    glUseProgram( m_shProgId );
    glActiveTexture( GL_TEXTURE0 + 40 );
    glBindTexture( GL_TEXTURE_2D, m_cpTex[res] );
    const GLint lt = glGetUniformLocation( m_shProgId, "texChain" );
    const GLint lo = glGetUniformLocation( m_shProgId, "chainOff" );
    const GLint ls = glGetUniformLocation( m_shProgId, "chainScale" );
    if ( lt >= 0 )
        glUniform1i( lt, 40 );
    if ( lo >= 0 )
        glUniform2f( lo, static_cast<float>( vp[0] ), static_cast<float>( vp[1] ) );
    if ( ls >= 0 )
        glUniform1f( ls, cs );
    // The 2D lab's last pass: the pieces of the shown world, and the coming one with its mask.
    if ( m_chainOrd.count( kWalkKnob[PieceStage] ) && glGetUniformLocation( m_shProgId, "actW" ) >= 0 )
    {
        const bool         pa = has_pieces( first ), pb = two && has_pieces( now_on );
        const bool         ta = is_tunnel( first ), tb = two && is_tunnel( now_on );
        static const char *Sam[5] = { "texPiece", "texChainB", "texPieceB", "texPrevA", "texPrevB" };
        const GLuint       tex[5] = { pa || ta ? m_piTex[0] : 0u, res_b >= 0 ? m_cpTex[res_b] : 0u,
                                      pb || tb ? m_piTex[1] : 0u, prev_w[0] > 0.f ? m_pvTex[0] : 0u,
                                      prev_w[1] > 0.f ? m_pvTex[1] : 0u };
        glUniform2f( glGetUniformLocation( m_shProgId, "prevW" ), prev_w[0], prev_w[1] );
        for ( int i = 0; i < 5; ++i )
        {
            glActiveTexture( GL_TEXTURE0 + 43 + i ); // the 3D labs' units (and 47): each lab binds them right before
                                                     // its draw
            glBindTexture( GL_TEXTURE_2D, tex[i] ? tex[i] : glcoreDummyTex2D() );
            glUniform1i( glGetUniformLocation( m_shProgId, Sam[i] ), 43 + i );
        }
        const bool bake = m_chainBake > 0; // the tunnel lab's last pass reads its far light there (tube_lib.glsl)
        glUniform4f( glGetUniformLocation( m_shProgId, "worldA" ), pa ? 1.f : 0.f, first.photoB, ta ? 1.f : 0.f,
                     bake ? first.farLight : first.whole );
        glUniform4f( glGetUniformLocation( m_shProgId, "worldB" ), pb ? 1.f : 0.f, now_on.photoB, tb ? 1.f : 0.f,
                     bake ? now_on.farLight : now_on.whole );
        if ( const GLint lm = glGetUniformLocation( m_shProgId, "mouthW" ); lm >= 0 && ( ta || tb ) )
        {
            // Where the tunnel's end stands in the picture (the camera of flight_lib.glsl).  The opening grows as an
            // end that comes nearer: its size now says how far away it is, and there the tube's middle is its own.
            const ChainWorld &wd = tb ? now_on : first;
            const float size = 0.012f
                               * powf( 0.5f * sqrtf( 1.f + 3.16f ) / 0.012f, std::clamp( m_walk.mask, 0.f, 1.f ) );
            const float       ahead = std::clamp( 0.95f / size, 0.3f, 12.f );
            float             p0[3] = { 0, 0, way }, p1[3] = { 0, 0, way + 2.5f }, p2[3] = { 0, 0, way + ahead };
            for ( float *p : { p0, p1, p2 } )
                tubeAxis( p[2], wd.tubeSeed, p[0], p[1] );
            float fw[3], v[3];
            for ( int i = 0; i < 3; ++i )
            {
                fw[i] = p1[i] - p0[i];
                v[i] = p2[i] - p0[i];
            }
            const float len = sqrtf( fw[0] * fw[0] + fw[1] * fw[1] + fw[2] * fw[2] ),
                        flat = sqrtf( fw[0] * fw[0] + fw[2] * fw[2] );
            const float rt[3] = { fw[2] / flat, 0.f, -fw[0] / flat };
            for ( float &x : fw )
                x /= len;
            const float up[3] = { fw[1] * rt[2] - fw[2] * rt[1], fw[2] * rt[0] - fw[0] * rt[2],
                                  fw[0] * rt[1] - fw[1] * rt[0] };
            auto        dot = [&]( const float *a )
            { return a[0] * v[0] + a[1] * v[1] + a[2] * v[2]; };
            const float d = 0.95f / std::max( dot( fw ), 1e-3f );
            glUniform4f( lm, d * dot( rt ), d * dot( up ), wd.tube[1] < 0.5f ? wd.tube[0] : 0.f,
                         wd.tube[2] * ( way + ahead ) );
        }
        if ( m_chainBake > 0 )
        {
            const float *a = first.tube, *b = now_on.tube;
            glUniform4f( glGetUniformLocation( m_shProgId, "tubeA" ), a[0], a[1], a[2], a[3] );
            glUniform4f( glGetUniformLocation( m_shProgId, "tubeB" ), b[0], b[1], b[2], b[3] );
            glUniform4f( glGetUniformLocation( m_shProgId, "actW" ), static_cast<float>( m_walk.maskKind ),
                         m_walk.maskSeed, m_walk.ahead, two ? 1.f : 0.f );
        }
        else
            glUniform4f( glGetUniformLocation( m_shProgId, "actW" ), static_cast<float>( m_walk.maskKind ),
                         m_walk.maskSeed, two ? std::max( m_walk.mask, 1e-6f ) : 0.f, m_walk.maskEdge );
    }
    glActiveTexture( static_cast<GLenum>( active_tex ) );
}

bool EffectShader::worldBuilt( const ChainWorld &c )
{
    if ( EngineClock::isVirtual() )
        return true; // an export builds on use: when a build is done must not decide what it shows
    static const char        Stage[4] = { 'A', 'B', 'C', 'D' };
    std::vector<std::string> need = { "..\\Engine\\ChainPass\\Id.frag", "..\\Engine\\ChainPass\\Fallback.frag" };
    for ( int s : { 0, 1, 2, 3, PieceStage } )
    {
        const auto o = m_chainOrd.find( kWalkKnob[s] );
        if ( o == m_chainOrd.end() || o->second.empty() )
            continue;
        const int k = classPos( c.fading[s] ? c.x1[s] : c.x0[s], static_cast<int>( o->second.size() ) );
        if ( k > 0 )
            need.push_back( passFile( s == PieceStage ? 'P' : Stage[s], o->second[static_cast<size_t>( k )] ) );
    }
    if ( c.kind == TunnelKind && m_chainBake <= 0 )
        need.push_back( "..\\Engine\\ChainPass\\Tube.frag" );
    bool built = shaderPrebuildPoll() == 0;
    for ( const std::string &file : need )
    {
        if ( s_passProgs.count( file ) )
            continue;
        const auto it = std::find( s_passWarm.begin(), s_passWarm.end(), file );
        if ( it == s_passWarm.end() )
            continue; // started: done once nothing is on its way
        s_passWarm.erase( it );
        s_passWarm.push_back( file ); // taken from the back
        built = false;
    }
    return built && s_passWarmInit;
}

// ---- 3D lab ------------------------------------------------------------------
GLuint EffectShader::geomProgram( const float *x0, const float *x1, const bool *fading )
{
    static const int   St[3] = { 5, 6, 7 };
    static const char *Name[3] = { "SP", "CO", "BO" };
    std::string        d;
    char               buf[96];
    bool               variant = false;
    for ( int i = 0; i < 3; ++i )
    {
        auto o = m_chainOrd.find( kWalkKnob[St[i]] );
        if ( o == m_chainOrd.end() || o->second.empty() )
            return 0;
        const int n = static_cast<int>( o->second.size() );
        const int p0 = classPos( x0[St[i]], n );
        const int p1 = fading[St[i]] ? classPos( x1[St[i]], n ) : p0;
        snprintf( buf, sizeof buf, "#define SPEC_%s0 %d\n#define SPEC_%s1 %d\n", Name[i], o->second[p0], Name[i],
                  o->second[p1] );
        d += buf;
        // A fade to another variant of the same class: two worlds as well, though their classes are one.
        if ( p1 == p0 && fading[St[i]] && fabsf( x1[St[i]] - x0[St[i]] ) > 1e-6f )
            variant = true;
    }
    if ( variant )
        d += "#define SPEC_VARIANT 1\n";
    std::string  src = m_geomSrc;
    const size_t nl = src.find( '\n' );
    src.insert( nl == std::string::npos ? src.size() : nl + 1, d );
    if ( shaderForgeAvailable() )
    {
        bool         failed = false;
        const GLuint p = shaderForgeGet( src, &failed, 2 ); // the G-buffer: two RGBA32F targets
        if ( p || !failed )
            return p;
    }
    return shaderBuildFromText( src ); // no helper (or it failed): build here, blocking
}

void EffectShader::runChain3D( const AudioFeatures &f )
{
    static const char Stage[4] = { 'A', 'B', 'C', 'D' };
    static const int  Weak[4] = { 0, 2, 1, 2 };
    parseChainSource();
    for ( int s = 0; s < 4; ++s )
        if ( m_chainOrd.find( kWalkKnob[s] ) == m_chainOrd.end() )
            return;
    const bool fixed_order = m_permCodes.size() != 24;
    using ClockT = std::chrono::steady_clock;
    const bool spec_log = getenv( "KALEIDO_SPEC_LOG" ) != nullptr;
    const auto tc0 = ClockT::now();
    auto       ms_since = []( ClockT::time_point t )
    { return std::chrono::duration<double, std::milli>( ClockT::now() - t ).count(); };
    std::string             slow_draws; // first draws of programs that took long (KALEIDO_SPEC_LOG)
    static std::set<GLuint> drawn_once;
    warmPasses( m_chainOrd, true ); // the 3D lab built its passes on first use: 25-80 ms frames at every new class
    retireIdleChains();
    GLuint geom = geomProgram( m_walk.x0, m_walk.x1, m_walk.fading );
    if ( !geom )
    {
        // A structure fade waits at 0 % until its program (both worlds) is built (stepChainWalk), but this frame
        // asked for that program and drew no geometry while it was being forged: one frame of fog, black, at every
        // walk that started a structure fade (ChainSlice3D at a section change, the jump screening of the labs,
        // 02.12.2026).  The world without the waiting fade -- the same picture at 0 %, built before -- stands in.
        bool fd[WalkN];
        for ( int o = 0; o < WalkN; ++o )
            fd[o] = m_walk.fading[o] && !( isStructure( o ) && m_walk.f[o] <= 0.f );
        geom = geomProgram( m_walk.x0, m_walk.x1, fd );
    }
    // Without a program the world is fog; the program forged meanwhile (18 s under load in the screening) brought the
    // whole world in one frame.  The last pass mixes it in over ~1 s instead (geomHide).
    {
        const float dt_h = std::clamp( m_lastSceneTime - m_geomHideT, 0.f, 0.1f );
        m_geomHideT = m_lastSceneTime;
        m_geomHide = !geom ? 1.f : ( M_FreezeTime >= 0.f ? 0.f : std::max( 0.f, m_geomHide - dt_h ) );
    }
    const double t_sel = ms_since( tc0 );

    GLint vp[4], draw_fb = 0, read_fb = 0, active_tex = 0, vao = 0;
    glGetIntegerv( GL_VIEWPORT, vp );
    glGetIntegerv( 0x8CA6, &draw_fb );
    glGetIntegerv( 0x8CAA, &read_fb );
    glGetIntegerv( 0x84E0, &active_tex );
    glActiveTexture( GL_TEXTURE0 + 41 ); // textures made here are bound on a pass's own unit, not over the photo's
    glGetIntegerv( 0x85B5, &vao );
    const GLboolean blend = glIsEnabled( GL_BLEND ), depth = glIsEnabled( GL_DEPTH_TEST ),
                    scissor = glIsEnabled( GL_SCISSOR_TEST );
    const int       W = vp[2] > 0 ? vp[2] : 1, H = vp[3] > 0 ? vp[3] : 1;

    // The chain coordinates need two channels (RG32F: 8 of them at 2880x1620
    // were 600 MB as RGBA32F, now 300); the start (uv + time offset) and the
    // G-buffer keep four.
    auto make_tex = [&]( GLuint tex, GLint fmt = GL_RGBA32F, GLenum layout = GL_RGBA, int w = 0, int h = 0 )
    {
        glBindTexture( GL_TEXTURE_2D, tex );
        glTexImage2D( GL_TEXTURE_2D, 0, fmt, w > 0 ? w : W, h > 0 ? h : H, 0, layout, GL_FLOAT, nullptr );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
    };
    if ( W != m_cpW || H != m_cpH || !m_cpTex[0] )
    {
        if ( m_cpTex[0] )
        {
            glDeleteTextures( 8, m_cpTex );
            glDeleteFramebuffers( 8, m_cpFbo );
        }
        std::fill( m_cpLast3, m_cpLast3 + 3, -1 );
        glGenTextures( 8, m_cpTex );
        glGenFramebuffers( 8, m_cpFbo );
        for ( int i = 0; i < 8; ++i )
        {
            make_tex( m_cpTex[i], GL_RG32F, GL_RG );
            glBindFramebuffer( GL_FRAMEBUFFER, m_cpFbo[i] );
            glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_cpTex[i], 0 );
        }
        if ( m_stTex )
        {
            glDeleteTextures( 1, &m_stTex );
            glDeleteFramebuffers( 1, &m_stFbo );
        }
        glGenTextures( 1, &m_stTex );
        glGenFramebuffers( 1, &m_stFbo );
        make_tex( m_stTex );
        glBindFramebuffer( GL_FRAMEBUFFER, m_stFbo );
        glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_stTex, 0 );
        if ( m_gbTex[0] )
        {
            glDeleteTextures( 2, m_gbTex );
            glDeleteFramebuffers( 1, &m_gbFbo );
        }
        for ( int i = 0; i < 3; ++i )
            if ( m_piTex[i] )
            {
                glDeleteTextures( 1, &m_piTex[i] );
                glDeleteFramebuffers( 1, &m_piFbo[i] );
                m_piTex[i] = m_piFbo[i] = 0;
            }
        glGenTextures( 2, m_gbTex );
        glGenFramebuffers( 1, &m_gbFbo );
        glBindFramebuffer( GL_FRAMEBUFFER, m_gbFbo );
        for ( int i = 0; i < 2; ++i )
        {
            make_tex( m_gbTex[i] );
            glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0 + i, GL_TEXTURE_2D, m_gbTex[i], 0 );
        }
        m_cpW = W;
        m_cpH = H;
    }
    glDisable( GL_BLEND );
    glDisable( GL_DEPTH_TEST );
    glDisable( GL_SCISSOR_TEST );
    glViewport( 0, 0, W, H );
    glBindVertexArray( fullscreenVAO() );

    // The planes' coordinates of the last frame, side by side on a quarter of the grid: where a magnified spot of the
    // photo sweeps over a surface within a frame or two, the last pass reads it coarser (calmLod() there, as
    // acCalmLod() in the flat lab).
    const int w4 = std::max( W / 4, 1 ), h4 = std::max( H / 4, 1 );
    if ( !m_pvTex[0] || m_pvW != 3 * w4 || m_pvH != h4 )
    {
        if ( !m_pvTex[0] )
        {
            glGenTextures( 1, &m_pvTex[0] );
            glGenFramebuffers( 1, &m_pvFbo[0] );
        }
        make_tex( m_pvTex[0], GL_RG32F, GL_RG, 3 * w4, h4 );
        glBindFramebuffer( GL_FRAMEBUFFER, m_pvFbo[0] );
        glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_pvTex[0], 0 );
        m_pvW = 3 * w4;
        m_pvH = h4;
    }
    const double clock_s = std::chrono::duration<double>( EngineClock::now().time_since_epoch() ).count();
    const float  since = static_cast<float>( clock_s - m_cpLastAt );
    const float  prev_rate = m_cpLast3[0] >= 0 && since > 1e-4f && since < 0.25f ? 1.f / since : 0.f;
    m_cpLastAt = clock_s;
    for ( int i = 0; i < 3 && prev_rate > 0.f; ++i )
    {
        glBindFramebuffer( GL_READ_FRAMEBUFFER, m_cpFbo[m_cpLast3[i]] );
        glBindFramebuffer( GL_DRAW_FRAMEBUFFER, m_pvFbo[0] );
        glBlitFramebuffer( 0, 0, W, H, i * w4, 0, ( i + 1 ) * w4, h4, GL_COLOR_BUFFER_BIT, GL_NEAREST );
    }

    // 1. Geometry into the G-buffer (no program yet: every pixel misses -- fog).
    glBindFramebuffer( GL_FRAMEBUFFER, m_gbFbo );
    const GLenum bufs[2] = { GL_COLOR_ATTACHMENT0, GL_COLOR_ATTACHMENT1 };
    glDrawBuffers( 2, bufs );
    if ( geom )
    {
        glUseProgram( geom );
        auto loc = [&]( const char *n )
        { return glGetUniformLocation( geom, n ); };
        for ( const Uniform *u : m_uniforms )
        {
            const std::string &nm = u->getName();
            if ( !nm.empty() && nm.back() == 'P' )
            {
                const GLint l = loc( nm.c_str() );
                if ( l >= 0 )
                    glUniform1f( l, u->snapshotValue() );
            }
        }
        GLint l = loc( "resolution" );
        if ( l >= 0 )
            glUniform2f( l, static_cast<float>( m_width ), static_cast<float>( m_height ) );
        l = loc( "sceneTime" );
        if ( l >= 0 )
            glUniform1f( l, m_lastSceneTime );
        l = loc( "sceneAdvance" );
        if ( l >= 0 )
            glUniform1f( l, f.audioAdvance - m_advanceAtReset );
        l = loc( "audioAdvance" );
        if ( l >= 0 )
            glUniform1f( l, f.audioAdvance );
        l = loc( "audioPhase" );
        if ( l >= 0 )
            glUniform1f( l, f.audioRotPhase );
        l = loc( "audioSpread" );
        if ( l >= 0 )
            glUniform1f( l, f.spectralSpread );
        l = loc( "audioSwell" );
        if ( l >= 0 )
            glUniform1f( l, f.swell );
        l = loc( "audioKick" );
        if ( l >= 0 )
            glUniform1f( l, f.kickVis );
        l = loc( "audioMode" );
        if ( l >= 0 )
            glUniform1f( l, f.musicalMode );
        l = loc( "audioLevel" );
        if ( l >= 0 )
            glUniform1f( l, f.overallLevel );
        l = loc( "walkHost" );
        if ( l >= 0 )
            glUniform1f( l, m_walk.active ? 1.f : 0.f );
        static const char *WalkNames[3] = { "walkSpace", "walkCore", "walkBody" };
        for ( int i = 0; i < 3; ++i )
        {
            l = loc( WalkNames[i] );
            if ( l >= 0 )
            {
                const int s = 5 + i;
                glUniform3f( l, m_walk.x0[s], m_walk.fading[s] ? m_walk.x1[s] : m_walk.x0[s],
                             m_walk.fading[s] ? m_walk.f[s] : 0.f );
            }
        }
        l = loc( "camHost" );
        if ( l >= 0 )
            glUniform1f( l, m_camHostLoc >= 0 ? 1.f : 0.f );
        l = loc( "camZ" );
        if ( l >= 0 )
            glUniform1f( l, m_cam.z );
        l = loc( "camGaze" );
        if ( l >= 0 )
            glUniform3f( l, static_cast<float>( m_cam.g0 ), static_cast<float>( m_cam.g1 ), m_cam.f );
        static GLuint last_geom = 0;
        const auto    td0 = std::chrono::steady_clock::now();
        glDrawArrays( GL_TRIANGLES, 0, 3 );
        if ( geom != last_geom && getenv( "KALEIDO_SPEC_LOG" ) )
            fprintf( stderr, "GEOM first draw %u: %.1f ms\n", geom,
                     std::chrono::duration<double, std::milli>( std::chrono::steady_clock::now() - td0 ).count() );
        last_geom = geom;
    }
    else
    {
        const GLfloat miss[4] = { 0.f, 0.f, 0.f, -1.f }, up[4] = { 0.f, 0.f, 1.f, 1.f };
        glClearBufferfv( GL_COLOR, 0, miss );
        glClearBufferfv( GL_COLOR, 1, up );
    }
    glDrawBuffers( 1, bufs );

    // 2. The colour chain once per projection plane, from the G-buffer.
    float speed_p = 0.5f, solid_p = 0.f, tilt_p = 0.f;
    for ( const Uniform *u : m_uniforms )
    {
        if ( u->getName() == "speedP" )
            speed_p = u->snapshotValue();
        if ( u->getName() == "solidP" )
            solid_p = u->snapshotValue();
    }
    int    start = -1;
    GLuint target = 0;  // a pass with a framebuffer of its own (the pieces: two targets)
    bool   raw[8] = {}; // which coordinate textures hold an unmirrored start (startsRaw())
    auto   pass = [&]( const std::string &file, int in, int inB, int out, float subV, float mixF )
    {
        const PassProg &p = passProg( file );
        if ( !p.prog )
            return;
        glBindFramebuffer( GL_FRAMEBUFFER, target ? target : m_cpFbo[out] );
        glUseProgram( p.prog );
        glActiveTexture( GL_TEXTURE0 + 41 );
        glBindTexture( GL_TEXTURE_2D, in >= 0 ? m_cpTex[in] : glcoreDummyTex2D() );
        glActiveTexture( GL_TEXTURE0 + 42 );
        glBindTexture( GL_TEXTURE_2D, inB >= 0 ? m_cpTex[inB] : glcoreDummyTex2D() );
        glActiveTexture( GL_TEXTURE0 + 47 );
        glBindTexture( GL_TEXTURE_2D, start >= 0 ? m_stTex : glcoreDummyTex2D() );
        if ( p.texIn >= 0 )
            glUniform1i( p.texIn, 41 );
        if ( p.texB >= 0 )
            glUniform1i( p.texB, 42 );
        if ( p.texStart >= 0 )
            glUniform1i( p.texStart, 47 );
        if ( p.useStart >= 0 )
            glUniform1i( p.useStart, start >= 0 ? 1 : 0 );
        if ( p.firstPass >= 0 )
            glUniform1i( p.firstPass, in < 0 ? 1 : 0 );
        if ( p.rawIn >= 0 )
            glUniform1i( p.rawIn, ( in >= 0 && raw[in] ? 1 : 0 ) | ( inB >= 0 && raw[inB] ? 2 : 0 ) );
        raw[out] = startsRaw( file, in, inB, raw );
        if ( p.subV >= 0 )
            glUniform1f( p.subV, subV );
        if ( p.mixF >= 0 )
            glUniform1f( p.mixF, mixF );
        if ( p.chainOff >= 0 )
            glUniform2f( p.chainOff, 0.f, 0.f );
        if ( p.bakeSize >= 0 )
            glUniform1f( p.bakeSize, 0.f );
        if ( p.res >= 0 )
            glUniform2f( p.res, static_cast<float>( m_width ), static_cast<float>( m_height ) );
        if ( p.sceneTime >= 0 )
            glUniform1f( p.sceneTime, m_lastSceneTime );
        if ( p.adv >= 0 )
            glUniform1f( p.adv, f.audioAdvance );
        if ( p.phase >= 0 )
            glUniform1f( p.phase, f.audioRotPhase );
        if ( p.spread >= 0 )
            glUniform1f( p.spread, f.spectralSpread );
        if ( p.speed >= 0 )
            glUniform1f( p.speed, speed_p );
        if ( p.tilt >= 0 )
            glUniform1f( p.tilt, tilt_p );
        if ( p.swell >= 0 )
            glUniform1f( p.swell, f.swell );
        if ( p.scale >= 0 )
            glUniform1f( p.scale, 1.f );
        // (shared programs, see runChainPasses(): what the flat labs set there is set here as well)
        if ( p.tiltA >= 0 )
            glUniform1f( p.tiltA, m_walk.tiltA );
        if ( p.walkHost >= 0 )
            glUniform1f( p.walkHost, m_walk.active ? 1.f : 0.f );
        if ( p.pieceW >= 0 )
            glUniform4f( p.pieceW, m_walk.pieceW[0], m_walk.pieceW[1], m_walk.pieceW[2], m_walk.pieceW[3] );
        bindParts( p, m_lastInterp );
        const auto td = ClockT::now();
        glDrawArrays( GL_TRIANGLES, 0, 3 );
        if ( spec_log && drawn_once.insert( p.prog ).second && ms_since( td ) > 2.0 )
        {
            char b[160];
            snprintf( b, sizeof b, " %s %.1f", file.substr( file.find_last_of( '\\' ) + 1 ).c_str(), ms_since( td ) );
            slow_draws += b;
        }
    };
    unsigned busy = 0;
    auto     free_tex = [&]( unsigned also )
    { for( int i = 0; i < 8; ++i ) if( !( ( busy | also ) & ( 1u << i ) ) ) return i; return 0; };
    // The pieces of the photo on the surface (stage P), and how far they have come: the surface breaks into them and
    // joins again (nextSkin() never fades from one class of pieces straight to another).
    int   piece_k = 0;
    float piece_v = 0.f, piece_f = 0.f;
    if ( const auto o = m_chainOrd.find( kWalkKnob[PieceStage] );
         o != m_chainOrd.end() && !o->second.empty() && glGetUniformLocation( m_shProgId, "pieceK" ) >= 0 )
    {
        const int   n = static_cast<int>( o->second.size() );
        const bool  fade = m_walk.fading[PieceStage];
        const float fs = fade ? smooth01( m_walk.f[PieceStage] ) : 0.f;
        const bool  from = classPos( m_walk.x0[PieceStage], n ) > 0;
        const float x = std::clamp( from ? m_walk.x0[PieceStage] : m_walk.x1[PieceStage], 0.f, 0.9999f );
        const int   k = classPos( x, n );
        piece_f = k <= 0 ? 0.f : ( from ? 1.f - fs : fs );
        piece_k = piece_f > 0.f ? o->second[static_cast<size_t>( k )] : 0;
        piece_v = x * static_cast<float>( n ) - static_cast<float>( k );
    }
    auto run_pieces = [&]( int plane ) -> int
    {
        if ( piece_k <= 0 )
            return -1;
        if ( !m_piTex[plane] )
        {
            glGenTextures( 1, &m_piTex[plane] );
            glGenFramebuffers( 1, &m_piFbo[plane] );
            glActiveTexture( GL_TEXTURE0 + 41 );
            make_tex( m_piTex[plane], GL_RGBA16F );
        }
        const int out = free_tex( 0u );
        glBindFramebuffer( GL_FRAMEBUFFER, m_piFbo[plane] );
        glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_cpTex[out], 0 );
        glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT1, GL_TEXTURE_2D, m_piTex[plane], 0 );
        glDrawBuffers( 2, bufs );
        target = m_piFbo[plane];
        pass( passFile( 'P', piece_k ), -1, -1, out, piece_v, 0.f );
        target = 0;
        if ( piece_f >= 1.f )
            return out;
        const int whole = free_tex( 1u << out );
        pass( "..\\Engine\\ChainPass\\Id.frag", -1, -1, whole, 0.f, 0.f );
        const int mixed = free_tex( ( 1u << out ) | ( 1u << whole ) );
        pass( "..\\Engine\\ChainPass\\Mix.frag", whole, out, mixed, 0.f, piece_f );
        return mixed;
    };
    auto run_order = [&]( int code, int first ) -> int
    {
        int cur = first;
        for ( int pos = 0; pos < 4; ++pos )
        {
            const int               s = ( code >> ( 2 * pos ) ) & 3;
            const std::vector<int> &ord = m_chainOrd[kWalkKnob[s]];
            const int               n = static_cast<int>( ord.size() );
            const float             x0 = m_walk.x0[s], x1 = m_walk.x1[s];
            const int               p0 = classPos( x0, n );
            const float v0 = ( x0 < 0.f ? 0.f : ( x0 > 0.9999f ? 0.9999f : x0 ) ) * n - static_cast<float>( p0 );
            const bool              fade = m_walk.active && m_walk.fading[s] && m_walk.f[s] > 0.f;
            const unsigned          keep = cur >= 0 ? ( 1u << cur ) : 0u;
            if ( !fade )
            {
                if ( p0 == 0 )
                    continue;
                const int out = free_tex( keep );
                pass( passFile( Stage[s], ord[p0] ), cur, -1, out, v0, 0.f );
                cur = out;
                continue;
            }
            const int   p1 = classPos( x1, n );
            const float v1 = ( x1 < 0.f ? 0.f : ( x1 > 0.9999f ? 0.9999f : x1 ) ) * n - static_cast<float>( p1 );
            const int   ta = free_tex( keep );
            pass( p0 == 0 ? std::string( "..\\Engine\\ChainPass\\Id.frag" ) : passFile( Stage[s], ord[p0] ), cur, -1,
                  ta, v0, 0.f );
            const int tb = free_tex( keep | ( 1u << ta ) );
            pass( p1 == 0 ? std::string( "..\\Engine\\ChainPass\\Id.frag" ) : passFile( Stage[s], ord[p1] ), cur, -1,
                  tb, v1, 0.f );
            const int out = free_tex( ( 1u << ta ) | ( 1u << tb ) );
            pass( "..\\Engine\\ChainPass\\Mix.frag", ta, tb, out, 0.f, smooth01( m_walk.f[s] ) );
            cur = out;
        }
        if ( cur < 0 )
        {
            cur = free_tex( 0 );
            pass( "..\\Engine\\ChainPass\\Id.frag", -1, -1, cur, 0.f, 0.f );
        }
        return cur;
    };
    float w = 1.f;
    for ( int s = 0; s < 4; ++s )
    {
        const int n = static_cast<int>( m_chainOrd[kWalkKnob[s]].size() );
        const int p0 = classPos( m_walk.x0[s], n );
        if ( m_walk.active && m_walk.fading[s] && m_walk.f[s] > 0.f )
        {
            const float fs = smooth01( m_walk.f[s] );
            const int   p1 = classPos( m_walk.x1[s], n );
            w *= ( p0 <= Weak[s] ? 1.f - fs : 0.f ) + ( p1 <= Weak[s] ? fs : 0.f );
        }
        else
            w *= p0 <= Weak[s] ? 1.f : 0.f;
    }
    w *= 1.f - piece_f; // pieces are a picture of their own
    const double    t_geom = ms_since( tc0 );
    const PassProg &st = passProg( "..\\Engine\\ChainPass\\Start3D.frag" );
    const GLint     st_g = glGetUniformLocation( st.prog, "texGPos" ), st_pl = glGetUniformLocation( st.prog, "plane" ),
                    st_sd = glGetUniformLocation( st.prog, "solidP" );
    const int       code = fixed_order ? 228 : m_permCodes[classPos( m_walk.x0[8], 24 )];
    int             res[3];
    for ( int pl = 0; pl < 3; ++pl )
    {
        start = -1;
        glBindFramebuffer( GL_FRAMEBUFFER, m_stFbo ); // this plane's start: its own RGBA32F target
        glUseProgram( st.prog );
        glActiveTexture( GL_TEXTURE0 + 45 );
        glBindTexture( GL_TEXTURE_2D, m_gbTex[0] );
        if ( st_g >= 0 )
            glUniform1i( st_g, 45 );
        if ( st_pl >= 0 )
            glUniform1i( st_pl, pl );
        if ( st_sd >= 0 )
            glUniform1f( st_sd, solid_p );
        glDrawArrays( GL_TRIANGLES, 0, 3 );
        start = 0;
        int r = run_order( code, run_pieces( pl ) );
        if ( w > 0.f )
        {
            const int out = free_tex( 1u << r );
            pass( "..\\Engine\\ChainPass\\Fallback.frag", r, -1, out, 0.f, w );
            r = out;
        }
        busy |= 1u << r;
        res[pl] = m_cpLast3[pl] = r;
    }
    start = -1;

    // 3. Restore, and hand the G-buffer and the three chains to the lab's last pass.
    glBindFramebuffer( 0x8CA9, draw_fb );
    glBindFramebuffer( 0x8CA8, read_fb );
    glViewport( vp[0], vp[1], vp[2], vp[3] );
    if ( blend )
        glEnable( GL_BLEND );
    if ( depth )
        glEnable( GL_DEPTH_TEST );
    if ( scissor )
        glEnable( GL_SCISSOR_TEST );
    glBindVertexArray( static_cast<GLuint>( vao ) );
    glUseProgram( m_shProgId );
    static const int   Unit[5] = { 45, 46, 40, 43, 44 };
    static const char *Sam[5] = { "texGPos", "texGNrm", "texChain0", "texChain1", "texChain2" };
    const GLuint       texs[5] = { m_gbTex[0], m_gbTex[1], m_cpTex[res[0]], m_cpTex[res[1]], m_cpTex[res[2]] };
    for ( int i = 0; i < 5; ++i )
    {
        glActiveTexture( GL_TEXTURE0 + Unit[i] );
        glBindTexture( GL_TEXTURE_2D, texs[i] );
        const GLint l = glGetUniformLocation( m_shProgId, Sam[i] );
        if ( l >= 0 )
            glUniform1i( l, Unit[i] );
    }
    const GLint lo = glGetUniformLocation( m_shProgId, "chainOff" );
    if ( lo >= 0 )
        glUniform2f( lo, static_cast<float>( vp[0] ), static_cast<float>( vp[1] ) );
    // The pieces' joints and light, one texture per plane.
    if ( const GLint lk = glGetUniformLocation( m_shProgId, "pieceK" ); lk >= 0 )
    {
        static const char *Skin[3] = { "texSkin0", "texSkin1", "texSkin2" };
        static const int   SkinUnit[3] = { 41, 42, 47 }; // the passes' units, free again
        glUniform1f( lk, piece_f );
        for ( int i = 0; i < 3; ++i )
        {
            glActiveTexture( GL_TEXTURE0 + SkinUnit[i] );
            glBindTexture( GL_TEXTURE_2D, piece_f > 0.f && m_piTex[i] ? m_piTex[i] : glcoreDummyTex2D() );
            glUniform1i( glGetUniformLocation( m_shProgId, Skin[i] ), SkinUnit[i] );
        }
    }
    if ( const GLint lr = glGetUniformLocation( m_shProgId, "prevRate" ); lr >= 0 )
    {
        glUniform1f( lr, prev_rate );
        glActiveTexture( GL_TEXTURE0 + ChainPrevUnit );
        glBindTexture( GL_TEXTURE_2D, m_pvTex[0] );
        glUniform1i( glGetUniformLocation( m_shProgId, "texPrev3" ), ChainPrevUnit );
    }
    const GLint lh = glGetUniformLocation( m_shProgId, "geomHide" );
    if ( lh >= 0 )
        glUniform1f( lh, m_geomHide );
    glActiveTexture( static_cast<GLenum>( active_tex ) );
    const double t_all = ms_since( tc0 );
    if ( spec_log && t_all > 15.0 )
        fprintf( stderr, "CHAIN3D slow frame: %.1f ms (select %.1f, geom %.1f, passes %.1f)%s%s\n", t_all, t_sel,
                 t_geom - t_sel, t_all - t_geom, slow_draws.empty() ? "" : " first draws:", slow_draws.c_str() );
}
