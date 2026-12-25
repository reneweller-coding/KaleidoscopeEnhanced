/*****************************************************************************\
 *                              EffectShader
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of EffectShader: shader compile/uniform plumbing, solo/interpolation timing, the audio-feature
 *  and formula-layer uniform uploads, and the cached "usesXxx" shader-capability queries.
 *
 *  @author René Weller
 */

#include <deque>
#include <limits>
#include <float.h>

#include "shader_setup.h"
#include "ShaderForge.h"
#include "EffectShader.h"
#include "Audition.h"
#include "PlaceProbe.h"
#include "ComputeFX.h"
#include "FrameParts.h"
#include "LongRunVariety.h"
#include "coreclock.h"
#include "textfile.h"
#include "ShaderModScan.h"
#include "SettingsFile.h"
#include <string>
#include <cstring>
#include <cmath>

#include <cstdlib>
#include <chrono>
#include <set>
#include <typeinfo>
#include <algorithm>
#include <fstream>
#include <mutex>
#include <sstream>
#include <QtCore/qdir.h>
#include <QtCore/QSet>
#include "PlatformQt.h"
#include <QtCore/qfileinfo.h>

#include <GL/GLU.h>

/**  Whether Engine/ChainPass holds a file of this name.
 *
 * @param file  The bare file name, e.g. "Final_ChainLab2D.frag". (in)
 *
 * @return
 *   True if it is there.
 *
 * One listing of the folder, read once, instead of an fopen() per preset entry: 8,400 at every start, nearly all
 * of them for files that do not exist.  Compared without case, as Windows does.
 **/
static bool chainPassHas( const std::string &file )
{
    static const QSet<QString> Names = []
    {
        QSet<QString> n;
        for ( const QString &f :
              QDir( Platform::assetPath( QString( "..\\Engine\\ChainPass" ) ) ).entryList( QDir::Files ) )
            n.insert( f.toLower() );
        return n;
    }();
    return Names.contains( QString::fromStdString( file ).toLower() );
}

// Constructor
EffectShader::EffectShader( const std::string &filenameFragmentShader, unsigned int minTimeSolo,
                            unsigned int maxTimeSolo, unsigned int minTimeInterpolation,
                            unsigned int maxTimeInterpolation )
    : m_minTimeSolo( minTimeSolo ),
      m_maxTimeSolo( maxTimeSolo ),
      m_minTimeInterpolation( minTimeInterpolation ),
      m_maxTimeInterpolation( maxTimeInterpolation ),
      m_complexity( 1 ),
      m_probability( 1.0 )
{


    m_vertexShaderFilename = "..\\standard.vert";
    // m_fragmentShaderFilename = filenameFragmentShader.c_str();//filenameFragmentShader.toLocal8Bit().data();

    m_fragmentShaderFilename = filenameFragmentShader;

    // A chain lab with a generated pass shader set runs its chain as passes
    // (runChainPasses) and compiles the small final shader instead of its
    // all-classes uber-shader (which the editor and the catalogue keep).
    {
        std::string s = filenameFragmentShader;
        size_t      a = s.find_last_of( "\\/" );
        std::string base = s.substr( a == std::string::npos ? 0 : a + 1 );
        size_t      d = base.rfind( ".frag" );
        if ( d != std::string::npos )
            base = base.substr( 0, d );
        const std::string fin = "..\\Engine\\ChainPass\\Final_" + base + ".frag";
        if ( M_ChainRunner && !getenv( "KALEIDO_NO_CHAINPASS" ) && chainPassHas( "Final_" + base + ".frag" ) )
        {
            m_compileFile = fin;
            const std::string t = textFileRead( m_compileFile.c_str() );
            if ( !t.empty() )
            {
                if ( const char *b = strstr( t.c_str(), "// @chainbake " ) )
                    m_chainBake = atoi( b + 14 );
                m_chain3D = strstr( t.c_str(), "// @chain3d" ) != nullptr;
            }
            if ( m_chain3D )
            {
                const std::string g = "..\\Engine\\ChainPass\\Geom_" + base + ".frag";
                m_geomSrc = textFileRead( g.c_str() );
                if ( m_geomSrc.empty() )
                    m_chain3D = false;
            }
        }
    }

    // Optional per-scene bake compute shader: "X.frag" -> "X.comp", sibling of
    // the fragment file (same convention as Scene3DShader's .vert/.tesc/.comp
    // derivation); the file need not exist, checked lazily in ensureBakeProg().
    {
        std::string s = filenameFragmentShader;
        size_t      p = s.rfind( ".frag" );
        if ( p != std::string::npos )
            s.replace( p, 5, ".comp" );
        m_bakeCompFilename = s;
    }


    m_uniforms.clear();


    m_timeSolo = getInterpolatedTime( m_minTimeSolo, m_maxTimeSolo );
    m_timeInterpolation = getInterpolatedTime( m_minTimeInterpolation, m_maxTimeInterpolation );
}



// Constructor
EffectShader::EffectShader()
{
    m_vertexShaderFilename = "..\\standard.vert";
}

// Constructor
EffectShader::EffectShader( unsigned int minTimeSolo, unsigned int maxTimeSolo, unsigned int minTimeInterpolation,
                            unsigned int maxTimeInterpolation )
    : m_minTimeSolo( minTimeSolo ),
      m_maxTimeSolo( maxTimeSolo ),
      m_minTimeInterpolation( minTimeInterpolation ),
      m_maxTimeInterpolation( maxTimeInterpolation ),
      m_complexity( 1 ),
      m_probability( 1.0 )
{
    m_vertexShaderFilename = "..\\standard.vert";

    m_timeSolo = getInterpolatedTime( m_minTimeSolo, m_maxTimeSolo );
    m_timeInterpolation = getInterpolatedTime( m_minTimeInterpolation, m_maxTimeInterpolation );
}

// Destructor
EffectShader::~EffectShader()
{
    freeChainTextures();
    cleanShaderPrograms();
}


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
    if ( t.tex )
    {
        glDeleteTextures( 1, &t.tex );
        glDeleteFramebuffers( 1, &t.fbo );
        glDeleteBuffers( 1, &t.pbo );
    }
    t.tex = t.fbo = t.pbo = 0;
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

float                         EffectShader::M_DepthValid[2] = { 0.f, 0.f };
float                         EffectShader::M_ShadowPass = 0.f;
float                         EffectShader::M_ReviewSolo = 0.f;
bool                          EffectShader::M_ChainRunner = false;
bool                          EffectShader::M_Headless = false;
bool                          EffectShader::M_ExprLog = qEnvironmentVariableIsSet( "KALEIDO_EXPR_LOG" );
int                           EffectShader::M_ExprCompiled = 0;
float                         EffectShader::M_ChainScale = 1.f;
float                         EffectShader::M_CalmFadeMin = 0.f;
bool                          EffectShader::M_ModOn = false; // the editor and the tools: off; the show turns it on
float                         EffectShader::M_ModUser = 1.f;
float                         EffectShader::M_ModAmount = 1.f;
float                         EffectShader::M_ModRate = 1.f;
const musicpatch::Voices     *EffectShader::M_Voices = nullptr; // the pipeline that draws sets it
float                         EffectShader::M_MusicPlay = 1.f;
bool                          EffectShader::M_ChainSS = true;
float                         EffectShader::M_FreezeTime = -1.f;
bool                          EffectShader::M_Frozen = false;
float                         EffectShader::M_FixedDt = -1.f;
float                         EffectShader::M_TimeRate = 1.f;
float                         EffectShader::M_PhotoBMix = 0.f;
float                         EffectShader::M_PhotoDepthAmt[2] = { 0.f, 0.f };
GLuint                        EffectShader::M_PhotoPartsTex[2] = { 0, 0 };
float                         EffectShader::M_PhotoFocus[4] = { 0.5f, 0.5f, 0.5f, 0.5f };
float                         EffectShader::M_PhotoSubject[4] = { 1.f, 0.f, 1.f, 0.f };
float                         EffectShader::M_PhotoDepthDist[2] = { 8.f, 80.f };
float                         EffectShader::M_DepthPhoto[2] = { 0.f, 0.f };
float                         EffectShader::M_PhotoMask[2] = { 0.f, 0.f };
std::map<std::string, float>  EffectShader::M_ClassTaste;
std::map<std::string, double> EffectShader::M_ClassSeen;
std::set<std::string>         EffectShader::M_ClassSeenDirty;
bool                          EffectShader::M_ClassNovelty = true;
bool                          EffectShader::M_CueLive = false;
int                           EffectShader::M_CueSections = 0;
int                           EffectShader::M_CueDrops = 0;
float                         EffectShader::M_ShadowExtent = EffectShader::ShadowExtent;
float                         EffectShader::M_LightDir[3] = { 0.45f, 0.80f, -0.40f };
float                         EffectShader::M_LightM[16] = { 1.f, 0.f, 0.f, 0.f, 0.f, 1.f, 0.f, 0.f,
                                                             0.f, 0.f, 1.f, 0.f, 0.f, 0.f, 0.f, 1.f };
float                         EffectShader::M_ShadowPass2 = 0.f;
float                         EffectShader::M_LightDir2[3] = { -0.35f, 0.55f, 0.60f };
float                         EffectShader::M_LightM2[16] = { 1.f, 0.f, 0.f, 0.f, 0.f, 1.f, 0.f, 0.f,
                                                              0.f, 0.f, 1.f, 0.f, 0.f, 0.f, 0.f, 1.f };

/** KALEIDO_DEPTH_RANGE="near,far": the distances a photo's depth is laid on, for a calibration run (plan T2/T3). */
static const bool s_depthRangeEnv = []
{
    const char *v = getenv( "KALEIDO_DEPTH_RANGE" );
    float       n = 0.f, f = 0.f;
    if ( v && sscanf( v, "%f,%f", &n, &f ) == 2 && n >= 1.f && f > n && f < EffectShader::SceneFar )
    {
        EffectShader::M_PhotoDepthDist[0] = n;
        EffectShader::M_PhotoDepthDist[1] = f;
        return true;
    }
    return false;
}();

void EffectShader::cleanShaderPrograms()
{
    dropVariants( true ); // back to the generic program, variants released
    // NOT glDeleteProgram: this program may be shared. 212 of the 831 scene
    // entries reuse a program another entry compiled -- almost all of them
    // the 3D-model families, where 24 shaders carry 238 scenes. Deleting it
    // here would pull the shader out from under the others.
    shaderProgramRelease( m_shProgId );
    if ( m_bakeProg )
        glDeleteProgram( m_bakeProg );
    if ( m_bakeTex )
        glDeleteTextures( 1, &m_bakeTex );
    if ( m_stateTex[0] )
        glDeleteTextures( 2, m_stateTex );
    if ( m_stateFbo )
        glDeleteFramebuffers( 1, &m_stateFbo );
    m_stateTex[0] = m_stateTex[1] = 0;
    m_stateFbo = 0;
    m_usesState = -1;
    m_stateReset = true;

    // Leave the object in the state it had before its first compile, so that
    // calling this twice is harmless and a later ensureCompiled() actually
    // rebuilds. Without this the ids survived their objects: the effect still
    // reported itself compiled and went on drawing with a released program,
    // which the driver answers with <program> has not been linked -- and, one
    // release per call against a single acquire, the refcount underflowed and
    // took a program still in use with it.
    m_shProgId = 0;
    m_bakeProg = 0;
    m_bakeTex = 0;
    m_glReady = false;
}


/**  The solo span (seconds) that sceneProgress is normalised over in review/measurement runs.
 *
 * @return
 *   KALEIDO_SOLO_SECS if set to a positive value (read once), else EffectShader::M_ReviewSolo (0 outside review
 *   mode = no cap).
 *
 * KALEIDO_SOLO_SECS pins it for measurement runs whose window is shorter
 * than the review span of 25 s: with a holding time of 8 s the screening
 * never saw the end of a staged scene's arc -- Assembly stood as a cloud in
 * every window.
 **/
static float soloCap()
{
    static const int Env = []
    { const char *e = getenv( "KALEIDO_SOLO_SECS" ); return e ? atoi( e ) : 0; }();
    return ( Env > 0 ) ? static_cast<float>( Env ) : EffectShader::M_ReviewSolo;
}


void EffectShader::resetParameters()
{
    m_secCount = -1; // section memory restarts: the first sight is no door
    m_labFirst = true;
    // Randomness PER SCENE instead of global.  With KALEIDO_SEED every
    // activation gets its own stream from (seed, shader name, appearance
    // counter).  Before, every draw depended on who came BEFORE this scene:
    // the same shader measured 0.22 in a nine-scene probe and 0.0006 in a
    // chunk of 112, and reproducing it failed because the neighbours were
    // different.  Without KALEIDO_SEED nothing is reseeded -- the show stays
    // seeded from the clock.
    static const char *pin_env = getenv( "KALEIDO_SEED" );
    ++m_activations;
    if ( pin_env )
    {
        unsigned h = static_cast<unsigned>( strtoul( pin_env, nullptr, 10 ) ) ^ 2166136261u;
        for ( const char *c = m_fragmentShaderFilename.c_str(); *c; ++c )
            h = ( h ^ static_cast<unsigned>( static_cast<unsigned char>( *c ) ) ) * 16777619u; // FNV-1a
        h = ( h ^ m_activations ) * 16777619u;
        srand( h ^ ( h >> 15 ) );
    }

    m_timeSolo = getInterpolatedTime( m_minTimeSolo, m_maxTimeSolo );
    m_timeInterpolation = getInterpolatedTime( m_minTimeInterpolation, m_maxTimeInterpolation );

    // Restart the sceneProgress ramp. The length is captured HERE because
    // setUniforms() re-rolls m_timeSolo every frame; the activation time is
    // left as a sentinel because this function has no time to work from, so
    // the first setUniforms() after the reset fills it in.
    m_soloAtReset = static_cast<float>( m_timeSolo );
    // On the review bench the scheduler shows each scene for only
    // ReviewSoloSecs, but sceneProgress kept normalising over the rolled solo
    // span -- a staged scene thus never ran to its end exactly where one
    // wants to judge it.
    if ( soloCap() > 0.01f && m_soloAtReset > soloCap() )
        m_soloAtReset = soloCap();
    m_activationTime = -1.0e9f;
    m_progressT0 = -1.0e9f;
    m_enterAt = 0.f;
    m_rampBent = false;
    m_advanceAtReset = -1.0e9f; // sceneAdvance starts again at 0
    // The clocks start again (m_clockT0): at a base of their own, hashed from the shader, the activation count and a
    // run salt -- not drawn with rand(), which would shift every parameter roll after it.
    m_clockT0 = -1.0e300;
    m_clockA0 = -1.0e300;
    rollClocks();
    m_sceneProgress = 0.f;

    // The "life" budget handed to each Uniform is solo + 2*interpolation: one
    // interpolation span to fade IN, the solo span held at full value, and one
    // interpolation span to fade back OUT — so a Uniform's own randomised
    // min/max sweep can be timed to complete exactly once across the effect's
    // whole active lifetime rather than per solo/interpolation phase.
    for ( unsigned int i = 0; i < m_uniforms.size(); ++i )
        m_uniforms[i]->resetParameters( static_cast<float>( m_timeSolo + 2 * m_timeInterpolation ) );

    // Fresh per-activation seeds for the formula layer (seed1..seed3).
    for ( int i = 0; i < 3; ++i )
        m_exprSeeds[i] = static_cast<float>( rand() ) / static_cast<float>( RAND_MAX );

    // Colour grade (preset entry grade="fade,grey,sepia"): one of the listed
    // looks per activation.  Entries without the attribute draw nothing, so
    // their random stream stays exactly as before.
    m_gradeMode = m_gradeModes.empty() ? 0 : m_gradeModes[rand() % m_gradeModes.size()];

    // A chain lab starts its walk afresh from the knobs just rolled.
    m_walk.pending = true;
    m_cam.pending = true;
    m_stateReset = true; // a scene with a state of its own seeds it anew

    // Under KALEIDO_SEED, log what was drawn: the proof that the same scene
    // gets the same numbers in every configuration is a diff of these lines
    // -- not a picture comparison, which the cross-fade from the neighbour
    // falsifies.
    if ( pin_env )
        fprintf( stderr,
                 "SEEDED %s act=%u seeds=%.4f %.4f %.4f solo=%u"
                 "\n",
                 m_fragmentShaderFilename.c_str(), m_activations, m_exprSeeds[0], m_exprSeeds[1], m_exprSeeds[2],
                 m_timeSolo );
}


void EffectShader::rollClocks()
{
    static const char *const Pin = getenv( "KALEIDO_SEED" );
    static const unsigned    Salt = Pin ? static_cast<unsigned>( strtoul( Pin, nullptr, 10 ) ) * 2654435761u
                                        : static_cast<unsigned>( std::chrono::steady_clock::now()
                                                                     .time_since_epoch()
                                                                     .count() );
    unsigned                 h = Salt ^ 2166136261u;
    for ( const char *c = m_fragmentShaderFilename.c_str(); *c; ++c )
        h = ( h ^ static_cast<unsigned>( static_cast<unsigned char>( *c ) ) ) * 16777619u;
    h = ( h ^ m_activations ) * 16777619u;
    const auto next = [&h]()
    {
        h ^= h >> 13;
        h *= 0x5bd1e995u;
        h ^= h >> 15;
        return static_cast<float>( h & 0xffffu ) / 65535.f;
    };
    m_clockBaseT = 600.f * next();
    m_clockBaseA = 40.f * next();
    m_clockBaseR = 100.f * next();
    // The 3D chains' camera (flight start, hold times) from the same hash: under KALEIDO_SEED a sample of
    // rolls shows the same views in every run, so two shader versions can be compared picture by picture.
    m_cam.seed = ( h ^ 0x9e3779b9u ) | 1u;
    // the modulation's seed from the same hash (its patch is wired on the first frame, see applyModulation())
    m_modSeed = ( h ^ 0x85ebca6bu ) | 1u;
    m_modWired = false;
    std::fill( std::begin( m_modConstNow ), std::end( m_modConstNow ), 0.f );
    m_modKnobX.clear();
    m_clocksRolled = true;
}


void EffectShader::enableShader()
{
    ensureCompiled(); // lazy: compile on first use (see prepare())
    // A specialised variant chosen last frame takes over at the START of this
    // one, before setUniforms(), so every uniform of the frame goes to it.
    if ( m_specRevert )
    {
        m_specRevert = false;
        dropVariants( false );
    }
    if ( m_specNext )
    {
        if ( !m_genericProg )
            m_genericProg = m_shProgId;
        bindProgram( m_specNext );
        m_specBound = m_specNextKey;
        static const bool SpecLog = getenv( "KALEIDO_SPEC_LOG" ) != 0;
        if ( SpecLog )
            fprintf( stderr, "SPEC bind %u for %s\n", m_shProgId, fragmentName() );
        m_specNext = 0;
        m_specNextKey.clear();
    }
    glUseProgram( m_shProgId );
}

void EffectShader::bindProgram( GLuint prog )
{
    m_shProgId = prog;
    glUseProgram( prog );
    m_texPointUni1 = glGetUniformLocation( prog, "tex0" );
    m_texPointUni2 = glGetUniformLocation( prog, "tex1" );
    m_texSizeRcpUni = glGetUniformLocation( prog, "resolution" );
    m_timeUni = glGetUniformLocation( prog, "time" );
    m_interpolationUni = glGetUniformLocation( prog, "interpolation" );
    m_progressUni = glGetUniformLocation( prog, "sceneProgress" );
    m_sceneTimeUni = glGetUniformLocation( prog, "sceneTime" );
    for ( unsigned int i = 0; i < m_uniforms.size(); ++i )
        m_uniforms[i]->initUniform( prog );
    // every other location cache is keyed by the program id and refreshes
    // itself -- the walk's must not take the switch for a new activation
    m_walkProgSwap = true;
}

void EffectShader::dropVariants( bool release )
{
    if ( m_genericProg && m_shProgId != m_genericProg )
        bindProgram( m_genericProg );
    m_genericProg = 0;
    m_specBound.clear();
    m_specNext = 0;
    m_specNextKey.clear();
    m_specWait = 0.f;
    if ( release )
    {
        for ( auto &kv : m_specProgs )
            shaderProgramRelease( kv.second );
        m_specProgs.clear();
        m_specLru.clear();
    }
}


void EffectShader::setUniforms( double programTime, float interpolation, GLint texLoc1, GLint texLoc2 )
{
    // `time` relative to the activation (m_clockT0); a comparison run keeps its frozen moment.
    if ( m_clockT0 < -1.0e299 )
    {
        // (a scene is reset when it goes: its first showing had the clocks at 0 and the same drift in every show)
        if ( !m_clocksRolled && M_Voices )
            rollClocks();
        m_clockT0 = programTime;
    }
    const float time = ( M_FreezeTime >= 0.f ) ? static_cast<float>( programTime )
                                               : static_cast<float>( programTime - m_clockT0 ) + m_clockBaseT;
    m_exprTime = time;                      // formula layer reads this frame's time
    glUniform1i( m_texPointUni1, texLoc1 ); // combine unit 0, not to be confused with texId
    glUniform1i( m_texPointUni2, texLoc2 ); // combine unit 0, not to be confused with texId
    glUniform2f( m_texSizeRcpUni, static_cast<float>( m_width ), static_cast<float>( m_height ) );
    glUniform1f( m_timeUni, time );
    glUniform1f( m_interpolationUni, interpolation );
    m_lastInterp = interpolation;

    // sceneProgress: 0 at activation, 1 at the end of the rolled solo span.
    // The length is normally captured by resetParameters(), but the FIRST
    // effect the scheduler shows is never reset -- it is simply already
    // selected when the show starts -- so without this fallback that one
    // scene would divide by zero and sit at progress 0 forever. Found by
    // rendering a single-scene probe and watching sceneProgress never move.
    if ( m_soloAtReset <= 0.01f )
    {
        m_soloAtReset = static_cast<float>( m_timeSolo );
        if ( soloCap() > 0.01f && m_soloAtReset > soloCap() )
            m_soloAtReset = soloCap(); // same cap as resetParameters()
    }
    if ( m_activationTime < -0.9e9f )
        m_activationTime = time;
    if ( m_progressT0 < -0.9e9f )
        m_progressT0 = time - m_enterAt * m_soloAtReset;
    // The ramp does not stop dead at 1 (22.12.2026): the scene stays on screen for the whole fade that follows its
    // solo, and a camera that travels with the progress went from full speed to nothing in one frame -- SleeperHold's
    // 46 metres of aisle showed it as a jump.  The last 4 % run out softly instead, towards 1 and never quite there.
    m_sceneProgress = std::max( progressRamp( time ), 0.f );
    if ( m_sceneProgress > RampEaseFrom )
    {
        const float rest = 1.f - RampEaseFrom;
        m_sceneProgress = 1.f - rest * std::exp( -( m_sceneProgress - RampEaseFrom ) / rest );
    }
    if ( m_progressUni >= 0 )
        glUniform1f( m_progressUni, m_sceneProgress );

    // sceneTime: seconds SINCE THIS activation, unlike `time`, which runs
    // since program start and is never reset.  A camera pushed forward with
    // `time` through a world that exists only near the origin flies out of
    // it after minutes and shows nothing but background -- measured on a
    // scene with a structure of 0.19 at clock 0 and only 0.0005 at clock
    // 3600.  Written against sceneTime, such a flight starts anew at every
    // activation.
    m_lastSceneTime = time - m_activationTime;
    if ( M_FreezeTime >= 0.f ) // a comparison run: the scene stands at this moment
        m_lastSceneTime = M_FreezeTime;
    if ( m_sceneTimeUni >= 0 )
        glUniform1f( m_sceneTimeUni, m_lastSceneTime );


    for ( unsigned int i = 0; i < m_uniforms.size(); ++i )
        m_uniforms[i]->setUniform();

    m_timeSolo = getInterpolatedTime( m_minTimeSolo, m_maxTimeSolo );
    m_timeInterpolation = getInterpolatedTime( m_minTimeInterpolation, m_maxTimeInterpolation );
}


void EffectShader::startInterpolators()
{
    for ( unsigned int i = 0; i < m_uniforms.size(); ++i )
        m_uniforms[i]->startInterpolator();
}


void EffectShader::draw()
{
    if ( usesBake() )
        stepBake( m_exprTime, m_lastAudioForBake );
    if ( usesState() )
        stepState();
    // texMandelbrot always reads unit 35 (RenderPipeline.cpp binds the
    // compute result there -- see ComputeFX::stepMandelbrot()'s comment for
    // why this bypasses the generic cfxMask() unit table); same one-line-
    // per-draw pattern as texBake just above, no per-program location cache
    // needed for a single constant.
    if ( usesMandelbrot() )
    {
        GLint l_tex_mandelbrot = glGetUniformLocation( m_shProgId, "texMandelbrot" );
        if ( l_tex_mandelbrot >= 0 )
            glUniform1i( l_tex_mandelbrot, 35 );
    }
    if ( placeprobe::file() )
        probePlaces();
    else
        stepAudition();
    // A 2D scene that passes the photo's depth on (`// @depth`): gl_FragDepth lands only with the depth test on --
    // GL_ALWAYS, writes on for this draw, the state as it was afterwards.
    if ( writesDepth() )
    {
        const GLboolean test = glIsEnabled( GL_DEPTH_TEST );
        GLboolean       mask = GL_TRUE;
        GLint           func = GL_LESS;
        glGetBooleanv( GL_DEPTH_WRITEMASK, &mask );
        glGetIntegerv( GL_DEPTH_FUNC, &func );
        glEnable( GL_DEPTH_TEST );
        glDepthFunc( GL_ALWAYS );
        glDepthMask( GL_TRUE );
        drawWindow();
        glDepthMask( mask );
        glDepthFunc( static_cast<GLenum>( func ) );
        if ( !test )
            glDisable( GL_DEPTH_TEST );
        return;
    }
    drawWindow();
}

bool EffectShader::writesDepth()
{
    if ( !m_glReady || m_shProgId == 0 )
        return false;
    if ( m_writesDepthProg == m_shProgId )
        return m_writesDepth;
    m_writesDepthProg = m_shProgId;
    m_writesDepth = false;
    m_hdrCap = 0.f;
    const char *file = fragmentFile(); // null for a program built from source in memory (no file to read)
    if ( !file )
        return false;
    std::istringstream src( textFileRead( file ) );
    for ( std::string line; std::getline( src, line ); )
    {
        while ( !line.empty() && ( line.back() == '\r' || line.back() == ' ' || line.back() == '\t' ) )
            line.pop_back();
        if ( line == "// @depth" )
            m_writesDepth = true;
        else if ( line.rfind( "// @hdrcap ", 0 ) == 0 ) // the light cap with 16-bit intermediates (hdrCap())
            m_hdrCap = std::max( 0.f, static_cast<float>( std::atof( line.c_str() + 11 ) ) );
    }
    return m_writesDepth;
}

float EffectShader::hdrCap()
{
    writesDepth(); // one read of the source fills both
    return m_hdrCap;
}


void EffectShader::drawWindow()
{
    // Core profile: fullscreen triangle via the shared Fullscreen.vert
    // (the VAO lives in RenderPipeline.cpp — one empty VAO for all passes).
    extern GLuint fullscreenVAO();
    glClear( GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT );
    glBindVertexArray( fullscreenVAO() );
    glDrawArrays( GL_TRIANGLES, 0, 3 );
    glBindVertexArray( 0 );
}


/**  Sets up the GLSL runtime and creates shader.
 *
 * Compiles the vertex+fragment program (setShaders), resolves the common
 * uniform locations, and lets every already-registered Uniform resolve its
 * own location.
 **/
void EffectShader::initUniforms( int width, int height )
{
    m_width = width;
    m_height = height;

    // A 3D lab forges its geometry variants: start the helper while this lab is
    // being prepared (the warm-up), not in its first frames -- its own GL
    // context costs the app a short stutter (ShaderForge.h).
    if ( m_chain3D )
        shaderForgeStartHelper();

    // Entry drain: whatever this reports happened BEFORE initUniforms, not in
    // it. The old label ("loadShader 1") read as an accusation against the
    // shader being loaded and cost real time chasing that.
    checkGLErrors( "entry of initUniforms" );

    // load and compile shader
    m_shProgId = setShaders( m_vertexShaderFilename.c_str(), fragmentFile() );
    m_texPointUni1 = glGetUniformLocation( m_shProgId, "tex0" );
    m_texPointUni2 = glGetUniformLocation( m_shProgId, "tex1" );
    m_texSizeRcpUni = glGetUniformLocation( m_shProgId, "resolution" );
    m_timeUni = glGetUniformLocation( m_shProgId, "time" );
    m_interpolationUni = glGetUniformLocation( m_shProgId, "interpolation" );
    m_progressUni = glGetUniformLocation( m_shProgId, "sceneProgress" );
    m_sceneTimeUni = glGetUniformLocation( m_shProgId, "sceneTime" );



    for ( unsigned int i = 0; i < m_uniforms.size(); ++i )
        m_uniforms[i]->initUniform( m_shProgId );

    checkGLErrors( "loadShader 2" );
}


/**  Extremely useful debugging function: when developing, make sure to call this after almost every GL call.
 *
 * The label (see the declaration in EffectShader.h for the parameter list) is a short tag for the checkpoint, printed
 * with the error message.
 **/
void EffectShader::checkGLErrors( const char *label )
{
    GLenum err_code = glGetError();
    if ( err_code == GL_NO_ERROR )
        return;

    // gluErrorString returns NULL for codes it does not know (newer GL) —
    // fputs(NULL) crashed the app the moment such an error occurred.
    const char *msg = reinterpret_cast<const char *>( gluErrorString( err_code ) );
    // "noticed at", not "in": glGetError drains a GLOBAL queue, so the label
    // names the checkpoint that FOUND the error, not the call that raised it.
    // The cause lies between the previous checkpoint and this one -- and since
    // RenderPipeline::checkGLErrors() is a no-op unless KALEIDO_GL_DEBUG is
    // set, in a normal run "the previous checkpoint" can be a long way back,
    // in another subsystem entirely. Reading the label as a location has sent
    // debugging down the wrong path here more than once.
    fprintf( stderr, "OpenGL ERROR: %s (0x%04x, noticed at: %s; raised before "
                     "this checkpoint, not necessarily here)\n",
             msg ? msg : "?", static_cast<unsigned>( err_code ), label ? label : "?" );
}


// LATE REGISTRATION: initUniforms() binds each Uniform's GL location exactly
// once, at compile time.  A Uniform added AFTER the program was compiled (the
// editor's Scene3DPreview registers ranges right after setShader()) therefore
// never got a location and its per-frame upload silently no-opped — every
// per-activation param sat at GLSL's 0.0 in the whole scene3d preview, which
// degenerated camera-height/extent scenes (Ocean at swell 0 from eye level =
// black) and skewed the metric scan.  Binding immediately when a program
// already exists fixes that; in the shipped app registration happens BEFORE
// the compile, so m_shProgId is 0 here and nothing changes.
void EffectShader::addUniform( const std::string &name, float minf, float maxf )
{
    Uniform *u = new Uniform( name, BASE_TYPE_FLOAT );
    u->setMinMax( minf, maxf );
    u->resetParameters();
    m_uniforms.push_back( u );
    if ( m_shProgId )
        u->initUniform( m_shProgId );
}

void EffectShader::addUniform( const std::string &name, int minf, int maxf )
{
    Uniform *u = new Uniform( name, BASE_TYPE_INT );
    u->setMinMax( minf, maxf );
    u->resetParameters();
    m_uniforms.push_back( u );
    if ( m_shProgId )
        u->initUniform( m_shProgId );
}

void EffectShader::addUniform( const std::string &name, float pro )
{
    Uniform *u = new Uniform( name, BASE_TYPE_BOOL );
    u->setProbability( pro );
    u->resetParameters();
    m_uniforms.push_back( u );
    if ( m_shProgId )
        u->initUniform( m_shProgId );
}



void EffectShader::addUniformInterpolator( const std::string &name, float interpolatorMinMinf,
                                           float interpolatorMinMaxf,
                                           float interpolatorMaxMinf,
                                           float interpolatorMaxMaxf )
{
    Uniform *u = new Uniform( name, BASE_TYPE_INTERPOLATOR_FLOAT );
    u->setInterpolator( interpolatorMinMinf, interpolatorMinMaxf, interpolatorMaxMinf, interpolatorMaxMaxf,
                        static_cast<float>( m_timeSolo + 2 * m_timeInterpolation ) );
    u->resetParameters();
    m_uniforms.push_back( u );
    if ( m_shProgId )
        u->initUniform( m_shProgId );
}




unsigned int EffectShader::getTimeSolo() const
{
    return m_timeSolo; // getInterpolatedTime( m_minTimeSolo, m_maxTimeSolo );
}

unsigned int EffectShader::getTimeInterpolation() const
{

    return m_timeInterpolation; // getInterpolatedTime( m_minTimeInterpolation, m_maxTimeInterpolation );
}


unsigned int EffectShader::getInterpolatedTime( unsigned int minTime, unsigned int maxTime )
{
    // min == max in the config would be rand() % 0 → integer div-by-zero crash.
    return ( maxTime > minTime ) ? minTime + ( rand() % ( maxTime - minTime ) ) : minTime;
}


// ---------------------------------------------------------------------------
// applyAudioFeatures
// Called after setUniforms() while the shader program is still active.
//
// IMPORTANT – why we no longer scale speed/speedTunnel here:
//   Those uniforms are multiplied by the absolute 'time' uniform inside the
//   shaders (phase = time*speed).  Scaling them per-frame therefore remapped
//   the WHOLE accumulated phase every time the audio changed, producing large
//   discontinuous jumps – the "wild flicker".  Audio-driven motion is now
//   delivered as pre-integrated, continuous phase offsets (audioPhase /
//   audioAdvance), computed once per frame in RenderPipeline::paint().  The base
//   speed/speedTunnel uniforms keep advancing smoothly and untouched.
//
// This function only uploads dedicated audio uniforms.  glGetUniformLocation
// returns -1 for any uniform a shader does not declare, so the corresponding
// upload is silently skipped (e.g. plain combine shaders react to nothing).
// ---------------------------------------------------------------------------
// Audio-uniform name table for the per-program location cache below
// (indices = the AL_* enum; order must match).
namespace
{
/** Slot of each audio uniform in the per-program location cache; AL_COUNT is the number of slots. */
enum AudioLocE
{
    AL_PHASE,
    AL_ADVANCE,
    AL_BEAT,
    AL_LEVEL,
    AL_SIDES,
    AL_SIDESNEXT,
    AL_SIDESMIX,
    AL_FLIP,
    AL_CENTROID,
    AL_FLUX,
    AL_SUBBASS,
    AL_BASS,
    AL_LOWMID,
    AL_MID,
    AL_UPPERMID,
    AL_HIGH,
    AL_ROLLOFF,
    AL_SPREAD,
    AL_MODE,
    AL_PITCH,
    AL_AROUSAL,
    AL_VALENCE,
    AL_HCDF,
    AL_ROUGH,
    AL_SHARP,
    AL_ONSET,
    AL_DOWNBEAT,
    AL_BEATPH,
    AL_STEREO,
    AL_DPITCH,
    AL_MUSIC,
    AL_STBANDL,
    AL_STBANDR,
    AL_CHROMA,
    AL_SWELL,
    AL_BARPH,
    AL_AMBIENT,
    AL_KICK,
    AL_SNARE,
    AL_HAT,
    AL_SPECTRUM,
    AL_TEXSIM,
    AL_TEXFLUID,
    AL_BUILDUP,
    AL_DROP,
    AL_WAVE,
    AL_BASSREL,
    AL_MIDREL,
    AL_TREBREL,
    AL_DAYPHASE,
    AL_TEXSMOKE3D,
    AL_CHROMA12,
    AL_FLATNESS,
    AL_ZCR,
    AL_TEXSSM,
    AL_SSMHEAD,
    AL_SSMFILL,
    AL_TEXPHYS,
    AL_FADEOUT,
    AL_MELODY,
    AL_MELODYHEAD,
    AL_TEXSPECTRO,
    AL_SPECTROHEAD,
    AL_SPECTROFILL,
    AL_TEXDEPTH0,
    AL_TEXDEPTH1,
    AL_DEPTHVALID,
    AL_NEARFAR,
    AL_TANHALFFOV,
    AL_TEXSHADOW,
    AL_LIGHTM,
    AL_SHADOWPASS,
    AL_LIGHTDIR,
    AL_SHADOWTEXEL,
    AL_OITPASS,
    AL_SHADOWEXTENT,
    AL_TEXSHADOW2,
    AL_LIGHTM2,
    AL_SHADOWPASS2,
    AL_LIGHTDIR2,
    AL_TEXPREVFRAME,
    // audioAdvance since THIS activation.  `audioAdvance` itself is an
    // integrator without an upper bound (m_audioAdvance += dt * advRate) and
    // is therefore -- like `time` -- good only as a phase, not as a position.
    // The counterpart of `sceneTime`, so that a scene can keep its flight
    // music-driven without flying away from it.
    AL_SCENEADVANCE,
    // The MELODY pitch (HPS from 150 Hz), so that a scene gets the melody
    // instead of the root; audioPitch stays the dominant tone.
    AL_MELODYPITCH,
    // The 8-bar phrase: position 0..1 and seconds to the next boundary (= the
    // predicted drop).  For scenes that count towards the drop.
    AL_PHRASEPOS,
    AL_PHRASELEFT,
    AL_SECTIONID,
    AL_SECTIONPREV,
    AL_SECTIONAGE,
    AL_SECTIONKNOWN,
    AL_SECTIONCOUNT,
    AL_MELODYPHASE,
    // The harmony's advance (AudioFeatures::harmAdvance): what a scene adds to
    // a phase where it used to add the harmonic-change pulse.
    AL_HARMADVANCE,
    // How sure the analysis is that a melody sounds (AudioFeatures::melodyConf).
    AL_MELODYCONF,
    // The second photo (17.10.2026): the photo shown before the current one, in two slots the host fades between
    // (RenderPipeline::takePhotoB()), for scenes that set two pictures against each other.
    AL_TEXPHOTOB0,
    AL_TEXPHOTOB1,
    AL_PHOTOBMIX,
    // The photo's depth and subject (26.11.2026, PhotoDepth.h): the map rides in the photos' alpha channel.
    AL_PHOTODEPTHAMT,
    AL_PHOTOFOCUS,
    AL_PHOTOSUBJECT,
    // Plan T2/T3: where a 2D scene lays the photo's depth (window depths), and which scene slot's depth is a photo's.
    AL_PHOTODEPTHWIN,
    AL_DEPTHPHOTO,
    AL_PHOTOMASK,
    // Where the weight of the sound sits, -1 left .. +1 right, slow (AudioFeatures::stereoBalance; plan 26.11.2026).
    AL_STEREOBAL,
    // The three slow bands (AudioFeatures::bassSlow ...): what geometry may follow beside the swell.
    AL_BASSSLOW,
    AL_MIDSLOW,
    AL_HIGHSLOW,
    // The spectrum slowed (AudioFeatures::spectrumSlow): what a shape built from the bands may follow.
    AL_SPECTRUMSLOW,
    // The drop's envelope with an eased rise (AudioFeatures::dropSlow): what a shape staged on the drop may follow.
    AL_DROPSLOW,
    // The parts of a fade's two scenes (FrameParts.h), for the transitions of the group `motif`.
    AL_TEXPARTSA,
    AL_TEXPARTSB,
    AL_COUNT
};
/** The audio uniforms' names, indexed by AudioLocE (the order must match). */
const char *kAudioLocNames[AL_COUNT] = {
    "audioPhase", "audioAdvance", "audioBeat", "audioLevel", "sides",
    "sidesNext", "sidesMix",
    "audioFlip", "audioCentroid", "audioFlux", "audioSubBass", "audioBass",
    "audioLowMid", "audioMid", "audioUpperMid", "audioHigh", "audioRolloff",
    "audioSpread", "audioMode", "audioPitch", "audioArousal", "audioValence",
    "audioHarmChange", "audioRoughness", "audioSharpness", "audioOnset",
    "audioDownbeat", "audioBeatPhase", "audioStereo", "audioDeltaPitch",
    "audioMusic", "audioStereoL", "audioStereoR", "audioChromaHue",
    "audioSwell", "audioBarPhase", "audioAmbient", "audioKick", "audioSnare",
    "audioHat", "audioSpectrum", "texSim", "texFluid",
    "audioBuildUp", "audioDrop", "audioWave", "audioBassRel", "audioMidRel",
    "audioTrebRel", "dayPhase", "texSmoke3D", "audioChroma", "audioFlatness",
    "audioZCR", "texSSM", "ssmHead", "ssmFill", "texPhysarum",
    "audioFadeOut", "audioMelody", "audioMelodyHead",
    "texSpectro", "spectroHead", "spectroFill",
    "texDepth0", "texDepth1", "depthValid", "nearFar", "tanHalfFov",
    "texShadow", "lightM", "shadowPass", "lightDir", "shadowTexel",
    "oitPass", "shadowExtent",
    "texShadow2", "lightM2", "shadowPass2", "lightDir2", "texPrevFrame",
    "sceneAdvance", // the order MUST match the AL_ enum (Tools/check_enum_tables.py)
    "audioMelodyPitch",
    "audioPhrasePos", "audioPhraseLeft",
    "audioSectionId", "audioSectionPrev", "audioSectionAge", "audioSectionKnown", "audioSectionCount",
    "audioMelodyPhase", "audioHarmAdvance", "audioMelodyConf",
    "texPhotoB0", "texPhotoB1", "photoBMix",
    "photoDepthAmt", "photoFocus", "photoSubject",
    "photoDepthWin", "depthPhoto", "photoMask",
    "audioStereoBal",
    "audioBassSlow", "audioMidSlow", "audioHighSlow", "audioSpectrumSlow", "audioDropSlow",
    "texPartsA", "texPartsB" };
}

// ---------------------------------------------------------------------------
// KALEIDO_UNIFORM_LOG=<file> (03.12.2026): the audio uniforms the shaders got, one CSV line a frame -- the time on
// the frame clock, then every scalar of the table above by its name (a uniform that is an array or a vector stays
// empty).  A picture that jumps has either an input that jumped or a formula that turns a smooth input into a
// jump; the bench (Tools/jump_screen.py) sees the picture, this log the inputs.  Tools/uniform_steps.py reads it.
// ---------------------------------------------------------------------------
namespace
{
/** The log's file and the values kept since its last line. */
struct UniformLogS
{
    FILE *file = nullptr; ///< The CSV, or null: no log wanted (or the file could not be opened).
    bool  tried = false;  ///< The environment was asked.
    bool  any = false;    ///< A value was kept since the last line.
    float v[AL_COUNT];    ///< The values by slot; NaN: not set since the last line.
};
UniformLogS UniformLog; ///< The one log of the process.

/**  Where applyAudioFeatures() keeps the uniforms' values for the log.
 *
 * @return
 *   The store (AL_COUNT floats) while KALEIDO_UNIFORM_LOG names a file that could be opened, else null.
 **/
float *uniformLogStore()
{
    if ( !UniformLog.tried )
    {
        UniformLog.tried = true;
        const char *e = getenv( "KALEIDO_UNIFORM_LOG" );
        UniformLog.file = e ? fopen( e, "w" ) : nullptr;
        if ( UniformLog.file )
        {
            fputs( "t", UniformLog.file );
            for ( int i = 0; i < AL_COUNT; ++i )
                fprintf( UniformLog.file, ",%s", kAudioLocNames[i] );
            fputc( '\n', UniformLog.file );
            for ( float &x : UniformLog.v )
                x = std::numeric_limits<float>::quiet_NaN();
        }
    }
    return UniformLog.file ? UniformLog.v : nullptr;
}

/**  Uploads one scalar audio uniform if the program has it, and keeps its value for the log if one is written.
 *
 * @param locs  The program's uniform locations by slot. (in)
 * @param kept  The log's store, or null. (in/out)
 * @param id    The uniform's slot (AL_...). (in)
 * @param v     Its value. (in)
 **/
inline void putAudio( const GLint *locs, float *kept, int id, float v )
{
    if ( kept )
        kept[id] = v;
    if ( locs[id] >= 0 )
        glUniform1f( locs[id], v );
}
} // namespace

void EffectShader::flushUniformLog( double seconds )
{
    if ( !UniformLog.file || !UniformLog.any )
        return;
    fprintf( UniformLog.file, "%.4f", seconds );
    for ( float &x : UniformLog.v )
    {
        if ( std::isnan( x ) )
            fputc( ',', UniformLog.file );
        else
            fprintf( UniformLog.file, ",%.6g", x );
        x = std::numeric_limits<float>::quiet_NaN();
    }
    fputc( '\n', UniformLog.file );
    UniformLog.any = false;
    static unsigned lines = 0;
    if ( ( ++lines & 255u ) == 0 )
        fflush( UniformLog.file );
}

void EffectShader::applyAudioFeatures( const AudioFeatures &features )
{
    // The location cache must hold every AL_ entry: at 96 slots the photo depth's uniforms (26.11.2026) overran it.
    static_assert( AL_COUNT <= sizeof( AudioLocCache::L ) / sizeof( GLint ), "AudioLocCache::L is too small" );
    // The music's accumulators relative to this activation (see m_clockT0): exact, and small however long the show.
    if ( m_clockA0 < -1.0e299 )
    {
        m_clockA0 = features.audioAdvanceD;
        m_clockR0 = features.audioRotPhaseD;
        m_clockH0 = features.harmAdvanceD;
    }
    m_audioSeen = features;
    m_audioSeen.audioAdvance = static_cast<float>( features.audioAdvanceD - m_clockA0 ) + m_clockBaseA;
    m_audioSeen.audioRotPhase = static_cast<float>( features.audioRotPhaseD - m_clockR0 ) + m_clockBaseR;
    m_audioSeen.harmAdvance = static_cast<float>( features.harmAdvanceD - m_clockH0 );
    const AudioFeatures &f = m_audioSeen;

    // KALEIDO_KNOB_LOG=<file>: one line per frame and shader with its clocks, the slow audio signals and every knob's
    // value -- to find which input moved when a picture jumped (LayerCutLab's layers, 02.12.2026).
    {
        static FILE *klog = []
        {
            const char *e = getenv( "KALEIDO_KNOB_LOG" );
            return e ? fopen( e, "w" ) : nullptr;
        }();
        if ( klog )
        {
            fprintf( klog, "%s act=%u sceneTime=%.4f advance=%.5f phase=%.5f swell=%.4f spread=%.4f secId=%d",
                     fragmentName(), m_activations, m_lastSceneTime, f.audioAdvance, f.audioRotPhase, f.swell,
                     f.spectralSpread, f.sectionId );
            // What a scene does not decide itself (03.12.2026): its `interpolation` (the photos' cross-fade for a
            // scene, the fade's weight for a transition or a depth overlay), the two photo slots' depth as the
            // shaders get it, the second photo's fade, and the fast light (kick, beat) -- a hit of the screening
            // that no knob explains is one of these or the scene's own clock.
            fprintf( klog, " mix=%.4f map=%.2f/%.2f dvalid=%.2f/%.2f dphoto=%.0f/%.0f bmix=%.3f kick=%.3f beat=%.3f",
                     m_lastInterp, M_PhotoDepthAmt[0], M_PhotoDepthAmt[1], M_DepthValid[0], M_DepthValid[1],
                     M_DepthPhoto[0], M_DepthPhoto[1], M_PhotoBMix, f.onsetKick, f.beatDecay );
            for ( const Uniform *u : m_uniforms )
                fprintf( klog, " %s=%.5f", u->getName().c_str(), u->snapshotValue() );
            fputc( 10, klog );
        }
    }

    // Cached for stepBake(), called later from draw() -- which, unlike this
    // function, takes no AudioFeatures parameter.
    m_lastAudioForBake = f;

    // Chain labs: the music steers the walk (no-op for every other shader).
    stepChainWalk( f );
    stepChainCam( f );
    if ( !m_compileFile.empty() && m_glReady )
    {
        const auto began = std::chrono::steady_clock::now();
        stepTrial();
        const std::chrono::duration<double, std::milli> took = std::chrono::steady_clock::now() - began;
        m_trial.worst = std::max( m_trial.worst, took.count() );
    }
    if ( !m_compileFile.empty() && m_glReady )
    {
        if ( m_chain3D )
            runChain3D( f );
        else
            runChainPasses( f );
    }

    // Per-program LOCATION CACHE: this used to perform ~45 string-keyed
    // glGetUniformLocation lookups per shader per FRAME - the single biggest
    // CPU cost in the render loop.  Locations are looked up once per program
    // and auto-refresh when the program id changes (recompile / hot reload).
    if ( m_audioLocs.progId != m_shProgId )
    {
        for ( int i = 0; i < AL_COUNT; ++i )
            m_audioLocs.L[i] = glGetUniformLocation( m_shProgId, kAudioLocNames[i] );
        m_audioLocs.progId = m_shProgId;

        m_powerUniform = nullptr;
        for ( Uniform *u : m_uniforms )
            if ( u->getName() == "power" )
            {
                m_powerUniform = u;
                break;
            }
    }
    const GLint *locs = m_audioLocs.L;
    float *const kept = uniformLogStore(); // KALEIDO_UNIFORM_LOG: the values, kept for flushUniformLog()
    if ( kept )
        UniformLog.any = true;

    // Live-modulate this scene's own "power" (superellipse/fold exponent)
    // with the beat/ambient-driven powerScale -- safe because it is a plain
    // per-frame shape parameter, not integrated over time like speed/
    // speedTunnel (see the big comment above on why those stay untouched).
    if ( m_powerUniform )
        m_powerUniform->setGLValueScaled( f.powerScale );

    // The drums as the shaders' light gets them: rounded by one more stage (AudioFeatures::kickVis, 03.12.2026).
    putAudio( locs, kept, AL_KICK, f.kickVis );
    putAudio( locs, kept, AL_SNARE, f.snareVis );
    putAudio( locs, kept, AL_HAT, f.hatVis );
    putAudio( locs, kept, AL_AROUSAL, f.arousal );
    putAudio( locs, kept, AL_VALENCE, f.valence );
    putAudio( locs, kept, AL_HCDF, f.harmonicChange );
    putAudio( locs, kept, AL_ROUGH, f.roughness );
    putAudio( locs, kept, AL_SHARP, f.sharpness );
    putAudio( locs, kept, AL_ONSET, f.onsetVis );
    putAudio( locs, kept, AL_DOWNBEAT, f.downbeatVis );
    putAudio( locs, kept, AL_BEATPH, f.beatPhase );
    putAudio( locs, kept, AL_STEREO, f.stereoWidth );
    putAudio( locs, kept, AL_DPITCH, f.deltaPitch );
    putAudio( locs, kept, AL_MUSIC, f.musicPresence );
    if ( locs[AL_STBANDL] >= 0 )
        glUniform3f( locs[AL_STBANDL], f.stereoLowL, f.stereoMidL, f.stereoHighL );
    if ( locs[AL_STBANDR] >= 0 )
        glUniform3f( locs[AL_STBANDR], f.stereoLowR, f.stereoMidR, f.stereoHighR );
    putAudio( locs, kept, AL_CHROMA, f.chromaHue );
    putAudio( locs, kept, AL_SWELL, f.swell );
    putAudio( locs, kept, AL_BARPH, f.barPhase );
    putAudio( locs, kept, AL_AMBIENT, f.ambientFactor );
    if ( locs[AL_SPECTRUM] >= 0 )
        glUniform1fv( locs[AL_SPECTRUM], AudioFeatures::SpectrumBands, f.spectrum );
    if ( locs[AL_SPECTRUMSLOW] >= 0 )
        glUniform1fv( locs[AL_SPECTRUMSLOW], AudioFeatures::SpectrumBands, f.spectrumSlow );
    if ( locs[AL_WAVE] >= 0 )
        glUniform1fv( locs[AL_WAVE], AudioFeatures::WavePoints, f.wave );
    putAudio( locs, kept, AL_BASSREL, f.bassRel );
    putAudio( locs, kept, AL_MIDREL, f.midRel );
    putAudio( locs, kept, AL_TREBREL, f.trebRel );
    putAudio( locs, kept, AL_DAYPHASE, f.dayPhase );
    if ( locs[AL_CHROMA12] >= 0 )
        glUniform1fv( locs[AL_CHROMA12], 12, f.chromaVis ); // (AudioFeatures::chromaVis, 03.12.2026)
    putAudio( locs, kept, AL_FADEOUT, f.fadeOut );
    if ( locs[AL_MELODY] >= 0 )
        glUniform1fv( locs[AL_MELODY], AudioFeatures::MelodyLen, f.melody );
    putAudio( locs, kept, AL_MELODYHEAD, f.melodyHead );
    putAudio( locs, kept, AL_MELODYPHASE, f.melodyPhase );
    putAudio( locs, kept, AL_HARMADVANCE, f.harmAdvance );
    putAudio( locs, kept, AL_MELODYCONF, f.melodyConf );
    putAudio( locs, kept, AL_FLATNESS, f.spectralFlatness );
    putAudio( locs, kept, AL_ZCR, f.zeroCrossingRate );

    // ---- MODULATION: the free knobs and constants move (Modulation.h) ----
    applyModulation( f );

    // ---- FORMULA LAYER: evaluate the preset's <expr> mappings ----
    // Runs AFTER the random <float> params (setUniforms), so a formula on
    // the same uniform name deliberately takes over.
    if ( !m_exprs.empty() )
    {
        float v[ExprVars::V_COUNT];
        fillExprVars( f, m_exprTime, m_exprSeeds, v );
        v[ExprVars::V_PROGRESS] = m_sceneProgress;

        for ( ExprEntry &e : m_exprs )
        {
            if ( e.progId != m_shProgId )
            {
                e.loc = glGetUniformLocation( m_shProgId, e.name.c_str() );
                e.progId = m_shProgId;
            }
            if ( e.loc >= 0 && e.prog.valid() )
                glUniform1f( e.loc, e.prog.eval( v ) );
        }

        // ---- 2D CAMERA RIG: formulas named rig2Roll/rig2Zoom/rig2X/rig2Y
        // (absolute) and rig2…V (rates, HOST-INTEGRATED so audio-varying
        // rates are jump-free) are not shader uniforms — RenderPipeline reads
        // the result via rig2() and runs the Engine/Rig2D.frag transform pass
        // over this scene's finished frame.  Rates integrate once per FRAME
        // (m_exprTime is per-frame; guard against multiple passes).
        m_rig2Active = false;
        float              absv[4] = { 0, 0, 0, 0 }; // roll zoom x y
        float              vel[4] = { 0, 0, 0, 0 };
        static const char *Abs2[4] = { "rig2Roll", "rig2Zoom", "rig2X", "rig2Y" };
        static const char *Vel2[4] = { "rig2RollV", "rig2ZoomV", "rig2XV", "rig2YV" };
        for ( ExprEntry &e : m_exprs )
        {
            if ( !e.prog.valid() )
                continue;
            for ( int i = 0; i < 4; ++i )
            {
                if ( e.name == Abs2[i] )
                {
                    absv[i] = e.prog.eval( v );
                    m_rig2Active = true;
                }
                if ( e.name == Vel2[i] )
                {
                    vel[i] = e.prog.eval( v );
                    m_rig2Active = true;
                }
            }
        }
        if ( m_rig2Active )
        {
            if ( m_exprTime != m_rig2LastT )
            {
                float dt = m_exprTime - m_rig2LastT;
                if ( dt < 0.f || dt > 0.1f )
                    dt = 0.f; // activation / reset
                for ( int i = 0; i < 4; ++i )
                    m_rig2Acc[i] += vel[i] * dt;
                m_rig2LastT = m_exprTime;
            }
            for ( int i = 0; i < 4; ++i )
                m_rig2[i] = absv[i] + m_rig2Acc[i];
        }
    }
    if ( locs[AL_TEXSIM] >= 0 )
        glUniform1i( locs[AL_TEXSIM], 7 ); // RD field (unit 7)
    if ( locs[AL_TEXFLUID] >= 0 )
        glUniform1i( locs[AL_TEXFLUID], 8 ); // fluid dye (unit 8)
    if ( locs[AL_TEXSMOKE3D] >= 0 )
        glUniform1i( locs[AL_TEXSMOKE3D], 9 ); // smoke/fire volume (unit 9)
    if ( locs[AL_TEXSSM] >= 0 )
        glUniform1i( locs[AL_TEXSSM], 10 ); // self-similarity matrix
    if ( locs[AL_TEXPHYS] >= 0 )
        glUniform1i( locs[AL_TEXPHYS], 11 ); // Physarum trail map
    // Unit 28 sits above the ComputeFX block (12..27).  A shader only ever has
    // a handful of these active at once, so the per-stage unit limit is never
    // the binding constraint — the numbering just has to stay collision-free.
    if ( locs[AL_TEXSPECTRO] >= 0 )
        glUniform1i( locs[AL_TEXSPECTRO], 28 ); // spectrogram history
    // Unit 34: last frame's fully composited image (RenderPipeline binds
    // m_texTrail[1-m_trailIdx] there once per frame, before any scene draws,
    // since the trails pass itself hasn't swapped m_trailIdx for this frame
    // yet). Opt-in the same way as texSim/texSpectro -- just declare it.
    if ( locs[AL_TEXPREVFRAME] >= 0 )
        glUniform1i( locs[AL_TEXPREVFRAME], 34 );
    // Units 38/39: the second photo's two slots, mixed by photoBMix (RenderPipeline binds them with the photos).
    if ( locs[AL_TEXPHOTOB0] >= 0 )
        glUniform1i( locs[AL_TEXPHOTOB0], PhotoBUnit );
    if ( locs[AL_TEXPHOTOB1] >= 0 )
        glUniform1i( locs[AL_TEXPHOTOB1], PhotoBUnit + 1 );
    putAudio( locs, kept, AL_PHOTOBMIX, M_PhotoBMix );
    // The photo's depth (alpha of tex0/tex1) and subject, per slot (RenderPipeline::updateImageState()).
    if ( locs[AL_PHOTODEPTHAMT] >= 0 )
        glUniform2f( locs[AL_PHOTODEPTHAMT], M_PhotoDepthAmt[0], M_PhotoDepthAmt[1] );
    if ( locs[AL_PHOTOFOCUS] >= 0 )
        glUniform4f( locs[AL_PHOTOFOCUS], M_PhotoFocus[0], M_PhotoFocus[1], M_PhotoFocus[2], M_PhotoFocus[3] );
    if ( locs[AL_PHOTOSUBJECT] >= 0 )
        glUniform4f( locs[AL_PHOTOSUBJECT], M_PhotoSubject[0], M_PhotoSubject[1], M_PhotoSubject[2],
                     M_PhotoSubject[3] );
    if ( locs[AL_PHOTODEPTHWIN] >= 0 )
        glUniform2f( locs[AL_PHOTODEPTHWIN], windowDepth( M_PhotoDepthDist[0] ), windowDepth( M_PhotoDepthDist[1] ) );
    if ( locs[AL_DEPTHPHOTO] >= 0 )
        glUniform2f( locs[AL_DEPTHPHOTO], M_DepthPhoto[0], M_DepthPhoto[1] );
    if ( locs[AL_PHOTOMASK] >= 0 )
        glUniform2f( locs[AL_PHOTOMASK], M_PhotoMask[0], M_PhotoMask[1] );
    // The fade's two scenes cut into parts: RenderPipeline binds the maps (renderTransitionPass()).
    if ( locs[AL_TEXPARTSA] >= 0 )
        glUniform1i( locs[AL_TEXPARTSA], FrameParts::UnitA );
    if ( locs[AL_TEXPARTSB] >= 0 )
        glUniform1i( locs[AL_TEXPARTSB], FrameParts::UnitA + 1 );
    // The two scene depth buffers, as the combine stage sees them.  depthValid
    // says whether each one actually holds a 3D scene's geometry — a 2D effect
    // leaves the far plane there, and a depth-driven combine has to know the
    // difference between "everything is far away" and "there is no depth".
    if ( locs[AL_TEXDEPTH0] >= 0 )
        glUniform1i( locs[AL_TEXDEPTH0], 29 );
    if ( locs[AL_TEXDEPTH1] >= 0 )
        glUniform1i( locs[AL_TEXDEPTH1], 30 );
    if ( locs[AL_DEPTHVALID] >= 0 )
        glUniform2f( locs[AL_DEPTHVALID],
                     M_DepthValid[0], M_DepthValid[1] );
    if ( locs[AL_NEARFAR] >= 0 )
        glUniform2f( locs[AL_NEARFAR],
                     SceneNear, SceneFar );
    putAudio( locs, kept, AL_TANHALFFOV, SceneTanHalfFovY );
    if ( locs[AL_TEXSHADOW] >= 0 )
        glUniform1i( locs[AL_TEXSHADOW], 31 );
    if ( locs[AL_LIGHTM] >= 0 )
        glUniformMatrix4fv( locs[AL_LIGHTM], 1, GL_FALSE, M_LightM );
    putAudio( locs, kept, AL_SHADOWPASS, M_ShadowPass );
    if ( locs[AL_LIGHTDIR] >= 0 )
        glUniform3f( locs[AL_LIGHTDIR], M_LightDir[0],
                     M_LightDir[1], M_LightDir[2] );
    putAudio( locs, kept, AL_SHADOWTEXEL, 1.f / 2048.f );
    putAudio( locs, kept, AL_OITPASS, M_OitPass );
    putAudio( locs, kept, AL_SHADOWEXTENT, M_ShadowExtent );
    // Second, independent shadow-casting light (see usesShadow2()). Shares
    // shadowExtent/shadowTexel with light 1 (same box, same map resolution).
    if ( locs[AL_TEXSHADOW2] >= 0 )
        glUniform1i( locs[AL_TEXSHADOW2], 32 );
    if ( locs[AL_LIGHTM2] >= 0 )
        glUniformMatrix4fv( locs[AL_LIGHTM2], 1, GL_FALSE, M_LightM2 );
    putAudio( locs, kept, AL_SHADOWPASS2, M_ShadowPass2 );
    if ( locs[AL_LIGHTDIR2] >= 0 )
        glUniform3f( locs[AL_LIGHTDIR2], M_LightDir2[0],
                     M_LightDir2[1], M_LightDir2[2] );
    putAudio( locs, kept, AL_SSMHEAD, f.ssmHead );
    putAudio( locs, kept, AL_SSMFILL, f.ssmFill );
    putAudio( locs, kept, AL_SPECTROHEAD, f.spectroHead );
    putAudio( locs, kept, AL_SPECTROFILL, f.spectroFill );
    putAudio( locs, kept, AL_BUILDUP, f.buildUp );
    putAudio( locs, kept, AL_DROP, f.dropVis );
    putAudio( locs, kept, AL_DROPSLOW, f.dropSlow );
    putAudio( locs, kept, AL_PHASE, f.audioRotPhase );
    putAudio( locs, kept, AL_ADVANCE, f.audioAdvance );
    // Remember the zero point at the first frame after the activation, so
    // that sceneAdvance starts at 0.  resetParameters() resets the mark.
    if ( m_advanceAtReset < -0.9e9f )
        m_advanceAtReset = f.audioAdvance;
    putAudio( locs, kept, AL_MELODYPITCH, f.melodyPitch );
    putAudio( locs, kept, AL_STEREOBAL, f.stereoBalance );
    putAudio( locs, kept, AL_BASSSLOW, f.bassSlow );
    putAudio( locs, kept, AL_MIDSLOW, f.midSlow );
    putAudio( locs, kept, AL_HIGHSLOW, f.highSlow );
    putAudio( locs, kept, AL_PHRASEPOS, f.phrasePos );
    putAudio( locs, kept, AL_PHRASELEFT, f.phraseSecsLeft );
    // Song-structure memory for the shader: the current section's slot id, the
    // one before it, how long ago the change was, and whether the section was
    // RECOGNISED (a returning chorus) or stored as new.  The age lets a scene
    // fly through a door instead of cutting: the section only ever changes
    // ahead of the camera.  The first sight after an activation is not a
    // change (age starts large), so no door opens on scene start.
    {
        const double now = std::chrono::duration<double>( EngineClock::now().time_since_epoch() ).count();
        // "Known" eases from what was shown to the new section's value over its first 4 s: as a 0/1 it switched the
        // colours or the whole view of the scenes reading it in one frame at every change (MotifMirrorHall's hall of
        // mirrors fell back to the plain figures at once -- the jump screening of 02.12.2026).
        auto known_eased = [this]( double t )
        {
            float s = static_cast<float>( t - m_secT0 ) / 4.f;
            s = s < 0.f ? 0.f : ( s > 1.f ? 1.f : s );
            s = s * s * ( 3.f - 2.f * s );
            return m_secKnownPrev + ( m_secKnown - m_secKnownPrev ) * s;
        };
        if ( f.sectionCount != m_secCount )
        {
            const bool first = ( m_secCount < 0 );
            m_secKnownPrev = first ? ( f.sectionKnown ? 1.f : 0.f ) : known_eased( now );
            m_secPrev = first ? f.sectionId : m_secCur;
            m_secCur = f.sectionId;
            m_secCount = f.sectionCount;
            m_secKnown = f.sectionKnown ? 1.f : 0.f;
            m_secT0 = first ? now - 1000.0 : now;
        }
        putAudio( locs, kept, AL_SECTIONID, static_cast<float>( m_secCur ) );
        putAudio( locs, kept, AL_SECTIONPREV, static_cast<float>( m_secPrev ) );
        putAudio( locs, kept, AL_SECTIONAGE, static_cast<float>( now - m_secT0 ) );
        putAudio( locs, kept, AL_SECTIONKNOWN, known_eased( now ) );
        putAudio( locs, kept, AL_SECTIONCOUNT, static_cast<float>( m_secCount ) );
    }
    putAudio( locs, kept, AL_SCENEADVANCE, f.audioAdvance - m_advanceAtReset );
    putAudio( locs, kept, AL_BEAT, f.beatVis );
    putAudio( locs, kept, AL_LEVEL, f.overallLevel );
    // the kaleidoscope symmetry: the count shown, the one fading in, their mix (AudioFeatures::sidesFrom)
    if ( locs[AL_SIDES] >= 0 )
        glUniform1i( locs[AL_SIDES], f.sidesFrom );
    if ( locs[AL_SIDESNEXT] >= 0 )
        glUniform1i( locs[AL_SIDESNEXT], f.sidesTo );
    putAudio( locs, kept, AL_SIDESMIX, f.sidesMix );
    putAudio( locs, kept, AL_FLIP, f.audioFlip );
    putAudio( locs, kept, AL_CENTROID, f.spectralCentroid );
    putAudio( locs, kept, AL_FLUX, f.spectralFlux );
    putAudio( locs, kept, AL_SUBBASS, f.subBassLevel );
    putAudio( locs, kept, AL_BASS, f.bassLevel );
    putAudio( locs, kept, AL_LOWMID, f.lowMidLevel );
    putAudio( locs, kept, AL_MID, f.midLevel );
    putAudio( locs, kept, AL_UPPERMID, f.upperMidLevel );
    putAudio( locs, kept, AL_HIGH, f.highLevel );
    putAudio( locs, kept, AL_ROLLOFF, f.spectralRolloff );
    putAudio( locs, kept, AL_SPREAD, f.spectralSpread );
    putAudio( locs, kept, AL_MODE, f.musicalMode );
    putAudio( locs, kept, AL_PITCH, f.dominantPitch );
    stepLabActs( f );
}


void EffectShader::fillExprVars( const AudioFeatures &f, float timeVal,
                                 const float seeds[3], float *v )
{
    v[ExprVars::V_TIME] = timeVal;
    v[ExprVars::V_BASS] = f.bassLevel;
    v[ExprVars::V_MID] = 0.5f * ( f.lowMidLevel + f.midLevel );
    v[ExprVars::V_TREB] = 0.5f * ( f.upperMidLevel + f.highLevel );
    v[ExprVars::V_BASSREL] = f.bassRel;
    v[ExprVars::V_MIDREL] = f.midRel;
    v[ExprVars::V_TREBREL] = f.trebRel;
    v[ExprVars::V_SUBBASS] = f.subBassLevel;
    v[ExprVars::V_HIGH] = f.highLevel;
    v[ExprVars::V_LEVEL] = f.overallLevel;
    // The drums and the drop as the shaders get them (AudioFeatures::kickVis ...): a formula sets a knob of the
    // picture -- 78 of them a glow by 0.6 kick + 0.4 snare -- and took the raw envelopes until 03.12.2026, a tip of
    // one frame on a knob that scales the whole scene's light.
    v[ExprVars::V_KICK] = f.kickVis;
    v[ExprVars::V_SNARE] = f.snareVis;
    v[ExprVars::V_HAT] = f.hatVis;
    v[ExprVars::V_ONSET] = f.onsetVis;
    v[ExprVars::V_BEAT] = f.beatVis;
    v[ExprVars::V_BEATPH] = f.beatPhase;
    v[ExprVars::V_BARPH] = f.barPhase;
    v[ExprVars::V_DOWNBEAT] = f.downbeatVis;
    v[ExprVars::V_SWELL] = f.swell;
    v[ExprVars::V_BUILDUP] = f.buildUp;
    v[ExprVars::V_DROP] = f.dropVis;
    v[ExprVars::V_CHROMA] = f.chromaHue;
    v[ExprVars::V_CENTROID] = f.spectralCentroid;
    v[ExprVars::V_FLUX] = f.spectralFlux;
    v[ExprVars::V_AROUSAL] = f.arousal;
    v[ExprVars::V_VALENCE] = f.valence;
    v[ExprVars::V_AMBIENT] = f.ambientFactor;
    v[ExprVars::V_RHYTHM] = f.rhythmStrength;
    v[ExprVars::V_MUSIC] = f.musicPresence;
    v[ExprVars::V_ADVANCE] = f.audioAdvance;
    v[ExprVars::V_PHASE] = f.audioRotPhase;
    v[ExprVars::V_DAYPHASE] = f.dayPhase;
    v[ExprVars::V_FLATNESS] = f.spectralFlatness;
    v[ExprVars::V_ZCR] = f.zeroCrossingRate;
    v[ExprVars::V_FADEOUT] = f.fadeOut;
    // `progress` is NOT an audio feature but the scene's own state.
    // fillExprVars is static (the seeds come as parameters), so the caller
    // fills it in afterwards -- here stands only the safe default.
    v[ExprVars::V_PROGRESS] = 0.f;
    v[ExprVars::V_SEED1] = seeds[0];
    v[ExprVars::V_SEED2] = seeds[1];
    v[ExprVars::V_SEED3] = seeds[2];
    v[ExprVars::V_BASSSLOW] = f.bassSlow;
    v[ExprVars::V_MIDSLOW] = f.midSlow;
    v[ExprVars::V_HIGHSLOW] = f.highSlow;
}


void EffectShader::addExpression( const std::string &name, const std::string &formula )
{
    ExprEntry e;
    e.name = name;
    std::string ctx = std::string( fragmentName() ) + ":" + name;
    if ( e.prog.compile( formula, ctx ) )
    {
        m_exprs.push_back( e );
        if ( formula.find( "progress" ) != std::string::npos )
            m_exprUsesProgress = true;
        // One line per formula was 25,451 of a start log's 25,598 lines (2.1 MB with -l, written unbuffered): only
        // when asked for (KALEIDO_EXPR_LOG, on in the editor), otherwise counted for the preset's summary line.
        // A formula that fails to compile is still reported one by one (ExprEval).
        ++M_ExprCompiled;
        if ( M_ExprLog )
            fprintf( stderr, "Expr OK: %s = %s\n", ctx.c_str(), formula.c_str() );
    }

    for ( int i = 0; i < 3; ++i )
        m_exprSeeds[i] = static_cast<float>( rand() ) / static_cast<float>( RAND_MAX );
}

bool EffectShader::useShader() const
{
    float prob = static_cast<float>( rand() ) / static_cast<float>( RAND_MAX );

    if ( prob <= m_probability )
    {
        return true;
    }
    return false;
}

bool EffectShader::usesSim()
{
    if ( !m_glReady )
        return false; // lazy: not compiled -> can't be on screen yet
    if ( m_usesSim < 0 )
        m_usesSim = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texSim" ) >= 0 ) ? 1 : 0;
    return m_usesSim == 1;
}

bool EffectShader::usesProgress()
{
    // Asked BEFORE the first compile too: the scheduler's build-up rule
    // ("while the tension rises, prefer a staged scene") filters candidates
    // that have mostly never been on screen.  Answering "no" for every
    // uncompiled shader narrowed that pool to the staged scenes that had
    // already played -- so the same handful (DamascusSteelEtch,
    // SundialShadowSweep, KilnGlazeCrystals, ...) came back three and four
    // times in twelve minutes.  The source text says it without GL.
    if ( !m_glReady )
    {
        if ( m_srcUsesProgress < 0 )
            m_srcUsesProgress = ( m_exprUsesProgress || sourceUsesProgress() ) ? 1 : 0;
        return m_srcUsesProgress == 1;
    }
    if ( m_usesProgress < 0 )
        m_usesProgress = ( m_exprUsesProgress
                           || ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "sceneProgress" ) >= 0 ) )
                             ? 1
                             : 0;
    return m_usesProgress == 1;
}

/**  Tells from the shader SOURCE (no GL) whether this scene reads `sceneProgress`.
 *
 * @return
 *   True if any stage uses `sceneProgress` in code.
 *
 * Reads the fragment file and its Scene3D siblings (.vert/.geom/.tesc/.tese,
 * same stem; missing files are skipped), strips comments, and looks for the
 * name outside its `uniform` declaration -- the text-side twin of the
 * active-uniform test usesProgress() makes once the program is compiled.
 **/
bool EffectShader::sourceUsesProgress() const
{
    if ( m_fragmentShaderFilename.empty() )
        return false;
    std::string stem = m_fragmentShaderFilename;
    size_t      dot = stem.rfind( ".frag" );
    if ( dot == std::string::npos )
        return false;
    stem.erase( dot );
    static const char *exts[] = { ".frag", ".vert", ".geom", ".tesc", ".tese" };
    for ( const char *ext : exts )
    {
        const std::string src = textFileRead( ( stem + ext ).c_str() );
        if ( src.empty() )
            continue;
        // Strip /* */ and // comments: the headers name every uniform they
        // read, which would make every documented scene look staged.
        std::string code;
        code.reserve( src.size() );
        for ( size_t i = 0; i < src.size(); )
        {
            if ( src.compare( i, 2, "/*" ) == 0 )
            {
                size_t e = src.find( "*/", i + 2 );
                i = ( e == std::string::npos ) ? src.size() : e + 2;
            }
            else if ( src.compare( i, 2, "//" ) == 0 )
            {
                size_t e = src.find( '\n', i );
                i = ( e == std::string::npos ) ? src.size() : e;
            }
            else
                code += src[i++];
        }
        for ( size_t p = code.find( "sceneProgress" ); p != std::string::npos;
              p = code.find( "sceneProgress", p + 1 ) )
        {
            size_t ls = code.rfind( '\n', p );
            ls = ( ls == std::string::npos ) ? 0 : ls + 1;
            if ( code.compare( ls, 7, "uniform" ) != 0
                 && code.substr( ls, p - ls ).find( "uniform" ) == std::string::npos )
                return true;
        }
    }
    return false;
}

float EffectShader::progressRamp( float t, float *rate ) const
{
    float v0 = 0.f, value = 0.f;
    if ( m_soloAtReset > 0.01f )
    {
        const float s = t - m_progressT0;
        if ( m_rampBent )
        {
            // The rate goes over from the old one to the new one within a few of the ramp's time constants.
            const float left = std::exp( -std::max( s, 0.f ) / m_rampTau );
            v0 = m_rampV1 + ( m_rampV0 - m_rampV1 ) * left;
            value = m_rampP0 + m_rampV1 * s + ( m_rampV0 - m_rampV1 ) * m_rampTau * ( 1.f - left );
        }
        else
        {
            v0 = 1.f / m_soloAtReset;
            value = s * v0;
        }
    }
    if ( rate )
        *rate = v0;
    return value;
}

void EffectShader::bendProgress( float target, float secs, float limit )
{
    if ( m_progressT0 < -0.9e9f || m_soloAtReset <= 0.01f || secs < 1.f )
        return;
    float       v0 = 0.f;
    const float p0 = progressRamp( m_exprTime, &v0 );
    if ( p0 >= limit )
        return; // already there; nothing to bend
    // Keep the CURRENT progress and its rate, and let the target land in `secs`.  A plain rescale would have thrown the
    // arc backwards (pieces flying OUT again) the moment the prediction came in; a straight line from here to there
    // (until 22.12.2026) kept the place but changed the speed of everything staged in one frame.
    // The rate decays from v0 to v1 with the time constant tau:  p(s) = p0 + v1 * s + (v0 - v1) * tau * (1 -
    // e^(-s/tau)). tau is so short that the old rate uses up at most 40 % of the way, so v1 stays positive and the ramp
    // never turns back; p(secs) = target gives v1.
    const float way = target - p0;
    m_rampTau = std::min( 0.25f * secs, 0.4f * way / std::max( v0, 1e-6f ) );
    const float k = m_rampTau * ( 1.f - std::exp( -secs / m_rampTau ) );
    m_rampP0 = p0;
    m_rampV0 = v0;
    m_rampV1 = ( way - v0 * k ) / ( secs - k );
    m_progressT0 = m_exprTime;
    m_soloAtReset = secs;
    m_rampBent = true;
}

void EffectShader::setClimaxIn( float secs )
{
    bendProgress( 0.95f, secs, 0.93f );
}

void EffectShader::setStayIn( float secs )
{
    // The same continuous bend as setClimaxIn(), to 1 at the end of the solo the scheduler actually gives (17.10.2026).
    // The ramp ran over the solo time rolled from the config, but the stay is that divided by the music's timing scale
    // (up to 2.6) and times the taste (0.7 .. 1.5): ShipFlyby's pass was cut off at 40 % of the way, or the ship had
    // left long before the scene did.
    // A review bench with a fixed span per scene (KALEIDO_SOLO_SECS) keeps that span: the bench switches the scenes,
    // not the scheduler's solo.
    if ( soloCap() > 0.01f )
        return;
    bendProgress( 1.f, secs, 0.98f );
}

bool EffectShader::usesFluid()
{
    if ( !m_glReady )
        return false;
    if ( m_usesFluid < 0 )
        m_usesFluid = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texFluid" ) >= 0 ) ? 1 : 0;
    return m_usesFluid == 1;
}

bool EffectShader::usesSmoke3D()
{
    if ( !m_glReady )
        return false;
    if ( m_usesSmoke3D < 0 )
        m_usesSmoke3D = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texSmoke3D" ) >= 0 ) ? 1 : 0;
    return m_usesSmoke3D == 1;
}

bool EffectShader::usesSSM()
{
    if ( !m_glReady )
        return false;
    if ( m_usesSSM < 0 )
        m_usesSSM = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texSSM" ) >= 0 ) ? 1 : 0;
    return m_usesSSM == 1;
}

float EffectShader::M_OitPass = 0.f;

bool EffectShader::usesOit()
{
    if ( !m_glReady )
        return false;
    if ( m_usesOit < 0 )
        m_usesOit = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "oitPass" ) >= 0 ) ? 1 : 0;
    return m_usesOit == 1;
}

bool EffectShader::usesBake()
{
    if ( !m_glReady )
        return false;
    if ( m_usesBake < 0 )
        m_usesBake = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texBake" ) >= 0 ) ? 1 : 0;
    return m_usesBake == 1;
}

// ---- Chain walk (host side of the chain labs' walk) ----------------------
// Stage order: A, B, C, D (the chain), S (the look); each has a rolled knob.
// Stages 5..7 (the 3D structure: space, fold core, body) exist in ChainLab3D only.
// Stage 9 is the photo taken apart into pieces (the 2D lab only, 23.12.2026); it changes with the world, never by a
// fade.
static const int WalkN = 10; ///< Walk stages: A..D, the look, space, core, body, the stage order (8), the pieces (9).
static const int OrderStage = 8; ///< Walk stage of the stage order.
static const int PieceStage = 9; ///< Walk stage of the pieces.
/** The rolled knob of each walk stage. */
static const char *kWalkKnob[WalkN] = { "chainAP", "chainBP", "chainCP", "chainDP", "styleP",
                                        "spaceP", "coreP", "bodyP", "orderP", "pieceP" };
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
/** Short stage names for the log. */
static const char *kWalkName[WalkN] = { "A", "B", "C", "D", "look", "space", "core", "body", "order", "pieces" };
static const int   WorldKinds = 9;     ///< Kinds of world the labs' acts choose from (buildWorld()).
static const int   PieceGroups = 5;    ///< Groups of the piece stage: cut, space, nested, whole, motif.
static const int   TunnelKind = 7;     ///< The tunnel among them: the flat lab's alone, the others are spaces already.
static const float TubeAhead = 28.f;   ///< The tunnel lab's next section begins this far ahead, in the haze.
static const float TubePassed = -1.4f; ///< Here it is behind the camera with all of its edge.
/** The kinds of world, as the overlay shows them. */
static const char      *kWorldName[WorldKinds] = { "Spiegelkette", "Abbildung", "Fluss",  "Schnitt", "Raum",
                                                   "Nest",         "Mosaik",    "Tunnel", "Motiv" };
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
/**  Whether walk stage s is a structure stage (space, core, body) of the 3D labs.
 *
 * @param s  Walk stage index (as kWalkKnob). (in)
 *
 * @return
 *   True for the 3D lab's structure stages (space, fold core, body).
 **/
static bool isStructure( int s )
{
    return s >= 5 && s <= 7;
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

static bool sourceHasWalk( const std::string &path );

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

static int classPos( float x, int n );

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

/**  Test hook KALEIDO_ACT_SWEEP=A|B|C|D|P: the acts run through every class of one stage, alone, eight seconds each or
 * as many as follow the letter (P45); Tools/chain_sweep.py looks for jumps and flicker in the export.
 *
 * @param secs  Receives the seconds per class. (out)
 *
 * @return
 *   The walk stage, -1 without the variable.
 **/
static int actSweep( float *secs = nullptr )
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

// ---- Worlds tried out of sight (24.12.2026) ------------------------------------
// Until then a new world was only judged by a table (chainPoorness(): how often a class makes mush of a photo), which
// knows neither the photo nor the moment.  A chain of three maps that repeated an evenly green photo in a thousand tiny
// copies passed it, and the lab showed one green tone for seven seconds.  Over 600 random chains on six photos, 1.7 %
// of the chains of two maps show nothing, 3.3 % of three -- nearly all of them on two of the photos.

bool EffectShader::triesWorlds() const
{
    static const bool Off = getenv( "KALEIDO_NO_CHAIN_FILTER" ) || getenv( "KALEIDO_NO_TRIAL" );
    return !Off && m_walk.active && ( m_walk.acts || ( m_walk.skins && isSliceLab() ) ) && actSweep() < 0 && m_glReady
           && !m_compileFile.empty();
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

void EffectShader::beginLook( LookStateS &s )
{
    WorldTrial &t = m_trial;
    glGetIntegerv( GL_VIEWPORT, s.viewport );
    glGetIntegerv( 0x8CA6 /* GL_DRAW_FRAMEBUFFER_BINDING */, &s.drawFb );
    glGetIntegerv( 0x8CAA /* GL_READ_FRAMEBUFFER_BINDING */, &s.readFb );
    glGetIntegerv( 0x84E0 /* GL_ACTIVE_TEXTURE */, &s.activeTex );
    glGetIntegerv( 0x85B5 /* GL_VERTEX_ARRAY_BINDING */, &s.vao );
    glGetIntegerv( 0x88ED /* GL_PIXEL_PACK_BUFFER_BINDING */, &s.pack );
    s.blend = glIsEnabled( GL_BLEND );
    s.depth = glIsEnabled( GL_DEPTH_TEST );
    s.scissor = glIsEnabled( GL_SCISSOR_TEST );
    if ( !t.tex )
    {
        glActiveTexture( GL_TEXTURE0 + 41 );
        glGenTextures( 1, &t.tex );
        glBindTexture( GL_TEXTURE_2D, t.tex );
        glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA16F, WorldTrial::W, WorldTrial::H, 0, GL_RGBA, GL_FLOAT, nullptr );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
        glGenFramebuffers( 1, &t.fbo );
        glBindFramebuffer( GL_FRAMEBUFFER, t.fbo );
        glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, t.tex, 0 );
        glGenBuffers( 1, &t.pbo );
        glBindBuffer( GL_PIXEL_PACK_BUFFER, t.pbo );
        glBufferData( GL_PIXEL_PACK_BUFFER, WorldTrial::Looks * WorldTrial::Texels * 4 * sizeof( float ), nullptr,
                      GL_STREAM_READ );
    }
}

void EffectShader::shootLook( int slot )
{
    WorldTrial &t = m_trial;
    glDisable( GL_BLEND );
    glDisable( GL_DEPTH_TEST );
    glDisable( GL_SCISSOR_TEST );
    glBindVertexArray( fullscreenVAO() );
    glDrawArrays( GL_TRIANGLES, 0, 3 );
    glActiveTexture( GL_TEXTURE0 + 41 );
    glBindTexture( GL_TEXTURE_2D, t.tex );
    glGenerateMipmap( GL_TEXTURE_2D );
    glBindBuffer( GL_PIXEL_PACK_BUFFER, t.pbo );
    glGetTexImage( GL_TEXTURE_2D, WorldTrial::Level, GL_RGBA, GL_FLOAT,
                   reinterpret_cast<void *>( static_cast<size_t>( slot ) * WorldTrial::Texels * 4 * sizeof( float ) ) );
}

void EffectShader::endLook( const LookStateS &s )
{
    glBindBuffer( GL_PIXEL_PACK_BUFFER, static_cast<GLuint>( s.pack ) );
    glBindFramebuffer( 0x8CA9 /* GL_DRAW_FRAMEBUFFER */, static_cast<GLuint>( s.drawFb ) );
    glBindFramebuffer( 0x8CA8 /* GL_READ_FRAMEBUFFER */, static_cast<GLuint>( s.readFb ) );
    glViewport( s.viewport[0], s.viewport[1], s.viewport[2], s.viewport[3] );
    if ( s.blend )
        glEnable( GL_BLEND );
    if ( s.depth )
        glEnable( GL_DEPTH_TEST );
    if ( s.scissor )
        glEnable( GL_SCISSOR_TEST );
    glBindVertexArray( static_cast<GLuint>( s.vao ) );
    glActiveTexture( static_cast<GLenum>( s.activeTex ) );
}

void EffectShader::drawLook( const ChainWorld &c, float ahead, float photo, int slot )
{
    WorldTrial &t = m_trial;
    LookStateS  state;
    GLint       prev_frame = 0;
    beginLook( state );
    glActiveTexture( GL_TEXTURE0 + 34 ); // the last frame (the afterglow): it shows the world on screen, not this one
    glGetIntegerv( GL_TEXTURE_BINDING_2D, &prev_frame );
    glBindTexture( GL_TEXTURE_2D, glcoreDummyTex2D() );
    glActiveTexture( GL_TEXTURE0 + 41 );

    // This world alone, on its own textures, in a while; the lab's own state comes back below.
    const ChainWalk was = m_walk;
    ChainWalk      &w = m_walk;
    setWorld( c );
    w.photoB = photo;
    w.phase = 0;
    w.mask = 1.f;
    w.whole = 0.f;
    const int   width = m_width, height = m_height, bake = m_chainBake;
    const float scene_time = m_lastSceneTime;
    m_width = WorldTrial::W;
    m_height = WorldTrial::H;
    m_chainBake = std::min( bake, 256 );
    m_lastSceneTime += ahead;
    AudioFeatures f = m_audioSeen;
    f.audioAdvance += t.rateA * ahead;
    f.audioRotPhase += t.rateR * ahead;
    swapTargets( t.targets );
    glBindFramebuffer( GL_FRAMEBUFFER, t.fbo );
    glViewport( 0, 0, WorldTrial::W, WorldTrial::H );
    const ChainCam cam = m_cam;
    // The values the last pass has for this frame already (the music's come after the trial).
    auto put_frame = [&]()
    {
        if ( m_sceneTimeUni >= 0 )
            glUniform1f( m_sceneTimeUni, m_lastSceneTime );
        uploadChainCam();
        for ( int s = 5; s <= 7; ++s )
            if ( m_walkLoc[s] >= 0 )
                glUniform3f( m_walkLoc[s], w.x0[s], w.fading[s] ? w.x1[s] : w.x0[s], w.fading[s] ? w.f[s] : 0.f );
    };
    if ( m_chain3D )
    {
        if ( m_cam.g1 != m_cam.g0 )
            m_cam.f = std::min( m_cam.f + ahead / m_cam.panDur, 1.f );
        flyChainCam( ahead, t.rateA * ahead );
        put_frame();
        runChain3D( f );
    }
    else
        runChainPasses( f );
    if ( m_texSizeRcpUni >= 0 )
        glUniform2f( m_texSizeRcpUni, static_cast<float>( m_width ), static_cast<float>( m_height ) );
    if ( m_pieceWLoc >= 0 )
        glUniform4f( m_pieceWLoc, w.pieceW[0], w.pieceW[1], w.pieceW[2], w.pieceW[3] );
    shootLook( slot );

    swapTargets( t.targets );
    m_walk = was;
    m_width = width;
    m_height = height;
    m_chainBake = bake;
    m_lastSceneTime = scene_time;
    m_cam = cam;
    if ( m_chain3D )
        put_frame();
    if ( m_texSizeRcpUni >= 0 )
        glUniform2f( m_texSizeRcpUni, static_cast<float>( m_width ), static_cast<float>( m_height ) );
    if ( m_pieceWLoc >= 0 )
        glUniform4f( m_pieceWLoc, w.pieceW[0], w.pieceW[1], w.pieceW[2], w.pieceW[3] );
    glActiveTexture( GL_TEXTURE0 + 34 );
    glBindTexture( GL_TEXTURE_2D, static_cast<GLuint>( prev_frame ) );
    endLook( state );
}

float EffectShader::readLook( int slot )
{
    if ( !m_trial.pbo )
        return 1.f;
    GLint pack = 0;
    glGetIntegerv( 0x88ED /* GL_PIXEL_PACK_BUFFER_BINDING */, &pack );
    glBindBuffer( GL_PIXEL_PACK_BUFFER, m_trial.pbo );
    float rgb[3 * WorldTrial::Texels] = {};
    if ( const float *p = static_cast<const float *>( glMapBuffer( GL_PIXEL_PACK_BUFFER, GL_READ_ONLY ) ) )
    {
        p += slot * WorldTrial::Texels * 4;
        for ( int i = 0; i < WorldTrial::Texels; ++i )
            for ( int c = 0; c < 3; ++c )
                rgb[3 * i + c] = std::max( 0.f, std::min( p[4 * i + c], 1.f ) );
        glUnmapBuffer( GL_PIXEL_PACK_BUFFER );
    }
    glBindBuffer( GL_PIXEL_PACK_BUFFER, static_cast<GLuint>( pack ) );
    return PictureGuard::structure( rgb, 15, WorldTrial::Texels / 15 );
}

bool EffectShader::drawNextLook()
{
    WorldTrial &t = m_trial;
    if ( t.drawn >= t.looks )
        return true;
    float ahead = WorldTrial::Ahead, photo = t.what.photoB;
    if ( t.job == WorldTrial::JobE::FORM || ( t.job == WorldTrial::JobE::NEXT && m_chain3D ) )
        ahead = 12.f * static_cast<float>( t.drawn );
    else if ( t.job == WorldTrial::JobE::NEXT )
    {
        ahead = 12.f * static_cast<float>( t.drawn / 2 );
        photo = static_cast<float>( t.drawn % 2 );
    }
    else if ( t.job == WorldTrial::JobE::BACK )
        ahead = 6.f + 14.f * static_cast<float>( t.drawn );
    drawLook( t.what, ahead, photo, t.drawn++ );
    return false;
}

void EffectShader::judgeNext( float Eb, double now )
{
    WorldTrial &t = m_trial;
    float       least[2] = { 1e9f, 1e9f };
    for ( int i = 0; i < t.looks; ++i )
        least[i % 2] = std::min( least[i % 2], readLook( i ) );
    if ( m_chain3D )
        least[0] = least[1] = std::min( least[0], least[1] ); // one photo, at every moment
    const WorldJudge::VerdictE v = t.judge.judge( least[0], least[1] );
    for ( int p = 0; p < 2; ++p )
        t.ok[p] = least[p] >= WorldJudge::Shows;
    if ( t.judge.isBest() )
    {
        t.best = t.next;
        std::copy( t.ok, t.ok + 2, t.bestOk );
        if ( !t.ok[0] && !t.ok[1] )
            t.bestOk[least[1] > least[0] ? 1 : 0] = true;
    }
    static const bool Log = getenv( "KALEIDO_TRIAL_LOG" ) != nullptr;
    if ( Log )
    {
        fprintf( stderr, "TRIAL longest step %.2f ms\n", t.worst );
        t.worst = 0.0;
    }
    if ( Log || v != WorldJudge::VerdictE::TAKE )
        fprintf( stderr, "TRIAL %s %s, roll %d: %.3f with the first photo, %.3f with the second -> %s\n",
                 fragmentName(), kWorldName[t.next.kind], t.judge.tries(), least[0], least[1],
                 v == WorldJudge::VerdictE::TAKE ? "good"
                                                 : ( v == WorldJudge::VerdictE::BEST ? "the best one" : "again" ) );
    t.sinceNext = 0.f;
    t.settled = v != WorldJudge::VerdictE::AGAIN;
    t.shows = v == WorldJudge::VerdictE::TAKE;
    if ( !t.settled )
    {
        t.next = rollWorld( t.next.kind, Eb, now );
        t.Eb = Eb;
        return;
    }
    takeBest(); // the world judged last, if it was good: nothing before it was
}

void EffectShader::takeBest()
{
    WorldTrial &t = m_trial;
    t.next = t.best;
    std::copy( t.bestOk, t.bestOk + 2, t.ok );
    if ( !t.ok[t.next.photoB > 0.5f ? 1 : 0] )
        t.next.photoB = 1.f - t.next.photoB;
    t.judge.restart();
}

EffectShader::ChainWorld EffectShader::takeWorld( float Eb, double now )
{
    WorldTrial &t = m_trial;
    if ( !triesWorlds() )
    {
        t.ok[0] = t.ok[1] = true;
        return rollWorld( nextWorldKind(), Eb, now );
    }
    // Not yet tried (the lab's first world, or the next act comes right after the last one): all looks at once.
    if ( !t.have )
    {
        t.next = rollWorld( nextWorldKind(), Eb, now );
        t.Eb = Eb;
        t.settled = false;
        t.judge.restart();
    }
    // A 3D lab's surface takes the place of the last one stage by stage: no hurry, the best one there is so far.
    if ( m_chain3D )
    {
        if ( !t.settled && t.judge.tries() > 0 )
            takeBest();
        t.settled = true;
    }
    // Only as far as one frame carries it: a few rolls, and none that would have to build its passes first (the first
    // lab after the start); then the best so far, and the looks ahead at the world on screen see to the rest.
    for ( int roll = 0; !t.settled; ++roll )
    {
        if ( roll >= WorldTrial::AtOnce || !worldBuilt( t.next ) )
        {
            if ( roll > 0 )
                takeBest();
            else
                t.ok[0] = t.ok[1] = true;
            break;
        }
        t.job = WorldTrial::JobE::NEXT;
        t.what = t.next;
        t.drawn = 0;
        t.looks = WorldTrial::Looks;
        while ( !drawNextLook() )
            ;
        judgeNext( Eb, now );
    }
    if ( t.job == WorldTrial::JobE::NEXT )
        t.job = WorldTrial::JobE::NONE;
    t.have = t.settled = false;
    return t.next;
}

EffectShader::ChainWorld EffectShader::comingWorld() const
{
    ChainWorld c = shownWorld();
    for ( int s = 0; s < WalkN; ++s )
    {
        const bool skin = !isStructure( s ) && s != 4 && s != OrderStage;
        c.x0[s] = c.x1[s] = skin ? m_walk.skin[s] : ( c.fading[s] ? c.x1[s] : c.x0[s] );
        c.f[s] = 0.f;
        c.fading[s] = false;
    }
    // A map that wanders on while the surface stands: the walk is ahead of what the surface was rolled as.
    if ( m_walk.todo.empty() )
        for ( int s = 0; s < 4; ++s )
            c.x0[s] = c.x1[s] = m_walk.fading[s] ? m_walk.x1[s] : m_walk.x0[s];
    else
        std::copy( m_walk.skinW, m_walk.skinW + 4, c.pieceW );
    return c;
}

bool EffectShader::formBuilt( const ChainWorld &c )
{
    const bool still[WalkN] = {};
    return geomProgram( c.x0, c.x0, still ) != 0;
}

int EffectShader::nextForm() const
{
    int s = -1;
    for ( int o = 5; o <= 7; ++o )
    {
        if ( m_walk.fading[o] )
            return -1;
        if ( m_walkLoc[o] >= 0 && ( s < 0 || m_walk.hold[o] > m_walk.hold[s] ) )
            s = o;
    }
    return s;
}

bool EffectShader::formPending( int s ) const
{
    return triesWorlds() && shaderForgeAvailable() && !( m_trial.form == s && m_trial.formSettled );
}

bool EffectShader::beginForm( float Eb, double now )
{
    WorldTrial &t = m_trial;
    const int   s = nextForm();
    if ( s < 0 || m_walk.hasNext[s] || !shaderForgeAvailable() )
        return false; // one is on its way, or chosen already (it waits for its phrase)
    if ( t.form != s )
    {
        t.form = s;
        t.formTo = pickWalk( s, Eb, now );
        t.formSettled = t.formShows = false;
        t.formJudge.restart();
    }
    // A new geometry program costs the picture some 50 ms at its first draw: not one after the other.
    if ( t.sinceForm < ( t.formSettled ? 15.f : 2.f ) )
        return false;
    ChainWorld c = comingWorld();
    c.x0[s] = c.x1[s] = t.formTo;
    if ( !worldBuilt( c ) || !formBuilt( c ) )
        return false;
    t.job = WorldTrial::JobE::FORM;
    t.what = c;
    t.looks = WorldTrial::Moments;
    return true;
}

void EffectShader::judgeForm( float least, float Eb, double now )
{
    WorldTrial                &t = m_trial;
    const WorldJudge::VerdictE v = t.formJudge.judge( least, least );
    if ( t.formJudge.isBest() )
        t.formBest = t.formTo;
    static const bool Log = getenv( "KALEIDO_TRIAL_LOG" ) != nullptr;
    if ( Log )
    {
        fprintf( stderr, "TRIAL longest step %.2f ms\n", t.worst );
        t.worst = 0.0;
    }
    if ( Log || v != WorldJudge::VerdictE::TAKE )
    {
        const auto cls = [&]( int s )
        { return classPos( t.what.x0[s], static_cast<int>( m_chainClasses[kWalkKnob[s]].size() ) ); };
        fprintf( stderr, "TRIAL %s %s %.3f, roll %d: %.3f -> %s (space %d, core %d, body %d: %.2f in the table)\n",
                 fragmentName(), kWalkName[t.form], t.formTo, t.formJudge.tries(), least,
                 v == WorldJudge::VerdictE::TAKE ? "good"
                                                 : ( v == WorldJudge::VerdictE::BEST ? "the best one" : "again" ),
                 cls( 5 ), cls( 6 ), cls( 7 ), worldPoorness( t.what.x0 ) );
    }
    t.sinceForm = 0.f;
    t.formShows = v == WorldJudge::VerdictE::TAKE;
    t.formSettled = v != WorldJudge::VerdictE::AGAIN;
    if ( t.formSettled )
    {
        t.formTo = t.formBest;
        t.formJudge.restart();
    }
    else
        t.formTo = pickWalk( t.form, Eb, now );
}

float EffectShader::takeWalk( int s, float Eb, double now )
{
    WorldTrial &t = m_trial;
    if ( !isStructure( s ) || t.form != s || !triesWorlds() )
        return pickWalk( s, Eb, now );
    const float to = !t.formSettled && t.formJudge.tries() > 0 ? t.formBest : t.formTo;
    t.form = -1;
    t.formSettled = t.formShows = false;
    t.settled = t.shows = false; // the next surface comes onto another world than it was tried on
    t.judge.restart();
    if ( t.job != WorldTrial::JobE::SHOWN )
        t.job = WorldTrial::JobE::NONE;
    return to;
}

void EffectShader::stepTrial()
{
    WorldTrial &t = m_trial;
    ChainWalk  &w = m_walk;
    using JobE = WorldTrial::JobE;
    const double at = std::chrono::duration<double>( EngineClock::now().time_since_epoch() ).count();
    const float  dt = t.at < 0.0 ? 0.f : static_cast<float>( std::min( at - t.at, 0.25 ) );
    t.at = at;
    if ( !triesWorlds() || M_Frozen || dt <= 0.f )
    {
        t.lastA = m_audioSeen.audioAdvance;
        t.lastR = m_audioSeen.audioRotPhase;
        return;
    }
    const float ease = std::min( dt / 3.f, 1.f );
    t.rateA += ( ( m_audioSeen.audioAdvance - t.lastA ) / dt - t.rateA ) * ease;
    t.rateR += ( ( m_audioSeen.audioRotPhase - t.lastR ) / dt - t.rateR ) * ease;
    t.lastA = m_audioSeen.audioAdvance;
    t.lastR = m_audioSeen.audioRotPhase;
    t.sinceNext += dt;
    t.sinceShown += dt;
    t.sinceForm += dt;
    const float  Eb = std::min( w.energy + 0.3f * m_audioSeen.buildUp, 1.f );
    const double now = EngineClock::epochSeconds();
    if ( t.back && t.job != JobE::BACK )
        t.job = JobE::NONE; // that one first; the next world's looks begin again

    // No surface of twelve shows anything on this world, so it is the world (a cut through one that has crumbled to
    // dust is a grey-brown carpet with any photo): its next step, found good, comes now.
    if ( t.job == JobE::NONE && m_chain3D && t.settled && !t.shows && t.formSettled && t.formShows && w.todo.empty()
         && nextForm() == t.form )
    {
        bool busy = false;
        for ( bool b : w.fading )
            busy = busy || b;
        if ( !busy )
        {
            const int s = t.form;
            fprintf( stderr, "TRIAL %s: no surface shows anything on this world, another %s\n", fragmentName(),
                     kWalkName[s] );
            startWalk( s, takeWalk( s, Eb, now ), 6.f );
        }
    }

    if ( t.job == JobE::NONE )
    {
        t.drawn = t.waited = 0;
        if ( t.back )
        {
            t.back = false;
            t.job = JobE::BACK;
            t.what = shownWorld();
            t.looks = 3;
        }
        else if ( t.sinceShown > 2.5f && w.phase == 0 && w.restPhase == 0
                  && ( !m_chain3D || formBuilt( comingWorld() ) ) )
        {
            // The world on screen as it will be: a stage on its way to another class has arrived there by then.
            t.job = JobE::SHOWN;
            t.sinceShown = 0.f;
            t.what = m_chain3D ? comingWorld() : shownWorld();
            t.looks = 1;
        }
        else
        {
            const bool stale = t.settled && std::fabs( Eb - t.Eb ) > 0.25f && t.sinceNext > 3.f;
            if ( !t.have || stale ) // none yet, or the music is another one by now
            {
                t.next = rollWorld( t.have ? t.next.kind : nextWorldKind(), Eb, now );
                t.Eb = Eb;
                t.have = true;
                t.settled = false;
                t.judge.restart();
            }
            // A world found good is looked at again every ten seconds: its moments and the photos move on.
            const bool rests = ( t.settled && t.sinceNext < 10.f ) || !worldBuilt( t.next );
            if ( rests && !( m_chain3D && beginForm( Eb, now ) ) )
                return;
            if ( !rests )
            {
                t.what = t.next;
                t.looks = WorldTrial::Looks;
                if ( m_chain3D ) // a surface on the world as it stands
                {
                    const ChainWorld c = comingWorld();
                    for ( int s = 0; s < WalkN; ++s )
                        if ( isStructure( s ) || s == 4 )
                            t.what.x0[s] = t.what.x1[s] = c.x0[s];
                    t.looks = WorldTrial::Moments;
                    if ( !formBuilt( t.what ) )
                        return;
                }
                t.job = JobE::NEXT;
            }
        }
    }
    if ( !drawNextLook() )
        return;
    if ( ++t.waited < 4 )
        return;
    const JobE job = t.job;
    t.job = JobE::NONE;
    if ( job == JobE::NEXT )
    {
        judgeNext( Eb, now );
        return;
    }
    float least = 1e9f;
    for ( int i = 0; i < t.looks; ++i )
        least = std::min( least, readLook( i ) );
    if ( job == JobE::FORM )
    {
        judgeForm( least, Eb, now );
        return;
    }
    static const bool Log = getenv( "KALEIDO_TRIAL_LOG" ) != nullptr;
    if ( Log )
        fprintf( stderr, "LOOK %s %s: %.3f, t=%.1f\n", fragmentName(), job == JobE::BACK ? "back" : "ahead", least,
                 m_lastSceneTime );
    if ( job == JobE::BACK )
    {
        // Behind a mask that is still shut a world can be exchanged unseen.
        if ( least < WorldJudge::Shows && w.phase == 1 && w.mask < 0.01f )
        {
            fprintf( stderr, "TRIAL %s: the world that came back shows nothing (%.3f), another one instead\n",
                     fragmentName(), least );
            setWorld( takeWorld( Eb, now ) );
            announceWorld( now );
        }
        return;
    }
    t.low = least < ( m_chain3D ? WorldTrial::FadesOut3D : WorldTrial::FadesOut ) ? t.low + 1 : 0;
    if ( t.low >= 2 && leaveWorld( true ) )
    {
        fprintf( stderr, "TRIAL %s: nothing to see here in %.0f s (%.3f), the next world comes\n", fragmentName(),
                 WorldTrial::Ahead, least );
        t.low = 0;
    }
}

// ---- The labs that play in acts (24.12.2026) -----------------------------------
// 100 random looks of each of the 25 labs on four photos: a long exposure and a long brush stroke average a finely
// grained photo to one even grey (15 % and 11 % of the looks of ExposureLab and FlowPaintLab showed next to nothing), a
// lattice of small cells grinds it to dust (DefectLab, 8 %).  The labs roll their looks in the shader; the app counts
// the acts for them now, looks at every look before it comes (LabActs.h) and has it rolled again where there is nothing
// to see.

void EffectShader::putLabActs()
{
    const float before = m_lab.before(), here = m_lab.now();
    const int   act = m_lab.act();
    glUniform4f( m_labLoc[0], static_cast<float>( act ), m_lab.into(), 1.f, 0.f );
    glUniform3f( m_labLoc[1], before, here, m_lab.come() );
    glUniform4f( m_labLoc[2], static_cast<float>( m_lab.roll( before, act ) ),
                 static_cast<float>( m_lab.roll( before, act + 1 ) ), static_cast<float>( m_lab.roll( here, act ) ),
                 static_cast<float>( m_lab.roll( here, act + 1 ) ) );
}

void EffectShader::stepLabActs( const AudioFeatures &f )
{
    if ( m_labProg != m_shProgId )
    {
        static const char *const Names[3] = { "labClock", "labSection", "labRolls" };
        for ( int i = 0; i < 3; ++i )
            m_labLoc[i] = glGetUniformLocation( m_shProgId, Names[i] );
        m_labProg = m_shProgId;
        m_labPinned = false;
        for ( const ExprEntry &e : m_exprs )
            m_labPinned = m_labPinned || e.name.rfind( "labPin", 0 ) == 0;
        for ( const Uniform *u : m_uniforms )
            m_labPinned = m_labPinned || u->getName().rfind( "labPin", 0 ) == 0;
    }
    if ( m_labLoc[0] < 0 )
        return;
    if ( M_FreezeTime >= 0.f ) // a comparison run: the look the shader rolls by itself at this moment
    {
        glUniform4f( m_labLoc[0], 0.f, 0.f, 0.f, 0.f );
        glUniform4f( m_labLoc[2], 0.f, 0.f, 0.f, 0.f );
        return;
    }
    static const bool Off = getenv( "KALEIDO_NO_TRIAL" ) != nullptr;
    WorldTrial       &t = m_trial;
    const double      at = std::chrono::duration<double>( EngineClock::now().time_since_epoch() ).count();
    if ( m_labFirst )
    {
        m_lab.start();
        m_lab.setTries( !Off && !m_labPinned );
        m_labBusy = false;
        m_labStart = 0.1f
                     + 0.25f * static_cast<float>( ( m_activations * 2654435761u + m_labProg * 40503u ) % 1024u )
                           / 1024.f;
        t.at = at;
        t.lastA = f.audioAdvance;
        t.lastR = f.audioRotPhase;
        t.rateA = t.rateR = 0.f;
        m_labMix = m_lastInterp;
        m_labMixRate = 0.f;
    }
    const float dt = M_Frozen ? 0.f : static_cast<float>( std::clamp( at - t.at, 0.0, 0.25 ) );
    t.at = at;
    if ( dt > 0.f )
    {
        const float ease = std::min( dt / 3.f, 1.f );
        t.rateA += ( ( f.audioAdvance - t.lastA ) / dt - t.rateA ) * ease;
        t.rateR += ( ( f.audioRotPhase - t.lastR ) / dt - t.rateR ) * ease;
        m_labMixRate += ( ( m_lastInterp - m_labMix ) / dt - m_labMixRate ) * std::min( dt / 1.f, 1.f );
    }
    t.lastA = f.audioAdvance;
    t.lastR = f.audioRotPhase;
    m_labMix = m_lastInterp;
    // The clock labActs() has always had: about 26 seconds an act with music, 48 in silence.
    m_lab.step( dt, 0.45 * ( f.audioAdvance - m_advanceAtReset ) + m_lastSceneTime / 48.0 + m_labStart, m_secCur );

    const float pace = 0.45f * t.rateA + 1.f / 48.f;
    if ( m_labFirst )
    {
        // Nothing of this visit has been seen yet: what it begins with is settled before its first frame.
        const auto begun = std::chrono::steady_clock::now();
        for ( int n = 0; n < 12 && m_lab.nextJob( pace, m_labJob ) && !m_labJob.shown; ++n )
        {
            for ( int i = 0; i < 2 * LabActs::Moments; ++i )
                drawActLook( f, i );
            m_labLooks = 2 * LabActs::Moments;
            judgeActLook();
        }
        m_lab.seen();
        m_labFirst = false;
        static const bool Log = getenv( "KALEIDO_TRIAL_LOG" ) != nullptr;
        if ( Log )
            fprintf( stderr, "TRIAL %s: %d rolls judged before the first frame, %.1f ms\n", fragmentName(),
                     m_lab.rollsJudged(),
                     std::chrono::duration<double, std::milli>( std::chrono::steady_clock::now() - begun ).count() );
    }
    else if ( dt > 0.f && ( m_labBusy || m_lab.nextJob( pace, m_labJob ) ) )
    {
        if ( !m_labBusy )
        {
            m_labBusy = true;
            m_labDrawn = m_labWaited = 0;
            m_labLooks = m_labJob.shown ? 1 : 2 * LabActs::Moments;
        }
        if ( m_labDrawn < m_labLooks ) // two a frame
        {
            for ( int i = 0; i < 2 && m_labDrawn < m_labLooks; ++i )
                drawActLook( f, m_labDrawn++ );
        }
        else if ( ++m_labWaited >= 4 ) // read back without a stall
        {
            m_labBusy = false;
            judgeActLook();
        }
    }
    putLabActs();
}

void EffectShader::drawActLook( const AudioFeatures &f, int i )
{
    WorldTrial  &t = m_trial;
    const GLint *locs = m_audioLocs.L;
    LookStateS   state;
    retireIdleChains(); // the tiny picture goes some time after the lab has left the screen
    beginLook( state );
    glBindFramebuffer( GL_FRAMEBUFFER, t.fbo );
    glViewport( 0, 0, WorldTrial::W, WorldTrial::H );
    // The clocks as they will be at that moment of the act, at the pace they have now.
    const float pace = 0.45f * t.rateA + 1.f / 48.f, when = m_labJob.at[m_labJob.shown ? 0 : i / 2];
    const float acts = static_cast<float>( m_labJob.look.act - m_lab.act() ) + when - m_lab.into();
    const float ahead = std::max( acts / pace, 0.f ), advance = f.audioAdvance + t.rateA * ahead;
    // The photo that will be on screen, then the other one; on screen both as they will be mixed.
    const float mix = std::clamp( m_labMix + m_labMixRate * std::min( ahead, LabActs::Ahead ), 0.f, 1.f );
    const float first = mix >= 0.5f ? 1.f : 0.f;
    const auto  put = []( GLint loc, float v )
    {
        if ( loc >= 0 )
            glUniform1f( loc, v );
    };
    const float w = static_cast<float>( m_width ), h = static_cast<float>( m_height );
    glUniform2f( m_texSizeRcpUni, static_cast<float>( WorldTrial::W ), static_cast<float>( WorldTrial::H ) );
    put( m_timeUni, m_exprTime + ahead );
    put( m_sceneTimeUni, m_lastSceneTime + ahead );
    put( locs[AL_ADVANCE], advance );
    put( locs[AL_SCENEADVANCE], advance - m_advanceAtReset );
    put( locs[AL_PHASE], f.audioRotPhase + t.rateR * ahead );
    put( m_interpolationUni, m_labJob.shown ? mix : ( i % 2 ? 1.f - first : first ) );
    glUniform4f( m_labLoc[0], static_cast<float>( m_labJob.look.act ), when, 1.f, 1.f );
    glUniform3f( m_labLoc[1], m_labJob.look.section, m_labJob.look.section, 1.f );
    glUniform4f( m_labLoc[2], static_cast<float>( m_labJob.look.roll ), 0.f, 0.f, 0.f );
    shootLook( i );
    glUniform2f( m_texSizeRcpUni, w, h );
    put( m_timeUni, m_exprTime );
    put( m_sceneTimeUni, m_lastSceneTime );
    put( locs[AL_ADVANCE], f.audioAdvance );
    put( locs[AL_SCENEADVANCE], f.audioAdvance - m_advanceAtReset );
    put( locs[AL_PHASE], f.audioRotPhase );
    put( m_interpolationUni, m_lastInterp );
    endLook( state );
}

void EffectShader::judgeActLook()
{
    float least[2] = { 1e9f, 1e9f };
    for ( int i = 0; i < m_labLooks; ++i )
        least[i % 2] = std::min( least[i % 2], readLook( i ) );
    const bool leaving = m_lab.leaving();
    m_lab.judged( m_labJob, least[0], least[1] );
    static const bool     Log = getenv( "KALEIDO_TRIAL_LOG" ) != nullptr;
    const LabActs::LookS &l = m_labJob.look;
    if ( Log && m_labJob.shown )
        fprintf( stderr, "LOOK %s ahead: %.3f, t=%.1f\n", fragmentName(), least[0], m_lastSceneTime );
    else if ( Log )
        fprintf( stderr,
                 "TRIAL %s act %d of section %.0f, roll %d: %.3f with the photo to come, %.3f with the other -> %s\n",
                 fragmentName(), l.act, l.section, l.roll, least[0], least[1],
                 !m_lab.settled( l.section, l.act ) ? "again"
                 : m_lab.shows( l.section, l.act )  ? "good"
                                                    : "the best one" );
    if ( m_lab.leaving() && !leaving )
        fprintf( stderr, "TRIAL %s: nothing to see here in %.0f s (%.3f), another look is sought\n", fragmentName(),
                 LabActs::Ahead, least[0] );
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

std::string EffectShader::specDefines( const float *x0, const float *x1, const bool *fading ) const
{
    // stage index (kWalkKnob) -> macro stem
    static const int   SpecStage[7] = { 0, 1, 2, 3, 5, 6, 7 };
    static const char *SpecName[7] = { "A", "B", "C", "D", "SP", "CO", "BO" };
    std::string        out;
    char               buf[64];
    for ( int i = 0; i < 7; ++i )
    {
        const int s = SpecStage[i];
        auto      o = m_chainOrd.find( kWalkKnob[s] );
        if ( o == m_chainOrd.end() || o->second.empty() )
            continue;
        const int n = static_cast<int>( o->second.size() );
        const int p0 = classPos( x0[s], n );
        const int p1 = fading[s] ? classPos( x1[s], n ) : p0;
        snprintf( buf, sizeof buf, "#define SPEC_%s0 %d\n#define SPEC_%s1 %d\n", SpecName[i], o->second[p0],
                  SpecName[i], o->second[p1] );
        out += buf;
    }
    return out;
}

/**  Whether a shader source calls a function whose first argument starts with the given text.
 *
 * @param text  The shader source. (in)
 * @param fn    Function name, e.g. "textureLod". (in)
 * @param arg   Start of the first argument, e.g. "tex0". (in)
 *
 * @return
 *   True if such a call occurs anywhere in @p text (comments included, as before).
 *
 * Spaces between the name, the parenthesis and the argument do not matter: the shaders are laid out after
 * the CGVR guidelines (`textureLod( tex0, uv, lod )`), and a search for the characters "textureLod(tex0"
 * would depend on that layout.
 **/
static bool callsWithFirstArg( const std::string &text, const char *fn, const char *arg )
{
    const size_t fn_len = strlen( fn );
    const size_t arg_len = strlen( arg );
    for ( size_t p = text.find( fn ); p != std::string::npos; p = text.find( fn, p + 1 ) )
    {
        size_t q = p + fn_len;
        while ( q < text.size() && isspace( static_cast<unsigned char>( text[q] ) ) )
            ++q;
        if ( q >= text.size() || text[q] != '(' )
            continue;
        ++q;
        while ( q < text.size() && isspace( static_cast<unsigned char>( text[q] ) ) )
            ++q;
        if ( text.compare( q, arg_len, arg ) == 0 )
            return true;
    }
    return false;
}

/**  The values of every `return N` in the body of a shader function, in source order.
 *
 * @param text  The shader source. (in)
 * @param fn    Function name, e.g. "permCode". (in)
 *
 * @return
 *   The returned integers; empty if @p text defines no such function.
 *
 * Reads "int permCode( int i ) { if ( i == 0 ) return 228; ... }" however the definition is wrapped.
 **/
static std::vector<int> returnedValues( const std::string &text, const char *fn )
{
    std::vector<int> values;
    const size_t     fn_len = strlen( fn );
    for ( size_t p = text.find( fn ); p != std::string::npos; p = text.find( fn, p + 1 ) )
    {
        if ( p > 0 && ( isalnum( static_cast<unsigned char>( text[p - 1] ) ) || text[p - 1] == '_' ) )
            continue;
        size_t q = p + fn_len;
        while ( q < text.size() && isspace( static_cast<unsigned char>( text[q] ) ) )
            ++q;
        if ( q >= text.size() || text[q] != '(' )
            continue;
        const size_t close = text.find( ')', q );
        if ( close == std::string::npos )
            return values;
        size_t open = close + 1;
        while ( open < text.size() && isspace( static_cast<unsigned char>( text[open] ) ) )
            ++open;
        if ( open >= text.size() || text[open] != '{' )
            continue; // a call or a prototype, not the definition
        int    depth = 0;
        size_t end = open;
        for ( ; end < text.size(); ++end )
        {
            if ( text[end] == '{' )
                ++depth;
            else if ( text[end] == '}' && --depth == 0 )
                break;
        }
        const std::string body = text.substr( open, end - open );
        for ( size_t c = 0; ( c = body.find( "return ", c ) ) != std::string::npos; c += 7 )
            values.push_back( atoi( body.c_str() + c + 7 ) );
        return values;
    }
    return values;
}

void EffectShader::parseChainSource()
{
    if ( m_chainParsed < 0 )
    {
        m_chainParsed = 0;
        const std::string text = textFileRead( m_fragmentShaderFilename.c_str() );
        if ( !text.empty() )
        {
            size_t a = 0;
            while ( a < text.size() )
            {
                size_t b = text.find( '\n', a );
                if ( b == std::string::npos )
                    b = text.size();
                std::string line = text.substr( a, b - a );
                a = b + 1;
                if ( !line.empty() && line.back() == '\r' )
                    line.pop_back();
                static const std::string Tag = "// @chainclasses ";
                if ( line.compare( 0, Tag.size(), Tag ) == 0 )
                {
                    const std::string rest = line.substr( Tag.size() );
                    const size_t      sp = rest.find( ' ' );
                    if ( sp == std::string::npos )
                        continue;
                    std::vector<std::string> names;
                    size_t                   c = sp + 1;
                    while ( c <= rest.size() )
                    {
                        size_t d = rest.find( '|', c );
                        if ( d == std::string::npos )
                            d = rest.size();
                        names.push_back( rest.substr( c, d - c ) );
                        c = d + 1;
                    }
                    m_chainClasses[rest.substr( 0, sp )] = names;
                    m_chainParsed = 1;
                }
                // "// @chainord chainAP 11|5|20|...": position -> branch (for the specialised variants)
                static const std::string Otag = "// @chainord ";
                if ( line.compare( 0, Otag.size(), Otag ) == 0 )
                {
                    const std::string rest = line.substr( Otag.size() );
                    const size_t      sp = rest.find( ' ' );
                    std::vector<int>  br;
                    if ( sp != std::string::npos )
                        for ( size_t c = sp + 1; c < rest.size(); )
                        {
                            size_t d = rest.find( '|', c );
                            if ( d == std::string::npos )
                                d = rest.size();
                            if ( d > c )
                                br.push_back( atoi( rest.c_str() + c ) );
                            c = d + 1;
                        }
                    m_chainOrd[rest.substr( 0, sp )] = br;
                }
                // "// @chaingroups pieceP 18|12|9|7": the sizes of the piece stage's class groups
                // and "// @chainplain chainAP 5|6|...": the maps too plain to stand alone
                auto numbers = [&]( const std::string &tag, std::vector<int> &to )
                {
                    if ( line.compare( 0, tag.size(), tag ) != 0 )
                        return;
                    to.clear();
                    for ( size_t c = tag.size(); c < line.size(); )
                    {
                        to.push_back( atoi( line.c_str() + c ) );
                        const size_t d = line.find( '|', c );
                        c = d == std::string::npos ? line.size() : d + 1;
                    }
                };
                numbers( "// @chaingroups pieceP ", m_pieceGroups );
                numbers( "// @chainplain chainAP ", m_plainMaps );
                // "// @chainopening chainAP 9|10|13": the classes streaming into an opening (flat labs only)
                // "// @chainss chainAP 4|17": the classes that sparkle most (supersampled in the runner)
                static const std::string Ztag = "// @chainopening ", Stag = "// @chainss ";
                const bool               is_ss = line.compare( 0, Stag.size(), Stag ) == 0;
                if ( is_ss || line.compare( 0, Ztag.size(), Ztag ) == 0 )
                {
                    const std::string rest = line.substr( is_ss ? Stag.size() : Ztag.size() );
                    const size_t      sp = rest.find( ' ' );
                    std::vector<int>  pos;
                    if ( sp != std::string::npos )
                        for ( size_t c = sp + 1; c < rest.size(); )
                        {
                            size_t d = rest.find( '|', c );
                            if ( d == std::string::npos )
                                d = rest.size();
                            if ( d > c )
                                pos.push_back( atoi( rest.c_str() + c ) );
                            c = d + 1;
                        }
                    ( is_ss ? m_chainSS : m_chainOpening )[rest.substr( 0, sp )] = pos;
                }
                // frozen likes: "const float chainAP = 0.4752;"
                static const std::string Ctag = "const float ";
                if ( line.compare( 0, Ctag.size(), Ctag ) == 0 )
                {
                    const size_t eq = line.find( '=' );
                    if ( eq != std::string::npos )
                    {
                        std::string name = line.substr( Ctag.size(), eq - Ctag.size() );
                        while ( !name.empty() && name.back() == ' ' )
                            name.pop_back();
                        m_chainConsts[name] = static_cast<float>( atof( line.c_str() + eq + 1 ) );
                    }
                }
            }
            // "int permCode( int i ) { if ( i == 0 ) return 228; ... }": the 24 stage orders
            m_permCodes = returnedValues( text, "permCode" );
        }
    }
}

/**  Class position of a knob value, exactly as the shader's pickStage().
 *
 * @param x  Knob value 0..1. (in)
 * @param n  Number of classes of the stage. (in)
 *
 * @return
 *   Position 0..n-1.
 **/
static int classPos( float x, int n )
{
    int k = static_cast<int>( ( x < 0.f ? 0.f : ( x > 1.f ? 1.f : x ) ) * n );
    return k > n - 1 ? n - 1 : k;
}

bool EffectShader::opensAt( int s, float x ) const
{
    auto c = m_chainOpening.find( kWalkKnob[s] );
    auto n = m_chainClasses.find( kWalkKnob[s] );
    if ( c == m_chainOpening.end() || n == m_chainClasses.end() || n->second.empty() )
        return false;
    const int k = classPos( x, static_cast<int>( n->second.size() ) );
    for ( int p : c->second )
        if ( p == k )
            return true;
    return false;
}

/**  The 3D labs' worlds as their cameras see them, read once: Engine/chain3d_worlds.tsv for the flight through them,
 * Engine/chain3d_slices.tsv for the cut (a world stretched along one direction draws the photo out into stripes, thin
 * walls that a fold core repeats down to dust leave a carpet of crumbs).
 *
 * @param slice  The slice lab's table instead of the 3D lab's. (in)
 *
 * @return
 *   The poorness -- the larger of the haze and the carpet share, for the cut of stripes, grain and crumbs -- of the
 * world at (space * 22 + core) * 22 + body (positions in the energy order); empty without the table.
 **/
static const std::vector<float> &worldPoornessTable( bool slice )
{
    static std::vector<float> table[2];
    static std::once_flag     once;
    std::call_once( once, []
    {
        for ( int which = 0; which < 2; ++which )
        {
            std::ifstream      in( which == 0 ? "../Engine/chain3d_worlds.tsv" // forward slashes: Windows and Linux
                                              : "../Engine/chain3d_slices.tsv" );
            std::string        line;
            std::vector<float> t( 20 * 22 * 22, 0.f );
            int                n = 0;
            while ( std::getline( in, line ) )
            {
                if ( line.empty() || line[0] == '#' )
                    continue;
                std::istringstream ss( line );
                int                sp = 0, co = 0, bo = 0;
                float              poorness = 0.f;
                if ( ss >> sp >> co >> bo >> poorness && sp >= 0 && sp < 20 && co >= 0 && co < 22 && bo >= 0
                     && bo < 22 )
                {
                    t[( sp * 22 + co ) * 22 + bo] = poorness;
                    ++n;
                }
            }
            if ( n == 20 * 22 * 22 )
                table[which] = t;
        }
    } );
    return table[slice ? 1 : 0];
}

float EffectShader::worldPoorness( const float *x ) const
{
    static const bool Off = getenv( "KALEIDO_NO_WORLD_FILTER" ) != nullptr;
    const bool        slice = isSliceLab();
    if ( Off || ( !slice && m_fragmentShaderFilename.find( "ChainLab3D" ) == std::string::npos ) )
        return 0.f;
    const std::vector<float> &t = worldPoornessTable( slice );
    if ( t.empty() )
        return 0.f;
    static const int N[3] = { 20, 22, 22 };
    int              pos[3];
    for ( int i = 0; i < 3; ++i )
    {
        const auto it = m_chainClasses.find( kWalkKnob[5 + i] );
        if ( it == m_chainClasses.end() || static_cast<int>( it->second.size() ) != N[i] )
            return 0.f; // the lab's class lists changed: the table no longer matches them
        pos[i] = classPos( x[5 + i], N[i] );
    }
    return t[( pos[0] * 22 + pos[1] ) * 22 + pos[2]];
}

/**  The flat labs' chain terms (Engine/chain2d_classes.tsv), read once.
 *
 * @return
 *   Per stage A..D (index 0..3) the terms of each class position, mush and blur interleaved, and at index 4 the two
 *   intercepts; empty without the table.
 **/
static const std::vector<std::vector<float>> &chainTermTable()
{
    static std::vector<std::vector<float>> table;
    static std::once_flag                  once;
    std::call_once( once, []
    {
        std::ifstream                   in( "../Engine/chain2d_classes.tsv" ); // forward slashes: Windows and Linux
        std::string                     line;
        std::vector<std::vector<float>> t( 5 );
        static const char              *Knob[4] = { "chainAP", "chainBP", "chainCP", "chainDP" };
        while ( std::getline( in, line ) )
        {
            if ( line.empty() || line[0] == '#' )
                continue;
            std::istringstream ss( line );
            std::string        knob;
            int                pos = 0;
            float              mush = 0.f, blur = 0.f;
            if ( !( ss >> knob >> pos >> mush >> blur ) )
                continue;
            int s = knob == "intercept" ? 4 : -1;
            for ( int i = 0; i < 4; ++i )
                if ( knob == Knob[i] )
                    s = i;
            if ( s < 0 || pos != static_cast<int>( t[s].size() ) / 2 )
                continue; // rows in order, one per class
            t[s].push_back( mush );
            t[s].push_back( blur );
        }
        if ( t[4].size() == 2 && !t[0].empty() && !t[1].empty() && !t[2].empty() && !t[3].empty() )
            table = t;
    } );
    return table;
}

float EffectShader::chainPoorness( const float *x ) const
{
    static const bool Off = getenv( "KALEIDO_NO_CHAIN_FILTER" ) != nullptr;
    if ( Off
         || ( m_fragmentShaderFilename.find( "ChainLab2D" ) == std::string::npos
              && m_fragmentShaderFilename.find( "FxChain" ) == std::string::npos ) )
        return 0.f;
    const std::vector<std::vector<float>> &t = chainTermTable();
    if ( t.empty() )
        return 0.f;
    float mush = t[4][0], blur = t[4][1];
    for ( int s = 0; s < 4; ++s )
    {
        const auto it = m_chainClasses.find( kWalkKnob[s] );
        const int  n = static_cast<int>( t[s].size() ) / 2;
        if ( it == m_chainClasses.end() || static_cast<int>( it->second.size() ) != n )
            return 0.f; // the lab's class lists changed: the table no longer matches them
        const int p = classPos( x[s], n );
        mush += t[s][2 * p];
        blur += t[s][2 * p + 1];
    }
    return mush > blur ? mush : blur;
}

float EffectShader::closedClass( int s, float x ) const
{
    auto n = m_chainClasses.find( kWalkKnob[s] );
    if ( n == m_chainClasses.end() || n->second.empty() )
        return x;
    const int   cnt = static_cast<int>( n->second.size() );
    const int   k = classPos( x, cnt );
    const float sub = x * cnt - static_cast<float>( k ); // the sub-variant (arms, mirrors ...) stays
    for ( int d = 1; d < cnt; ++d )
        for ( int sign = -1; sign <= 1; sign += 2 )
        {
            const int j = k + sign * d;
            if ( j < 0 || j >= cnt )
                continue;
            const float v = ( static_cast<float>( j ) + ( sub < 0.f ? 0.f : ( sub > 0.99f ? 0.99f : sub ) ) )
                            / static_cast<float>( cnt );
            if ( !opensAt( s, v ) )
                return v;
        }
    return x;
}

bool EffectShader::chainWantsSS() const
{
    if ( m_chainSS.empty() )
        return false;
    for ( int s = 0; s < 4; ++s )
    {
        auto ss = m_chainSS.find( kWalkKnob[s] );
        auto n = m_chainClasses.find( kWalkKnob[s] );
        if ( ss == m_chainSS.end() || ss->second.empty() || n == m_chainClasses.end() || n->second.empty() )
            continue;
        const int  cnt = static_cast<int>( n->second.size() );
        const auto has = [&]( float x )
        { return std::find( ss->second.begin(), ss->second.end(), classPos( x, cnt ) ) != ss->second.end(); };
        if ( has( m_walk.x0[s] ) || ( m_walk.fading[s] && has( m_walk.x1[s] ) ) )
            return true;
        if ( m_walk.phase != 0
             && ( has( m_walk.old.x0[s] ) || ( m_walk.old.fading[s] && has( m_walk.old.x1[s] ) ) ) )
            return true;
    }
    return false;
}

// ---- Taste per chain class ---------------------------------------------------
// A like or a skip of a whole scene says little about a chain lab, whose walk
// shows dozens of chains in one activation; what was on screen says more.  The
// classes shown at the moment weigh a little more (like) or less (skip), within
// [0.6, 1.6]: a liked class comes about twice as often as a skipped one, never
// always and never never, and the music still picks the region.

std::string EffectShader::classTasteKey( const char *knob, const std::string &cls )
{
    std::string k = std::string( knob ) + "/" + cls;
    for ( size_t i = std::strlen( knob ) + 1; i < k.size(); ++i )
        if ( k[i] == '/' || k[i] == '\\' )
            k[i] = '_';
    return k;
}

float EffectShader::classTaste( int s, float x ) const
{
    if ( M_ClassTaste.empty() )
        return 1.f;
    auto n = m_chainClasses.find( kWalkKnob[s] );
    if ( n == m_chainClasses.end() || n->second.empty() )
        return 1.f;
    auto t = M_ClassTaste.find(
        classTasteKey( kWalkKnob[s], n->second[classPos( x, static_cast<int>( n->second.size() ) )] ) );
    return t == M_ClassTaste.end() ? 1.f : t->second;
}

float EffectShader::classNoveltyAt( int s, float x, double now ) const
{
    if ( !M_ClassNovelty || M_ClassSeen.empty() )
        return 1.f;
    auto n = m_chainClasses.find( kWalkKnob[s] );
    if ( n == m_chainClasses.end() || n->second.empty() )
        return 1.f;
    auto t = M_ClassSeen.find(
        classTasteKey( kWalkKnob[s], n->second[classPos( x, static_cast<int>( n->second.size() ) )] ) );
    // a stamp from the future (the clock was set back) counts as just seen
    return classNovelty( t == M_ClassSeen.end() ? -1.0 : ( now > t->second ? now - t->second : 0.0 ) );
}

/**  Whether a shader text declares the walk host: "uniform float walkHost", with any spaces between the words (the
 * layout may align a run of declarations).
 *
 * @param t  The shader text. (in)
 *
 * @return
 *   True if the declaration is there.
 **/
static bool declaresWalkHost( const std::string &t )
{
    for ( size_t at = t.find( "walkHost" ); at != std::string::npos; at = t.find( "walkHost", at + 1 ) )
    {
        size_t e = at;
        auto   word_before = [&]( const char *w )
        {
            while ( e > 0 && ( t[e - 1] == ' ' || t[e - 1] == '\t' ) )
                --e;
            const size_t n = strlen( w );
            if ( e == at || e < n || t.compare( e - n, n, w ) != 0 )
                return false;
            e -= n;
            return true;
        };
        if ( word_before( "float" ) && word_before( "uniform" ) )
            return true;
    }
    return false;
}

/**  Whether a fragment file is a chain lab the host can walk: it declares the walk host and lists its classes.
 *
 * @param path  The fragment file, as the entry names it. (in)
 *
 * @return
 *   True if the file declares "uniform float walkHost" and has a "// @chainclasses " line.
 *
 * Read once per file and cached: a preset holds a few lab files and many entries of them (the genre variants).
 **/
static bool sourceHasWalk( const std::string &path )
{
    static std::map<std::string, bool> cache;
    auto                               it = cache.find( path );
    if ( it == cache.end() )
    {
        const std::string t = textFileRead( path.c_str() );
        it = cache.emplace( path, declaresWalkHost( t ) && t.find( "// @chainclasses " ) != std::string::npos ).first;
    }
    return it->second;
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

void EffectShader::prepareModulation() const
{
    // (switched off, nothing is decided: it may be switched on later)
    if ( m_modPrepared || !M_ModOn )
        return;
    m_modPrepared = true;
    if ( !m_compileFile.empty() || m_fragmentShaderFilename.empty() )
        return;
    const std::string src = textFileRead( m_fragmentShaderFilename.c_str() );
    // the walking labs walk on their own; and a transition keeps its constants (04.12.2026): it must end exactly in
    // the two scenes it joins, and its constants hold those ends -- a front that clears the frame at 1.07, an ease
    // that reaches 1 -- while it lasts seconds, not the minutes the modulators are made for.  213 transitions had up
    // to six constants moving; Push's ease stopped at two thirds of its way and the rest of it came in one frame at
    // the end of the fade (the bench with the event piece; PresetEditor --transcheck has no modulation and never saw
    // it).
    // The voices the scene shows by itself, in its source or through a formula of its preset entry.
    m_modOwn = musicpatch::ownVoices( src );
    static const std::pair<int, int> Reads[] = {
        { ExprVars::V_KICK, musicpatch::KICK },       { ExprVars::V_BEAT, musicpatch::KICK },
        { ExprVars::V_DOWNBEAT, musicpatch::KICK },   { ExprVars::V_SNARE, musicpatch::SNARE },
        { ExprVars::V_ONSET, musicpatch::SNARE },     { ExprVars::V_HAT, musicpatch::HAT },
        { ExprVars::V_CENTROID, musicpatch::TIMBRE }, { ExprVars::V_BARPH, musicpatch::PHRASE },
        { ExprVars::V_BUILDUP, musicpatch::BUILDUP }, { ExprVars::V_SWELL, musicpatch::SWELL },
        { ExprVars::V_LEVEL, musicpatch::SWELL },     { ExprVars::V_AROUSAL, musicpatch::SWELL } };
    for ( const ExprEntry &e : m_exprs )
        for ( const std::pair<int, int> &r : Reads )
            if ( e.prog.reads( r.first ) )
                m_modOwn |= 1u << r.second;
    if ( src.empty() || src.find( "// @chainclasses" ) != std::string::npos
         || m_fragmentShaderFilename.find( "Transitions" ) != std::string::npos
         || const_cast<EffectShader *>( this )->isWalkingLab() )
        return;
    // the knobs that may move at all: float knobs no formula drives
    std::set<std::string>    driven;
    std::vector<int>         cand;
    std::vector<std::string> names;
    for ( const ExprEntry &e : m_exprs )
        driven.insert( e.name );
    for ( unsigned int i = 0; i < m_uniforms.size(); ++i )
    {
        float              lo, hi;
        const std::string &n = m_uniforms[i]->getName();
        if ( m_uniforms[i]->floatRange( lo, hi ) && hi - lo > 1e-6f && !driven.count( n ) && n != "power" )
        {
            cand.push_back( static_cast<int>( i ) );
            names.push_back( n );
        }
    }
    // What was measured of the scene (Engine/places.tsv); without it the scan has to do.  A measuring run moves every
    // number; one that proves the table moves what the table says.
    const size_t folder = m_fragmentShaderFilename.find_last_of( "\\/" ),
                 dot = m_fragmentShaderFilename.rfind( ".frag" );
    // A scene with a geometry of its own has more stages; all of them are read, in the order they run, the generator
    // last (as Tools/place_table.py does for the hash).
    const BodyE                                      form = body();
    std::vector<std::pair<std::string, std::string>> stages;
    std::string                                      all = src;
    for ( const char *ext : { ".vert", ".tesc", ".tese", ".geom", ".comp" } )
        if ( form != FLAT )
        {
            const std::string s = textFileRead( ( m_fragmentShaderFilename.substr( 0, dot ) + ext ).c_str() );
            if ( !s.empty() )
                stages.emplace_back( ext, s );
            all += s;
        }
    const std::string name =
        ( form == FLAT ? "" : "Scene3D/" )
        + m_fragmentShaderFilename.substr( folder + 1, dot == std::string::npos ? dot : dot - folder - 1 );
    const bool                probing = placeprobe::file() != nullptr, proving = placeprobe::proving();
    const placeprobe::KnownS *known = probing && !proving ? nullptr : placeprobe::known( name, all );
    // (what is in a space of its own only moves as it was measured: no scan tells what a corner does to the picture)
    if ( ( proving || ( form != FLAT && !probing ) ) && !known )
        return;
    // A scene that draws over its own last picture adds up what a number does, frame after frame: 0.98 of the picture
    // moved a little is white or black after a second.  Its numbers stay; its knobs drift, and the music leaves them.
    const bool feedback = src.find( "texPrevFrame" ) != std::string::npos;
    if ( feedback && probing )
        return;
    // where the moving source and the scan's verdict live (written once per source; a changed source, or a
    // knob the verdict does not name, scans again)
    // (one name however the preset spells the path: "..\\Scene2D\\X.frag" and "..\Scene2D\X.frag" are one file; and
    // another one for each kind of choice, for a second process may choose otherwise while a show runs)
    std::string base;
    for ( char c : m_fragmentShaderFilename )
    {
        if ( c == '\\' || c == '/' || c == ':' )
            c = '_';
        if ( c == '_' && !base.empty() && base.back() == '_' )
            continue;
        base += c;
    }
    while ( !base.empty() && ( base[0] == '.' || base[0] == '_' ) )
        base.erase( 0, 1 );
    base = ( proving ? "proof_" : probing ? "all_"
                              : known     ? ""
                                          : "scan_" )
           + base;
    const QString path = SettingsFile::writablePath( QString( "..\\cache\\modsrc\\" ) + QString::fromStdString( base ),
                                                     SettingsFile::UserDir::Cache );
    const std::string file = path.toLocal8Bit().constData();
    const std::string side = file + ".scan", shape_file = file.substr( 0, file.rfind( '.' ) ) + ".vert";
    uint64_t          h = 1469598103934665603ull; // FNV-1a of the source and the scan's revision
    // (revision 7, 03.12.2026: a step of a cell's number is a switch -- ShaderModScan's m_spaceS; 8: a hash's
    // argument is one too; 9: a constant that is a region's whole value, compared, switches the region; 10,
    // 04.12.2026: a hash written out, fract( sin( x ) * 43758.5453 ), is a hash too; 11: mod()'s period and a factor
    // of an angle from atan() stay; 12: nothing in a field's step, stateStep(); 13, 24.12.2026: a call goes to the
    // overload that takes as many arguments; 14, 25.12.2026: up to twelve numbers, each with every place it stands
    // in; 15: what moves the camera or the photo as a whole is marked, the music must not have it; 16: a factor of a
    // position that starts anew at its end stays, and so do the numbers of a scene that draws over its last picture;
    // 17: a knob is still the knob behind a clamp() or a sine, and inside a function: it moves the view as well)
    for ( unsigned char c : all + ( known ? "#places 2 " + known->line : std::string( "#modscan 17" ) ) )
        h = ( h ^ c ) * 1099511628211ull;
    char hs[24];
    snprintf( hs, sizeof hs, "%016llx", static_cast<unsigned long long>( h ) );
    std::map<std::string, std::string> verdict;   // knob -> class, with a z for one the music must not have
    std::vector<std::string>           slotText;  // per constant slot: "6.0 in main"
    std::vector<char>                  slotStill; // the music must not have it
    bool                               cached = false;
    if ( !probing )
    {
        std::istringstream in( textFileRead( side.c_str() ) );
        std::string        line;
        if ( std::getline( in, line ) && line == std::string( "modscan " ) + hs )
        {
            cached = true;
            while ( std::getline( in, line ) )
            {
                if ( line.rfind( "knob ", 0 ) == 0 )
                {
                    const size_t sp = line.find( ' ', 5 );
                    if ( sp != std::string::npos )
                        verdict[line.substr( 5, sp - 5 )] = line.substr( sp + 1 );
                }
                else if ( line.rfind( "slot ", 0 ) == 0 || line.rfind( "still ", 0 ) == 0 )
                {
                    slotText.push_back( line.substr( line.find( ' ' ) + 1 ) );
                    slotStill.push_back( line[1] == 't' );
                }
            }
            for ( const std::string &n : names )
                if ( !verdict.count( n ) )
                    cached = false;
            if ( !slotText.empty() && textFileRead( file.c_str() ).empty() )
                cached = false;
        }
    }
    if ( !cached )
    {
        verdict.clear();
        slotText.clear();
        const bool judging = probing || !known; // (what is in the table needs no judging)
        // The stages in front of the fragments: which of their outputs carry a clock, and the vertex stage by itself if
        // its shape may move.
        std::vector<std::string>       clocks;
        std::unique_ptr<modscan::Scan> shape;
        std::set<std::string>          fixed; // knobs that stay
        for ( const std::pair<std::string, std::string> &x : stages )
        {
            const bool generator = x.first == ".comp", corners = x.first == ".vert" && form == SOFT;
            if ( !judging && !corners )
                continue;
            auto stage = std::make_unique<modscan::Scan>( x.second, judging, clocks );
            for ( const std::string &n : names )
                if ( judging && stage->uses( n )
                     && ( generator || form == RIGID || !stage->clockUses( n ).empty() ) )
                    fixed.insert( n ); // (the generator does not hear of it, a model keeps its shape)
            if ( !generator )
                clocks = stage->clockOuts();
            if ( corners )
                shape = std::move( stage );
        }
        const modscan::Scan scan( src, judging, clocks );
        for ( const std::string &n : names )
        {
            verdict[n] = known ? "-" : modscan::className( scan.classifyName( n ) );
            if ( probing && !known && ( fixed.count( n ) || !scan.clockUses( n ).empty() ) )
                verdict[n] = "time"; // (compared once as well, it would count as a step only)
            if ( !known
                 && ( scan.movesView( size_t( -1 ), n )
                      || ( shape && shape->uses( n ) && shape->movesView( size_t( -1 ), n ) ) ) )
                verdict[n] += 'z';
        }
        std::vector<modscan::Literal> lits, corners;
        if ( ( plainFragment() || form != FLAT ) && !feedback )
        {
            const auto chosen = [&]( bool of_shape )
            {
                std::vector<double> v = known ? known->values( of_shape ) : std::vector<double>();
                v.resize( std::min<size_t>( v.size(), ModSlots ) );
                return v;
            };
            lits = known     ? scan.numbers( chosen( false ) )
                   : probing ? scan.allNumbers( placeprobe::MaxNumbers )
                             : scan.pickLiterals( ModSlots );
            if ( shape )
                corners = known ? shape->numbers( chosen( true ) ) : shape->allNumbers( placeprobe::MaxNumbers );
            for ( modscan::Literal &l : corners )
                l.slot += known ? 0 : modscan::Scan::slotsOf( lits );
        }
        const size_t slots_n =
            static_cast<size_t>( std::max( modscan::Scan::slotsOf( lits ), modscan::Scan::slotsOf( corners ) ) );
        slotText.assign( slots_n, std::string() );
        slotStill.assign( slots_n, 0 );
        for ( const std::vector<modscan::Literal> *of : { &lits, &corners } )
        {
            const modscan::Scan &by = of == &lits ? scan : *shape;
            for ( const modscan::Literal &l : *of )
            {
                std::string &t = slotText[static_cast<size_t>( l.slot )];
                t = !t.empty() ? t + "+" // a plus per further place, a v for the vertex stage
                               : ( of == &lits ? "" : "v" ) + by.tokens()[l.tok].s + " in " + l.where;
                if ( probing && !known ) // a letter per place: what the scan thinks of it
                    t += by.angled( l.tok ) ? 'a' : modscan::className( l.cls )[0];
                if ( !known && by.movesView( l.tok ) )
                    slotStill[static_cast<size_t>( l.slot )] = 1;
            }
        }
        QDir().mkpath( QFileInfo( path ).absolutePath() );
        const auto write = []( const std::string &to, const std::string &text )
        {
            if ( textFileRead( to.c_str() ) == text )
                return;
            std::ofstream o( to, std::ios::binary );
            o << text;
        };
        if ( slots_n > 0 || ( probing && ( plainFragment() || form != FLAT ) ) )
        {
            write( file, scan.rewrite( lits, probing, static_cast<int>( slots_n ) ) );
            if ( shape )
                write( shape_file, shape->rewrite( corners, false, static_cast<int>( slots_n ) ) );
        }
        if ( probing )
        {
            // for the bench: the clocks' rounds, and what the scan says of the numbers
            m_probe = std::make_shared<placeprobe::SceneS>();
            for ( const modscan::Scan::SiteS &x : scan.sites() )
                m_probe->sites.push_back( x.text );
            for ( size_t k = 0; k < slotText.size(); ++k )
                if ( slotStill[k] )
                    m_probe->notes.push_back( "view\t" + slotText[k] );
            for ( const auto &kv : verdict )
                if ( kv.second.back() == 'z' )
                    m_probe->notes.push_back( "view\t" + kv.first );
            if ( !known )
                for ( const std::vector<modscan::Literal> *of : { &lits, &corners } )
                    for ( const std::pair<int, int> &r : ( of == &lits ? scan : *shape ).rivals( *of ) )
                        m_probe->notes.push_back( "rival\t" + slotText[static_cast<size_t>( r.first )] + "\t"
                                                  + slotText[static_cast<size_t>( r.second )] );
        }
        else
        {
            std::ofstream o( side, std::ios::binary );
            o << "modscan " << hs << "\n";
            for ( const auto &kv : verdict )
                o << "knob " << kv.first << " " << kv.second << "\n";
            for ( size_t k = 0; k < slotText.size(); ++k )
                o << ( slotStill[k] ? "still " : "slot " ) << slotText[k] << "\n";
        }
    }
    for ( size_t k = 0; k < names.size(); ++k )
    {
        placeprobe::KnownS::KnobS way;
        way.way = 0.9f;
        const std::string &v = verdict[names[k]];
        bool               free = v.rfind( "cont", 0 ) == 0;
        way.still = feedback || ( !known && v.back() == 'z' );
        if ( known )
        {
            const auto measured = known->knobs.find( names[k] );
            free = measured != known->knobs.end();
            if ( free )
                way = measured->second;
        }
        else if ( probing )
            free = v.rfind( "time", 0 ) != 0;
        if ( free )
        {
            m_modKnobs.push_back( cand[k] );
            m_modKnobWay.push_back( way );
        }
    }
    if ( ( probing ? plainFragment() || form != FLAT : !slotText.empty() )
         && !textFileRead( file.c_str() ).empty() )
    {
        m_modFile = file;
        if ( form == SOFT && !textFileRead( shape_file.c_str() ).empty() )
            m_modShape = shape_file;
        m_modConsts = static_cast<int>( slotText.size() );
        m_modConstWay.assign( slotText.size(), placeprobe::KnownS::NumberS() );
        for ( size_t k = 0; k < slotText.size(); ++k )
        {
            placeprobe::KnownS::NumberS &n = m_modConstWay[k];
            n.way = 0.45f;
            if ( known && k < known->numbers.size() )
                n = known->numbers[k];
            else
                n.still = slotStill[k] != 0;
        }
        m_modConstText = slotText;
    }
}

void EffectShader::forgetModulation()
{
    m_modPrepared = m_modWired = false;
    m_modFile.clear();
    m_modShape.clear();
    m_modConsts = m_modConstsOn = 0;
    m_modConstWay.clear();
    m_modConstText.clear();
    m_modKnobs.clear();
    m_modKnobWay.clear();
    m_modKnobLoc.clear();
    m_modKnobX.clear();
    std::fill( std::begin( m_modConstNow ), std::end( m_modConstNow ), 0.f );
    m_modProg = 0;
    m_modConstLoc = -1;
    m_audition = AuditionS();
}

void EffectShader::locateModulation()
{
    if ( m_modProg == m_shProgId )
        return;
    m_modProg = m_shProgId;
    m_modConstLoc = m_modConsts ? glGetUniformLocation( m_shProgId, "kmodC_" ) : -1;
    m_modKnobLoc.assign( m_modKnobs.size(), -1 );
    for ( size_t k = 0; k < m_modKnobs.size(); ++k )
        m_modKnobLoc[k] =
            glGetUniformLocation( m_shProgId, m_uniforms[static_cast<size_t>( m_modKnobs[k] )]->getName().c_str() );
}

void EffectShader::uploadModulation() const
{
    for ( size_t k = 0; k < m_modKnobX.size() && k < m_modKnobLoc.size(); ++k )
    {
        if ( m_modKnobLoc[k] < 0 )
            continue;
        const Uniform *u = m_uniforms[static_cast<size_t>( m_modKnobs[k] )];
        float          lo, hi;
        u->floatRange( lo, hi );
        const float v = u->snapshotValue() + m_modKnobX[k] * 0.5f * ( hi - lo );
        glUniform1f( m_modKnobLoc[k], std::clamp( v, std::min( lo, hi ), std::max( lo, hi ) ) );
    }
    if ( m_modConstLoc >= 0 )
        glUniform1fv( m_modConstLoc, m_modConsts, m_modConstNow );
}

void EffectShader::restModulation()
{
    if ( m_modConsts == 0 && m_modKnobs.empty() )
        return;
    locateModulation();
    const float dt = std::clamp( m_lastSceneTime - m_modLastT, 0.f, 0.1f ), left = std::exp( -4.f * dt );
    m_modLastT = m_lastSceneTime;
    m_modWired = false; // switched on again it is wired anew, and what is left then goes on dying away
    const auto rest = [left]( float x )
    { return std::fabs( x ) < 2e-4f ? 0.f : x * left; };
    for ( float &c : m_modConstNow )
        c = rest( c );
    for ( float &x : m_modKnobX )
        x = rest( x );
    // (every frame: a program keeps what it was given last, and two entries may share one)
    uploadModulation();
}

void EffectShader::applyModulation( const AudioFeatures &f )
{
    if ( M_FreezeTime >= 0.f || m_shProgId == 0 || placeprobe::file() )
        return;
    if ( !M_ModOn )
    {
        restModulation();
        return;
    }
    prepareModulation();
    const int knobs = static_cast<int>( m_modKnobs.size() );
    if ( knobs + m_modConsts == 0 )
        return;
    const float now = m_lastSceneTime;
    if ( !m_modWired )
    {
        // (built while the modulation was switched off, the program has no numbers to move: outdated())
        m_modProg = 0;
        locateModulation();
        m_modConstsOn = m_modConstLoc >= 0 ? m_modConsts : 0;
        std::copy( std::begin( m_modConstNow ), std::end( m_modConstNow ), std::begin( m_modConstLeft ) );
        m_modKnobLeft = m_modKnobX;
        m_modKnobLeft.resize( m_modKnobs.size(), 0.f );
        modulation::Rng rng;
        rng.s = m_modSeed;
        const float amount = std::clamp( M_ModAmount * M_ModUser, 0.f, 2.f );
        // the drift keeps to the best numbers; the music tries them all (startAudition())
        m_modPatch.wire( rng, knobs, std::min( m_modConstsOn, ModDriftSlots ), amount );
        m_modBank.reset( m_modSeed * 2654435761u + 1u, M_ModRate );
        startAudition();
        m_modWired = true;
        m_modLastT = m_modStart = now;
        static const bool Log = getenv( "KALEIDO_MOD_LOG" ) != nullptr || getenv( "KALEIDO_SEED" ) != nullptr;
        if ( Log && !m_modPatch.routes.empty() )
            fprintf( stderr, "MOD %s: %s\n", fragmentName(), modInfo().c_str() );
    }
    if ( m_modPatch.routes.empty() && !m_audition.on )
        return;
    modulation::MusicIn m;
    m.arousal = f.arousal;
    m.swell = f.swell;
    m.level = f.overallLevel;
    m.centroid = f.spectralCentroid;
    m.chromaHue = f.chromaHue;
    m.presence = f.musicPresence;
    m.section = f.sectionCount;
    const float dt = std::max( 0.f, now - m_modLastT );
    m_modBank.step( dt, m );
    m_modLastT = now;
    locateModulation();
    if ( m_audition.on )
    {
        const int wired = m_musicPatch.wirings();
        m_musicPatch.step( *M_Voices, f, dt );
        static const bool LogMusic = getenv( "KALEIDO_MOD_LOG" ) != nullptr;
        if ( LogMusic && m_musicPatch.wirings() != wired )
            fprintf( stderr, "MUSIC %s at %.2f s: %s\n", fragmentName(), now, musicInfo().c_str() );
    }
    // The drift, each place in proportion to its way.  Where the music plays a place, less of it is left: two hands on
    // one knob blur what the music says.  KALEIDO_MOD_DRIFT=0: none, to measure what the music does alone.
    static const float Drift = getenv( "KALEIDO_MOD_DRIFT" ) ? strtof( getenv( "KALEIDO_MOD_DRIFT" ), nullptr ) : 1.f;
    const float        ramp = m_modPatch.ramp( now - m_modStart );
    float              consts[ModSlots] = {};
    m_modKnobX.assign( m_modKnobs.size(), 0.f );
    m_modKnobRoom.assign( m_modKnobs.size(), 0.f );
    for ( const modulation::Route &ro : m_modPatch.routes )
    {
        const size_t t = static_cast<size_t>( std::max( ro.target, 0 ) );
        // (the places in the order of startAudition(): the constants, then the knobs)
        const int   p = !m_audition.on ? -1 : ro.isConst ? ro.target
                                                         : m_modConstsOn + ro.target;
        const float depth = Drift * ro.depth * ramp * ( 1.f - 0.6f * m_musicPatch.taken( p ) ),
                    x = ro.sign * m_modBank.out( ro.family, ro.channel ) * depth;
        if ( ro.isConst && t < m_modConstWay.size() && t < ModSlots )
            consts[t] = x * m_modConstWay[t].way / 0.45f;
        else if ( !ro.isConst && t < m_modKnobX.size() )
        {
            m_modKnobX[t] = x * m_modKnobWay[t].way / 0.9f;
            m_modKnobRoom[t] = std::fabs( depth ) * m_modKnobWay[t].way / 0.9f;
        }
    }
    // The music (MusicPatch.h), and how far the two may go together, with what was left when it was wired.
    const float left = std::exp( -4.f * std::min( dt, 0.1f ) );
    for ( int k = 0; k < m_modConstsOn && k < ModSlots; ++k )
    {
        const float way = m_modConstWay[static_cast<size_t>( k )].way;
        consts[k] += m_audition.on ? m_musicPatch.at( k, *M_Voices ) : 0.f;
        m_modConstLeft[k] *= left;
        m_modConstNow[k] = musicpatch::softly( consts[k] + m_modConstLeft[k], way );
    }
    for ( size_t k = 0; k < m_modKnobX.size(); ++k )
    {
        // A knob rolled at the end of its range, or beside a place where the picture jumps, makes room first: the
        // whole swing fits in, and no movement is cut off.
        const int p = m_modConstsOn + static_cast<int>( k );
        if ( m_audition.on )
        {
            m_modKnobX[k] += m_musicPatch.at( p, *M_Voices );
            m_modKnobRoom[k] += m_musicPatch.swing( p, *M_Voices );
        }
        const float rest = knobRest( k, m_modKnobRoom[k] );
        m_modKnobLeft[k] *= left;
        m_modKnobX[k] = rest - knobAt( k ) + musicpatch::softly( m_modKnobX[k], m_modKnobRoom[k] ) + m_modKnobLeft[k];
    }
    uploadModulation();
}

float EffectShader::knobAt( size_t k ) const
{
    const Uniform *u = m_uniforms[static_cast<size_t>( m_modKnobs[k] )];
    float          lo, hi;
    u->floatRange( lo, hi );
    return std::clamp( 2.f * ( u->snapshotValue() - lo ) / std::max( hi - lo, 1e-6f ) - 1.f, -1.f, 1.f );
}

float EffectShader::knobRest( size_t k, float &need ) const
{
    return m_modKnobWay[k].rest( knobAt( k ), need );
}

void EffectShader::startAudition()
{
    m_audition = AuditionS();
    const float amount = std::clamp( M_ModAmount * M_ModUser * M_MusicPlay, 0.f, 2.f );
    m_musicPatch.start( m_modSeed * 1597334677u + 3u, amount );
    // The scenes themselves; an overlay or a transition keeps to the drift.
    if ( !M_Voices || amount <= 0.f
         || ( body() == FLAT
              && ( !plainFragment() || m_fragmentShaderFilename.find( "Scene2D" ) == std::string::npos ) ) )
        return;
    AuditionS &a = m_audition;
    for ( int k = 0; k < m_modConstsOn; ++k )
    {
        const placeprobe::KnownS::NumberS &n = m_modConstWay[static_cast<size_t>( k )];
        musicpatch::PlaceS                 p;
        p.index = k;
        p.isConst = true;
        p.most = n.way;
        p.still = n.still;
        p.effect.vis = n.vis; // the most it did in the measuring run: what may come
        p.effect.disp = n.disp;
        p.effect.whole = n.carry;
        p.effect.gain = n.gain;
        p.shows = 0.f;
        p.sure = 0.f; // (its way has to be tried first)
        a.places.push_back( p );
    }
    for ( size_t k = 0; k < m_modKnobs.size(); ++k )
    {
        musicpatch::PlaceS p;
        p.index = static_cast<int>( k );
        p.most = std::min( m_modKnobWay[k].way, 0.8f );
        knobRest( k, p.most );
        p.still = m_modKnobWay[k].still;
        p.shows = 0.f;
        p.sure = 0.f;
        a.places.push_back( p );
    }
    for ( size_t k = a.places.size(); k > 0; --k )
        if ( !a.places[k - 1].still )
        {
            LookPairS l;
            l.place = static_cast<int>( k ) - 1;
            a.todo.push_back( l );
        }
    a.on = !a.todo.empty();
}

float EffectShader::movePlace( const musicpatch::PlaceS &p, float x, int side, bool farthest ) const
{
    const size_t i = static_cast<size_t>( p.index );
    const float  by = static_cast<float>( side ) * x;
    if ( p.isConst )
    {
        float c[ModSlots];
        std::copy( std::begin( m_modConstNow ), std::end( m_modConstNow ), std::begin( c ) );
        c[i] = farthest ? by : c[i] + by;
        if ( m_modConstLoc >= 0 )
            glUniform1fv( m_modConstLoc, m_modConsts, c );
        return by;
    }
    float       need = x;
    const float from = std::clamp( farthest ? knobRest( i, need ) : knobAt( i ) + m_modKnobX[i], -1.f, 1.f ),
                to = std::clamp( from + by, -1.f, 1.f );
    float       lo, hi;
    m_uniforms[static_cast<size_t>( m_modKnobs[i] )]->floatRange( lo, hi );
    if ( m_modKnobLoc[i] >= 0 )
        glUniform1f( m_modKnobLoc[i], lo + 0.5f * ( hi - lo ) * ( 1.f + to ) );
    return to - from;
}

void EffectShader::stepAudition()
{
    AuditionS &a = m_audition;
    // (switched off in the menu while the scene runs: nothing moves the places any more, so nothing may put them back)
    if ( !M_ModOn || !a.on || !m_modWired || m_modProg != m_shProgId || m_modKnobX.size() != m_modKnobs.size() )
        return;
    // A scene that builds up from black shows nothing at first.
    if ( m_lastSceneTime - m_modStart < 1.f )
        return;
    ++a.frame;
    if ( a.begun && a.todo.empty() && a.flying.empty() && m_lastSceneTime >= a.again )
    {
        // Again, one place after the other, every second time one that plays: the photo, the music and the scene's own
        // course change what a place does.
        const bool plays = ++a.turn & 1;
        const int  n = static_cast<int>( a.places.size() );
        int       &at = plays ? a.nextPlayed : a.next;
        for ( int k = 0; k < n && a.todo.empty(); ++k )
        {
            at = ( at + 1 ) % n;
            if ( a.places[static_cast<size_t>( at )].still || ( plays && m_musicPatch.taken( at ) <= 0.f ) )
                continue;
            LookPairS l;
            l.place = at;
            a.todo.push_back( l );
        }
        a.again = m_lastSceneTime + 2.f;
    }
    // (the oldest first: the ring of buffers goes round, and two scenes in their first looks would take each other's)
    if ( !a.flying.empty() && a.frame - a.flying.front().frame >= Audition::Age )
        judgeLookPair();
    else if ( !a.todo.empty() )
    {
        LookPairS l = a.todo.back();
        a.todo.pop_back();
        const musicpatch::PlaceS &p = a.places[static_cast<size_t>( l.place )];
        const float x = l.deep ? musicpatch::Patch::reach( musicpatch::SLOW, p, true ) : ( p.isConst ? 0.012f : 0.03f );
        Audition::StateS          s;
        l.pair = Audition::begin( s );
        glUniform2f( m_texSizeRcpUni, static_cast<float>( Audition::W ), static_cast<float>( Audition::H ) );
        const auto paint = [this]
        { paintBench( false ); };
        const float up = movePlace( p, x, 1, l.deep );
        Audition::shoot( l.pair, 0, paint );
        const float down = movePlace( p, x, -1, l.deep );
        Audition::shoot( l.pair, 1, paint );
        if ( l.deep ) // (with where it rests, at the same moment: what the ends are compared with)
        {
            movePlace( p, x, 0, true );
            Audition::shoot( l.pair, 2, paint );
        }
        movePlace( p, 0.f, 0, false );
        glUniform2f( m_texSizeRcpUni, static_cast<float>( m_width ), static_cast<float>( m_height ) );
        Audition::end( s );
        l.step = 0.5f * ( up - down );
        l.frame = a.frame;
        a.flying.push_back( l );
    }
}

void EffectShader::judgeLookPair()
{
    AuditionS      &a = m_audition;
    const LookPairS l = a.flying.front();
    a.flying.erase( a.flying.begin() );
    musicpatch::PlaceS       &p = a.places[static_cast<size_t>( l.place )];
    static std::vector<float> s_rgba; // one for all scenes: a scene stays in memory long after it was shown
    if ( !Audition::read( l.pair, l.deep ? 3 : 2, s_rgba ) )
        a.todo.push_back( l ); // its buffer went to another scene: once more
    else
    {
        constexpr size_t One = static_cast<size_t>( Audition::ReadW ) * Audition::ReadH * 4;
        const float     *up = s_rgba.data(), *down = up + One;
        bool             dark = false;
        if ( !l.deep )
            p.look( l.step > 1e-4f ? musicpatch::measure( up, down, Audition::ReadW, Audition::ReadH, l.step )
                                   : musicpatch::EffectS() );
        else
            // As far as the music may take it: a place that empties the picture there may go half as far.
            switch ( musicpatch::tried( up, down, down + One, Audition::ReadW, Audition::ReadH ) )
            {
                case musicpatch::HOLDS:
                    p.sure = std::max( p.sure, l.step );
                    if ( l.step < 0.8f * musicpatch::Patch::reach( musicpatch::SLOW, p, true ) )
                        p.most = std::min( p.most, l.step ); // (there was no more room)
                    break;
                case musicpatch::EMPTIES:
                    p.most = std::min( p.most, 0.5f * l.step );
                    p.sure = std::min( p.sure, p.most );
                    break;
                default:
                    dark = true; // (the next look at it asks for another try)
            }
        // (tried again whenever it may go farther than it was tried)
        if ( !dark && musicpatch::Patch::reach( musicpatch::SLOW, p, true ) > 1.25f * p.sure + 1e-3f )
        {
            LookPairS d = l;
            d.deep = true;
            a.todo.insert( a.todo.begin(), d );
        }
        if ( a.begun )
            m_musicPatch.setPlace( l.place, p );
    }
    if ( a.begun || !a.todo.empty() || !a.flying.empty() )
        return;
    a.begun = true;
    a.again = m_lastSceneTime + 2.f;
    m_musicPatch.setPlaces( a.places, m_modOwn );
    static const bool Log = getenv( "KALEIDO_MOD_LOG" ) != nullptr;
    if ( Log )
        for ( const musicpatch::PlaceS &q : a.places )
            fprintf(
                stderr,
                "PLACE %s %s: shows %.2f, moves %.3f, as a whole %.2f by %.3f, light %.2f by %.2f, most %.2f%s\n",
                fragmentName(),
                q.isConst
                    ? m_modConstText[static_cast<size_t>( q.index )].c_str()
                    : m_uniforms[static_cast<size_t>( m_modKnobs[static_cast<size_t>( q.index )] )]->getName().c_str(),
                q.effect.vis, q.effect.disp, q.effect.glob, q.effect.whole, q.effect.light, q.effect.gain, q.most,
                q.still ? ", still" : "" );
}

void EffectShader::paintBench( bool )
{
    glDrawArrays( GL_TRIANGLES, 0, 3 );
}

void EffectShader::probePlaces()
{
    if ( !m_probe || !m_glReady || m_shProgId == 0 || m_modFile.empty()
         || ( body() == FLAT && m_fragmentShaderFilename.find( "Scene2D" ) == std::string::npos )
         || ++m_probeDraws < 25 )
        return;
    placeprobe::SceneS &s = *m_probe;
    s.name = fragmentName();
    s.prog = m_shProgId;
    s.size = m_texSizeRcpUni;
    s.solid = body() != FLAT;
    s.paint = [this]( bool values )
    { paintBench( values ); };
    s.build = [this]( float t, float progress )
    { buildBench( t, progress ); };
    s.numbers = m_modConstText;
    for ( const placeprobe::KnownS::NumberS &n : m_modConstWay )
        s.ways.push_back( n.way );
    for ( size_t k = 0; k < m_modKnobs.size(); ++k )
    {
        const Uniform            *u = m_uniforms[static_cast<size_t>( m_modKnobs[k] )];
        placeprobe::SceneS::KnobS o;
        u->floatRange( o.lo, o.hi );
        o.name = u->getName();
        o.known = m_modKnobWay[k];
        s.knobs.push_back( o );
    }
    // A scene with a switch (a knob that is no float) has several faces, and a number may show in one of them only.
    s.looks = std::any_of( m_uniforms.begin(), m_uniforms.end(), []( const Uniform *u )
    {
        float lo, hi;
        return !u->floatRange( lo, hi );
    } )
                  ? 5
                  : 3;
    s.roll = [this, &s]()
    {
        for ( Uniform *u : m_uniforms )
        {
            u->resetParameters();
            u->setUniform();
        }
        for ( size_t k = 0; k < s.knobs.size(); ++k )
            s.knobs[k].at = knobAt( k );
    };
    if ( placeprobe::proving() )
        placeprobe::prove( s );
    else
        placeprobe::measure( s );
    glUniform2f( m_texSizeRcpUni, static_cast<float>( m_width ), static_cast<float>( m_height ) );
    m_probe.reset(); // once is enough
}

std::string EffectShader::modInfo() const
{
    std::string s;
    for ( const modulation::Route &ro : m_modPatch.routes )
    {
        if ( !s.empty() )
            s += ", ";
        char d[64];
        if ( ro.isConst )
        {
            const std::string what = ro.target < static_cast<int>( m_modConstText.size() )
                                         ? m_modConstText[static_cast<size_t>( ro.target )]
                                         : std::string( "?" );
            snprintf( d, sizeof d, " (+-%.0f %%)", 100.f * ro.depth );
            s += "const " + what + " <- " + modulation::familyName( ro.family ) + "." + std::to_string( ro.channel )
                 + d;
        }
        else
        {
            const int k = m_modKnobs[static_cast<size_t>( ro.target )];
            snprintf( d, sizeof d, " (%.0f %% of half its range)", 100.f * ro.depth );
            s += "knob " + m_uniforms[static_cast<size_t>( k )]->getName() + " <- "
                 + modulation::familyName( ro.family ) + "." + std::to_string( ro.channel ) + d;
        }
    }
    return s;
}

std::string EffectShader::musicInfo() const
{
    std::string s;
    for ( const musicpatch::RouteS &r : m_musicPatch.routes() )
    {
        if ( !r.on || r.place >= static_cast<int>( m_musicPatch.places().size() ) )
            continue;
        const musicpatch::PlaceS &p = m_musicPatch.places()[static_cast<size_t>( r.place )];
        const size_t              i = static_cast<size_t>( p.index );
        char                      d[64];
        snprintf( d, sizeof d, " (%.3f, calm %.3f)", r.sign * r.aim[0], r.sign * r.aim[1] );
        s += ( s.empty() ? "" : ", " ) + std::string( musicpatch::voice( r.voice ).name ) + " -> "
             + ( p.isConst ? "const " + ( i < m_modConstText.size() ? m_modConstText[i] : std::string( "?" ) )
                           : "knob " + m_uniforms[static_cast<size_t>( m_modKnobs[i] )]->getName() )
             + d;
    }
    return s;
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

void EffectShader::setGradeModes( const std::string &list )
{
    m_gradeModes.clear();
    size_t a = 0;
    while ( a <= list.size() )
    {
        size_t b = list.find( ',', a );
        if ( b == std::string::npos )
            b = list.size();
        std::string w = list.substr( a, b - a );
        w.erase( 0, w.find_first_not_of( " \t" ) );
        w.erase( w.find_last_not_of( " \t" ) + 1 );
        if ( w == "fade" )
            m_gradeModes.push_back( 1 );
        else if ( w == "grey" )
            m_gradeModes.push_back( 2 );
        else if ( w == "sepia" )
            m_gradeModes.push_back( 3 );
        a = b + 1;
    }
    // The very first activation after loading does not pass through
    // resetParameters(), so roll the first grade here.
    m_gradeMode = m_gradeModes.empty() ? 0 : m_gradeModes[rand() % m_gradeModes.size()];
}

bool EffectShader::usesSceneLod()
{
    if ( m_usesSceneLod < 0 )
    {
        m_usesSceneLod = 0;
        if ( !m_fragmentShaderFilename.empty() )
        {
            const std::string src = textFileRead( m_fragmentShaderFilename.c_str() );
            m_usesSceneLod = callsWithFirstArg( src, "textureLod", "tex0" ) ? 1 : 0;
        }
    }
    return m_usesSceneLod == 1;
}

bool EffectShader::usesSceneDepth()
{
    if ( m_usesSceneDepth < 0 )
    {
        m_usesSceneDepth = 0;
        if ( !m_fragmentShaderFilename.empty() )
        {
            const std::string src = textFileRead( m_fragmentShaderFilename.c_str() );
            m_usesSceneDepth = src.find( "texDepth1" ) != std::string::npos ? 1 : 0;
        }
    }
    return m_usesSceneDepth == 1;
}

bool EffectShader::usesFrameParts()
{
    if ( m_usesFrameParts < 0 )
    {
        m_usesFrameParts = 0;
        if ( !m_fragmentShaderFilename.empty() )
        {
            const std::string src = textFileRead( m_fragmentShaderFilename.c_str() );
            m_usesFrameParts = src.find( "texPartsA" ) != std::string::npos ? 1 : 0;
        }
    }
    return m_usesFrameParts == 1;
}

bool EffectShader::usesMandelbrot()
{
    if ( !m_glReady )
        return false;
    if ( m_usesMandelbrot < 0 )
        m_usesMandelbrot = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texMandelbrot" ) >= 0 ) ? 1 : 0;
    return m_usesMandelbrot == 1;
}

bool EffectShader::usesState()
{
    if ( !m_glReady || m_shProgId == 0 )
        return false;
    if ( m_usesState >= 0 && m_stateUsesProg == m_shProgId )
        return m_usesState == 1;
    m_stateUsesProg = m_shProgId;
    m_stateTexUni = glGetUniformLocation( m_shProgId, "texState" );
    m_statePassUni = glGetUniformLocation( m_shProgId, "statePass" );
    m_stateFrameUni = glGetUniformLocation( m_shProgId, "stateFrame" );
    m_stateResUni = glGetUniformLocation( m_shProgId, "stateRes" );
    m_stateFracUni = glGetUniformLocation( m_shProgId, "stateFrac" );
    m_statePrevUni = glGetUniformLocation( m_shProgId, "texStatePrev" );
    m_usesState = ( m_stateTexUni >= 0 && m_statePassUni >= 0 ) ? 1 : 0;
    if ( m_usesState == 1 )
    {
        // "// @state W H RATE [32]" in the fragment source: the field's size, its steps per second, its precision
        int         w = 0, h = 0, bits = 16;
        float       rate = 60.f;
        std::string src = textFileRead( m_fragmentShaderFilename.c_str() );
        size_t      at = src.find( "// @state " );
        if ( at != std::string::npos )
            sscanf( src.c_str() + at + 10, "%d %d %f %d", &w, &h, &rate, &bits );
        w = w > 0 ? w : ( m_width > 1 ? m_width / 2 : 640 );
        h = h > 0 ? h : ( m_height > 1 ? m_height / 2 : 360 );
        if ( w != m_stateW || h != m_stateH || ( bits == 32 ) != m_stateF32 )
        {
            if ( m_stateTex[0] )
                glDeleteTextures( 2, m_stateTex );
            m_stateTex[0] = m_stateTex[1] = 0;
            m_stateReset = true;
        }
        m_stateW = w;
        m_stateH = h;
        m_stateF32 = bits == 32;
        m_stateRate = rate > 0.f ? rate : 60.f;
    }
    return m_usesState == 1;
}

void EffectShader::stepState()
{
    if ( !m_stateTex[0] )
    {
        glGenTextures( 2, m_stateTex );
        for ( GLuint t : m_stateTex )
        {
            glBindTexture( GL_TEXTURE_2D, t );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT );
            glTexImage2D( GL_TEXTURE_2D, 0, m_stateF32 ? GL_RGBA32F : GL_RGBA16F, m_stateW, m_stateH, 0, GL_RGBA,
                          GL_FLOAT, nullptr );
        }
        glBindTexture( GL_TEXTURE_2D, 0 );
        if ( !m_stateFbo )
            glGenFramebuffers( 1, &m_stateFbo );
        m_stateReset = true;
    }
    // How many steps this frame: the field runs on sceneTime (the export's frame clock in a video export), so its
    // pace does not depend on the frame rate; a second draw at the same moment (stereo) steps nothing.
    int steps = 0;
    if ( m_stateReset )
    {
        m_stateReset = false;
        m_stateFrame = 0.f;
        m_stateAcc = 0.f;
        m_stateLastT = m_lastSceneTime;
        steps = 1; // the seed
    }
    else
    {
        float dt = m_lastSceneTime - m_stateLastT;
        m_stateLastT = m_lastSceneTime;
        if ( M_FixedDt >= 0.f )
            dt = M_FixedDt; // a comparison run: fixed steps until the frame freezes, the same in every run
        else if ( dt < 0.f || M_Frozen )
            dt = 0.f;
        else if ( M_TimeRate < StateHoldRate )
        {
            // The music holds its breath and the picture with it: the field stands still too (taken at a twentieth
            // of the pace, its steps came one in five frames and the held picture twitched -- 04.12.2026).  What it
            // has gathered toward its next step is kept, not dropped: the shown field is interpolated between the
            // last two steps by that fraction (stateFrac, gen.py's stLin), and dropping it set the picture back to
            // the step before in one frame -- GreenbergHastingsWaves jumped by 14.1 at a stop of the music once the
            // freeze was eased in (05.12.2026).
            dt = 0.f;
        }
        if ( dt > 0.25f )
            dt = 1.f / 60.f; // back from a pause: no catch-up
        m_stateAcc += dt * m_stateRate;
        steps = static_cast<int>( m_stateAcc );
        m_stateAcc -= static_cast<float>( steps );
        // at most 8 steps a frame for a field of 512K cells, more for small fields (a 96 x 96 sandpile: 64)
        const int cells = m_stateW * m_stateH > 1 ? m_stateW * m_stateH : 1;
        const int cap = 4194304 / cells < 8 ? 8 : ( 4194304 / cells > 64 ? 64 : 4194304 / cells );
        if ( steps > cap )
            steps = cap;
    }
    if ( steps > 0 )
    {
        GLint fbo = 0, vp[4];
        glGetIntegerv( GL_FRAMEBUFFER_BINDING, &fbo );
        glGetIntegerv( GL_VIEWPORT, vp );
        const GLboolean blend = glIsEnabled( GL_BLEND ), depth = glIsEnabled( GL_DEPTH_TEST );
        glDisable( GL_BLEND );
        glDisable( GL_DEPTH_TEST );
        glBindFramebuffer( GL_FRAMEBUFFER, m_stateFbo );
        glViewport( 0, 0, m_stateW, m_stateH );
        glUniform1i( m_statePassUni, 1 );
        glUniform2f( m_texSizeRcpUni, static_cast<float>( m_stateW ), static_cast<float>( m_stateH ) );
        if ( m_stateResUni >= 0 )
            glUniform2f( m_stateResUni, static_cast<float>( m_stateW ), static_cast<float>( m_stateH ) );
        glUniform1i( m_stateTexUni, StateUnit );
        extern GLuint fullscreenVAO();
        glBindVertexArray( fullscreenVAO() );
        for ( int i = 0; i < steps; ++i )
        {
            glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_stateTex[1 - m_stateCur],
                                    0 );
            glActiveTexture( GL_TEXTURE0 + StateUnit );
            glBindTexture( GL_TEXTURE_2D, m_stateTex[m_stateCur] );
            glActiveTexture( GL_TEXTURE0 );
            if ( m_stateFrameUni >= 0 )
                glUniform1f( m_stateFrameUni, m_stateFrame );
            glDrawArrays( GL_TRIANGLES, 0, 3 );
            m_stateCur = 1 - m_stateCur;
            m_stateFrame += 1.f;
        }
        glBindVertexArray( 0 );
        glBindFramebuffer( GL_FRAMEBUFFER, static_cast<GLuint>( fbo ) );
        glViewport( vp[0], vp[1], vp[2], vp[3] );
        if ( blend )
            glEnable( GL_BLEND );
        if ( depth )
            glEnable( GL_DEPTH_TEST );
        glUniform2f( m_texSizeRcpUni, static_cast<float>( m_width ), static_cast<float>( m_height ) );
    }
    glUniform1i( m_statePassUni, 0 );
    glUniform1i( m_stateTexUni, StateUnit );
    if ( m_stateResUni >= 0 )
        glUniform2f( m_stateResUni, static_cast<float>( m_stateW ), static_cast<float>( m_stateH ) );
    if ( m_stateFrameUni >= 0 )
        glUniform1f( m_stateFrameUni, m_stateFrame );
    if ( m_stateFracUni >= 0 )
        glUniform1f( m_stateFracUni, m_stateAcc );
    glActiveTexture( GL_TEXTURE0 + StateUnit );
    glBindTexture( GL_TEXTURE_2D, m_stateTex[m_stateCur] );
    if ( m_statePrevUni >= 0 )
    {
        // The ping-pong's other texture holds the field one step before the newest (02.12.2026).
        glUniform1i( m_statePrevUni, StatePrevUnit );
        glActiveTexture( GL_TEXTURE0 + StatePrevUnit );
        glBindTexture( GL_TEXTURE_2D, m_stateTex[1 - m_stateCur] );
    }
    glActiveTexture( GL_TEXTURE0 );
}

void EffectShader::ensureBakeProg()
{
    if ( m_bakeTried )
        return;
    m_bakeTried = true;

    if ( !glcoreHasCompute || !glTexImage3D || m_bakeCompFilename.empty() )
        return;

    m_bakeProg = setComputeShader( m_bakeCompFilename.c_str() ); // 0 on any failure (incl. missing file)
    if ( m_bakeProg == 0 )
        return;

    glGenTextures( 1, &m_bakeTex );
    glBindTexture( GL_TEXTURE_3D, m_bakeTex );
    glTexParameteri( GL_TEXTURE_3D, GL_TEXTURE_MIN_FILTER, GL_LINEAR );
    glTexParameteri( GL_TEXTURE_3D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
    glTexParameteri( GL_TEXTURE_3D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
    glTexParameteri( GL_TEXTURE_3D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
    glTexParameteri( GL_TEXTURE_3D, GL_TEXTURE_WRAP_R, GL_CLAMP_TO_EDGE );
    // RG32F: R = distance estimate, G = whatever per-texel extra scalar the
    // bake shader wants to carry through (e.g. an orbit-trap value for a
    // fractal's aura shading) -- the scene's own .comp decides what G means,
    // this class only owns the format and the texture's lifetime.
    glTexImage3D( GL_TEXTURE_3D, 0, GL_RG32F, BakeRes, BakeRes, BakeRes,
                  0, GL_RGBA, GL_FLOAT, nullptr );
    glBindTexture( GL_TEXTURE_3D, 0 );
    m_bakeFrame = BakeIntervalFrames; // bake on the very first draw, not one interval late
}

void EffectShader::stepBake( float time, const AudioFeatures &audio )
{
    ensureBakeProg();
    if ( m_bakeProg == 0 )
        return;

    // texBake always reads unit 33 -- set on the FRAGMENT program (already
    // current: draw() runs after enableShader()), not the compute one. Cheap
    // enough to just set every frame rather than adding a separate
    // once-per-recompile cache for one uniform.
    GLint l_tex_bake = glGetUniformLocation( m_shProgId, "texBake" );
    if ( l_tex_bake >= 0 )
        glUniform1i( l_tex_bake, 33 );

    // Re-bake only every BakeIntervalFrames frames: the bake shader itself
    // decides how much of its field is actually time-varying (typically a
    // slowly audio-morphed parameter, not the whole shape), so this interval
    // trades a small, usually imperceptible step in that drift for a large
    // reduction in how often the (comparatively expensive) bake pass runs.
    if ( ++m_bakeFrame < BakeIntervalFrames )
    {
        glActiveTexture( GL_TEXTURE0 + 33 );
        glBindTexture( GL_TEXTURE_3D, m_bakeTex );
        glActiveTexture( GL_TEXTURE0 );
        return;
    }
    m_bakeFrame = 0;

    glUseProgram( m_bakeProg );
    GLint lt = glGetUniformLocation( m_bakeProg, "time" );
    if ( lt >= 0 )
        glUniform1f( lt, time );
    GLint lk = glGetUniformLocation( m_bakeProg, "audioKick" );
    if ( lk >= 0 )
        glUniform1f( lk, audio.kickVis );
    GLint lb = glGetUniformLocation( m_bakeProg, "audioBass" );
    if ( lb >= 0 )
        glUniform1f( lb, audio.bassLevel );
    GLint la = glGetUniformLocation( m_bakeProg, "audioAdvance" );
    if ( la >= 0 )
        glUniform1f( la, audio.audioAdvance );
    // This scene's own per-activation params (e.g. a "speed_p" the fragment
    // shader ALSO reads to build its camera's own time-dependent rotation) --
    // without these, the bake shader's rotation phase can drift out of sync
    // with what the fragment shader's live camera math expects to see, since
    // both derive their own "t" from the same raw time but scaled by params
    // the compute program has no other way to know. Same by-name upload
    // Scene3DShader::runGenerator() uses for its generator.
    for ( unsigned int i = 0; i < m_uniforms.size(); ++i )
    {
        GLint l = glGetUniformLocation( m_bakeProg, m_uniforms[i]->getName().c_str() );
        if ( l >= 0 )
            glUniform1f( l, m_uniforms[i]->snapshotValue() );
    }

    glBindImageTexture( 0, m_bakeTex, 0, GL_TRUE, 0, GL_WRITE_ONLY, GL_RG32F );
    const int groups = ( BakeRes + 3 ) / 4; // matches the bake shaders' local_size 4x4x4
    glDispatchCompute( groups, groups, groups );
    glMemoryBarrier( GL_TEXTURE_FETCH_BARRIER_BIT );
    // Back to the scene's own program: draw() goes on to draw with whatever is current, and until 02.12.2026 that
    // was the compute program after every bake -- the draw failed and the frame stayed black (the jump screening of
    // that day: QuaternionicJulia4DFlight, 58 jump frames in 22 s).
    glUseProgram( m_shProgId );

    glActiveTexture( GL_TEXTURE0 + 33 );
    glBindTexture( GL_TEXTURE_3D, m_bakeTex );
    glActiveTexture( GL_TEXTURE0 );
}

bool EffectShader::usesShadow()
{
    if ( !m_glReady )
        return false;
    if ( m_usesShadow < 0 )
    {
        m_usesShadow = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texShadow" ) >= 0 ) ? 1 : 0;
        // A scene that has its shadow map as a variant (Tools/scenegen/patch_shadow3d.py) declares the knob
        // shadowMapP: the depth pass runs only while the rolled knob is above 0.  At 0 -- also with no preset
        // entry, the uniform's default -- the scene is drawn once, exactly as before.
        if ( m_usesShadow == 1 && glGetUniformLocation( m_shProgId, "shadowMapP" ) >= 0 )
            m_usesShadow = 2;
    }
    if ( m_usesShadow == 2 )
    {
        for ( const Uniform *u : m_uniforms )
            if ( u->getName() == "shadowMapP" )
                return u->snapshotValue() > 0.f;
        return false;
    }
    return m_usesShadow == 1;
}

bool EffectShader::usesShadow2()
{
    if ( !m_glReady )
        return false;
    if ( m_usesShadow2 < 0 )
        m_usesShadow2 = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texShadow2" ) >= 0 ) ? 1 : 0;
    return m_usesShadow2 == 1;
}

bool EffectShader::usesSpectro()
{
    if ( !m_glReady )
        return false;
    if ( m_usesSpectro < 0 )
        m_usesSpectro = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texSpectro" ) >= 0 ) ? 1 : 0;
    return m_usesSpectro == 1;
}

bool EffectShader::usesPhysarum()
{
    if ( !m_glReady )
        return false;
    if ( m_usesPhysarum < 0 )
        m_usesPhysarum = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texPhysarum" ) >= 0 ) ? 1 : 0;
    return m_usesPhysarum == 1;
}

// Which compute-FX sims does this shader want?  One bit per CfxKindE, resolved
// once per program: a shader opts in purely by DECLARING the sampler (same
// convention as texSim/texFluid above).  The sampler's texture unit is bound
// here too — sampler uniforms never change, so once per program is enough.
unsigned int EffectShader::cfxMask()
{
    if ( !m_glReady || m_shProgId == 0 )
        return 0;
    if ( m_cfxProg != m_shProgId )
    {
        m_cfxProg = m_shProgId;
        m_cfxMask = 0;
        // Save/restore GL_CURRENT_PROGRAM: this query can run mid-frame (first time
        // a shader is drawn), so binding this program to read+set its sampler units
        // must not leave some OTHER program active for the caller's next GL call.
        GLint prev = 0;
        glGetIntegerv( GL_CURRENT_PROGRAM, &prev );
        glUseProgram( m_shProgId );
        for ( int k = 0; k < CFX_COUNT; ++k )
        {
            GLint loc = glGetUniformLocation( m_shProgId, CfxInfoTable[k].sampler );
            if ( loc >= 0 )
            {
                m_cfxMask |= ( 1u << k );
                glUniform1i( loc, CfxInfoTable[k].unit );
            }
        }
        glUseProgram( static_cast<GLuint>( prev ) );
    }
    return m_cfxMask;
}
