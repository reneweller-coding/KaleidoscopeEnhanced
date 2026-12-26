//---------------------------------------------------------------------------
//                              ChainPasses
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Implementation of ChainPasses (see the header): the pass programs, the passes, the flat labs and the 3D labs.
 *
 *  @author René Weller
 */

#include "glcore.h"

#include "ChainPasses.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <map>
#include <set>
#include <vector>

#include "EffectShader.h"
#include "EndlessPhotos.h"
#include "ShaderForge.h"
#include "coreclock.h"
#include "shader_setup.h"

float ChainPasses::M_ChainScale = 1.f;
bool  ChainPasses::M_ChainSS = true;

/**  The empty vertex array the triangle that covers the picture is drawn with (RenderPipeline.cpp, the editor's
 * PreviewWidget.cpp).
 *
 * @return
 *   The vertex array.
 **/
extern GLuint fullscreenVAO();

// ---- The pass programs ------------------------------------------------------------
namespace
{
const char        Stage[4] = { 'A', 'B', 'C', 'D' };                     ///< Letters of the stages (passFile()).
const std::string IdPass = "..\\Engine\\ChainPass\\Id.frag";             ///< The coordinate as it is, mirrored.
const std::string MixPass = "..\\Engine\\ChainPass\\Mix.frag";           ///< Two coordinates, one fading over.
const std::string FallbackPass = "..\\Engine\\ChainPass\\Fallback.frag"; ///< The calm lattice, as strong as asked.
const std::string TubePass = "..\\Engine\\ChainPass\\Tube.frag";                   ///< The wall of a tunnel.
const std::string RestPass = "..\\Engine\\ChainPass\\Rest.frag";                   ///< On the way to the whole photo.
const std::string KaleidoPass = "..\\Engine\\ChainPass\\Kaleido.frag";             ///< The mirrors of a kaleidoscope.
const std::string Start3DPass = "..\\Engine\\ChainPass\\Start3D.frag";             ///< Where a plane's chain starts.
const GLenum      InUnit = GL_TEXTURE0 + 41;                                       ///< Unit of a pass's input.
const GLenum      BothTargets[2] = { GL_COLOR_ATTACHMENT0, GL_COLOR_ATTACHMENT1 }; ///< For passes that write two.

/** One pass shader: its program and the locations of its uniforms. */
struct PassProg
{
    GLuint prog = 0; ///< The linked program.
    /** @name Uniform locations
     *  @{ */
    /** Location of one uniform in prog (passProg() names the uniform of each); -1 where the shader lacks it. */
    GLint texIn = -1, texB = -1, firstPass = -1, subV = -1, mixF = -1, chainOff = -1, bakeSize = -1, texStart = -1,
          useStart = -1, res = -1, sceneTime = -1, adv = -1, phase = -1, spread = -1, speed = -1, tilt = -1, swell = -1,
          scale = -1, tiltA = -1, walkHost = -1, pieceW = -1, pieceBeat = -1, foldIn = -1, flightW = -1, tubeW = -1,
          hallW = -1, parts0 = -1, parts1 = -1, partsW = -1, glassW = -1, glassK = -1, glassP = -1, tex0 = -1,
          tex1 = -1, interp = -1, photoB0 = -1, photoB1 = -1, photoBMix = -1,
          photoLives = -1, own = -1, harm = -1, kick = -1, snare = -1, hat = -1, bands = -1, endless = -1, tile0 = -1, tile1 = -1, tileB0 = -1,
          tileB1 = -1;
    /** @} */
};
std::map<std::string, PassProg> s_passProgs;            ///< pass shader file -> program and locations
std::vector<std::string>        s_passWarm;             ///< pass files still to build in the background
bool                            s_passWarmInit = false; ///< Whether s_passWarm was filled (once per session)

/**  Whether a pass is no class but hands a coordinate on: the identity, a mix, the lattice behind a weak chain, the way
 * to the whole photo.  What it has read is folded, so the next one takes it as it is; without this a stage read a
 * mirrored start as soon as something faded in before it, and the picture jumped in the fade's first or last frame (the
 * 3D labs, 23.12.2026).
 *
 * @param file  The pass's shader file. (in)
 *
 * @return
 *   True for those four.
 **/
bool handsOn( const std::string &file )
{
    return file == IdPass || file == MixPass || file == FallbackPass || file == RestPass;
}

const unsigned Leaps = ChainSource::TURNS | ChainSource::MIRRORED; ///< Classes whose coordinate leaps beyond the photo.
const float    TurnRamp = 0.15f; ///< Share of a fade in which the photo's surroundings fade into its mirror image, and
                                 ///< at its end back (ChainPasses::turningStage()).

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
    p.foldIn = glGetUniformLocation( p.prog, "foldIn" );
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
    p.pieceW = glGetUniformLocation( p.prog, "pieceW" );       // the seeds of the pieces (stage P)
    p.pieceBeat = glGetUniformLocation( p.prog, "pieceBeat" ); // ... and what the music does to them
    p.flightW = glGetUniformLocation( p.prog, "flightW" );     // a tunnel among the flat worlds (Tube.frag)
    p.tubeW = glGetUniformLocation( p.prog, "tubeW" );
    p.hallW = glGetUniformLocation( p.prog, "hallW" );
    p.parts0 = glGetUniformLocation( p.prog, "texParts0" ); // the photo's parts (the pieces of the group motif)
    p.parts1 = glGetUniformLocation( p.prog, "texParts1" );
    p.partsW = glGetUniformLocation( p.prog, "partsW" );
    p.glassW = glGetUniformLocation( p.prog, "glassW" ); // a kaleidoscope (Kaleido.frag), which looks at its photos
    p.glassK = glGetUniformLocation( p.prog, "glassK" );
    p.glassP = glGetUniformLocation( p.prog, "glassP" );
    p.tex0 = glGetUniformLocation( p.prog, "tex0" );
    p.tex1 = glGetUniformLocation( p.prog, "tex1" );
    p.interp = glGetUniformLocation( p.prog, "interpolation" );
    p.photoB0 = glGetUniformLocation( p.prog, "texPhotoB0" );
    p.photoB1 = glGetUniformLocation( p.prog, "texPhotoB1" );
    p.photoBMix = glGetUniformLocation( p.prog, "photoBMix" );
    p.photoLives = glGetUniformLocation( p.prog, "photoLives" );
    p.own = glGetUniformLocation( p.prog, "sceneAdvance" ); // what moves a kaleidoscope's chamber and the things in it
    p.harm = glGetUniformLocation( p.prog, "audioHarmAdvance" );
    p.kick = glGetUniformLocation( p.prog, "audioKick" );
    p.snare = glGetUniformLocation( p.prog, "audioSnare" );
    p.hat = glGetUniformLocation( p.prog, "audioHat" );
    p.bands = glGetUniformLocation( p.prog, "audioSpectrumSlow" );
    p.endless = glGetUniformLocation( p.prog, "endlessAmt" );
    p.tile0 = glGetUniformLocation( p.prog, "texEndless0" );
    p.tile1 = glGetUniformLocation( p.prog, "texEndless1" );
    p.tileB0 = glGetUniformLocation( p.prog, "texEndlessB0" );
    p.tileB1 = glGetUniformLocation( p.prog, "texEndlessB1" );
    return s_passProgs[file] = p;
}

/**  Hands a pass the parts of the two photos along their outlines, if it cuts along them.
 *
 * @param p      The pass; its program is bound. (in)
 * @param scene  The scene: the parts, and how the photos are mixed. (in)
 *
 * @sideeffects
 *   Binds texture units 50 and 51.
 **/
void bindParts( const PassProg &p, const LabScene &scene )
{
    if ( p.partsW < 0 )
        return;
    const GLuint a = scene.parts[0], b = scene.parts[1];
    glActiveTexture( GL_TEXTURE0 + 50 );
    glBindTexture( GL_TEXTURE_2D, a ? a : glcoreDummyTex2D() );
    glActiveTexture( GL_TEXTURE0 + 51 );
    glBindTexture( GL_TEXTURE_2D, b ? b : glcoreDummyTex2D() );
    if ( p.parts0 >= 0 )
        glUniform1i( p.parts0, 50 );
    if ( p.parts1 >= 0 )
        glUniform1i( p.parts1, 51 );
    glUniform3f( p.partsW, a ? 1.f : 0.f, b ? 1.f : 0.f, std::clamp( scene.mix, 0.f, 1.f ) );
}

/**  Hands a pass that looks at the photos (Kaleido.frag weighs their light) both of them; the host has them bound.
 *
 * @param p      The pass; its program is bound. (in)
 * @param scene  The scene: how the photos are mixed. (in)
 **/
void bindPhotos( const PassProg &p, const LabScene &scene )
{
    if ( p.tex0 >= 0 )
        glUniform1i( p.tex0, 0 );
    if ( p.tex1 >= 0 )
        glUniform1i( p.tex1, 1 );
    if ( p.interp >= 0 )
        glUniform1f( p.interp, scene.mix );
    if ( p.photoB0 >= 0 )
        glUniform1i( p.photoB0, 38 );
    if ( p.photoB1 >= 0 )
        glUniform1i( p.photoB1, 39 );
    if ( p.photoBMix >= 0 )
        glUniform1f( p.photoBMix, scene.mixB );
    if ( p.photoLives >= 0 )
        glUniform1f( p.photoLives, scene.lives );
}

/**  Hands a kaleidoscope (Kaleido.frag) the music that moves its chamber and forms the things in it, and the photos beyond
 * their edges, for the chamber travels on past them.
 *
 * @param p        The pass; its program is bound. (in)
 * @param scene    The scene: the music. (in)
 * @param endless  Whether the photos go on beyond their edges here. (in)
 **/
void bindPlay( const PassProg &p, const LabScene &scene, bool endless )
{
    const AudioFeatures &f = *scene.audio;
    if ( p.own >= 0 )
        glUniform1f( p.own, f.audioAdvance - scene.startAdvance );
    if ( p.harm >= 0 )
        glUniform1f( p.harm, f.harmAdvance );
    if ( p.kick >= 0 )
        glUniform1f( p.kick, f.kickVis );
    if ( p.snare >= 0 )
        glUniform1f( p.snare, f.snareVis );
    if ( p.hat >= 0 )
        glUniform1f( p.hat, f.hatVis );
    if ( p.bands >= 0 )
        glUniform1fv( p.bands, AudioFeatures::SpectrumBands, f.spectrumSlow );
    static const float None[4] = {};
    if ( p.endless >= 0 )
        glUniform4fv( p.endless, 1, endless ? EffectShader::M_EndlessAmt : None );
    if ( p.tile0 >= 0 )
        glUniform1i( p.tile0, EndlessPhotos::Unit );
    if ( p.tile1 >= 0 )
        glUniform1i( p.tile1, EndlessPhotos::Unit + 1 );
    if ( p.tileB0 >= 0 )
        glUniform1i( p.tileB0, EndlessPhotos::Unit + 2 );
    if ( p.tileB1 >= 0 )
        glUniform1i( p.tileB1, EndlessPhotos::Unit + 3 );
}

/**  Whether the helper process builds the passes (shaderAhead(), 26.12.2026): in a live run on a machine that has it.
 *
 * @return
 *   False in a video export, which builds on use, and without the helper.
 **/
bool helped()
{
    return !EngineClock::isVirtual() && shaderAheadAvailable();
}

/**  Has a pass built by the helper if it is not there yet.
 *
 * @param file  The pass's shader file. (in)
 *
 * @return
 *   True if using it now builds nothing (or if the helper cannot build it).
 **/
bool passThere( const std::string &file )
{
    if ( s_passProgs.count( file ) )
        return true;
    ProgramFiles f;
    f.frag = file;
    const BuildStateE at = shaderAhead( f, true );
    return at == BUILD_READY || at == BUILD_FAILED;
}

/**  Whether a pass is loaded; if not, loads it, unless another one was only just loaded.
 *
 * @param file  The pass's shader file; it lies on the disk. (in)
 *
 * @return
 *   True if it is loaded now.
 *
 * @sideeffects
 *   Changes s_passProgs.
 **/
bool loadPass( const std::string &file )
{
    if ( s_passProgs.count( file ) )
        return true;
    static auto last = std::chrono::steady_clock::time_point();
    const auto  now = std::chrono::steady_clock::now();
    if ( now - last < std::chrono::milliseconds( 50 ) )
        return false;
    last = now;
    passProg( file );
    return true;
}

/**  Pass shaders built in the background a few at a time, once per session (every lab, each frame).
 *
 * @param source  The lab's tables; their branches are the passes to build. (in)
 *
 * @sideeffects
 *   Changes s_passWarm and s_passWarmInit.
 **/
void warmPasses( const ChainSource &source )
{
    if ( helped() )
    {
        if ( ChainPasses::ahead( source, true ) )
            ChainPasses::loadNext( source );
        return;
    }
    if ( !s_passWarmInit )
    {
        s_passWarmInit = true;
        for ( int s = 0; s < 4; ++s )
            for ( int b : source.branches( s ) )
                s_passWarm.push_back( passFile( Stage[s], b ) );
        s_passWarm.push_back( IdPass );
        s_passWarm.push_back( MixPass );
        s_passWarm.push_back( FallbackPass );
    }
    static bool pieces_done = false;
    if ( !pieces_done && !source.branches( PieceStage ).empty() )
    {
        pieces_done = true;
        for ( int b : source.branches( PieceStage ) )
            if ( b > 0 )
                s_passWarm.push_back( passFile( 'P', b ) );
        s_passWarm.push_back( TubePass );
        s_passWarm.push_back( RestPass );
        s_passWarm.push_back( KaleidoPass );
    }
    static bool with_3d_done = false;
    if ( source.is3D() && !with_3d_done )
    {
        with_3d_done = true;
        s_passWarm.push_back( Start3DPass ); // popped from the back: first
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

/**  The files of a lab's passes.
 *
 * @param source  The lab's tables. (in)
 * @param all     Those of every class, too; else those that any world may need. (in)
 *
 * @return
 *   The files, those any world may need first.
 **/
std::vector<std::string> passFiles( const ChainSource &source, bool all )
{
    std::vector<std::string> file = { IdPass, MixPass, FallbackPass };
    if ( !source.branches( PieceStage ).empty() )
        file.insert( file.end(), { TubePass, RestPass, KaleidoPass } );
    if ( source.is3D() )
        file.push_back( Start3DPass );
    if ( all )
        for ( int s : { 0, 1, 2, 3, PieceStage } )
            for ( int b : source.branches( s ) )
                if ( s != PieceStage || b > 0 )
                    file.push_back( passFile( s == PieceStage ? 'P' : Stage[s], b ) );
    return file;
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

/**  Where a knob value stands within its class.
 *
 * @param x  Knob value 0..1. (in)
 * @param n  Number of classes of the stage. (in)
 *
 * @return
 *   0..1, the pass's uniform subV: its sub-variant.
 **/
float within( float x, int n )
{
    return ( x < 0.f ? 0.f : ( x > 0.9999f ? 0.9999f : x ) ) * n - static_cast<float>( classPos( x, n ) );
}

/** The GL state a run changes. */
struct StateS
{
    GLint     view[4] = {};       ///< The viewport.
    GLint     drawFb = 0;         ///< The framebuffer drawn into.
    GLint     readFb = 0;         ///< The one read from.
    GLint     activeTex = 0;      ///< The active texture unit.
    GLint     vao = 0;            ///< The vertex array.
    GLboolean blend = GL_FALSE;   ///< Blending.
    GLboolean depth = GL_FALSE;   ///< The depth test.
    GLboolean scissor = GL_FALSE; ///< The scissor test.

    /** Keeps it. */
    StateS()
        : blend( glIsEnabled( GL_BLEND ) ),
          depth( glIsEnabled( GL_DEPTH_TEST ) ),
          scissor( glIsEnabled( GL_SCISSOR_TEST ) )
    {
        glGetIntegerv( GL_VIEWPORT, view );
        glGetIntegerv( 0x8CA6 /* GL_DRAW_FRAMEBUFFER_BINDING */, &drawFb );
        glGetIntegerv( 0x8CAA /* GL_READ_FRAMEBUFFER_BINDING */, &readFb );
        glGetIntegerv( 0x84E0 /* GL_ACTIVE_TEXTURE */, &activeTex );
        glGetIntegerv( 0x85B5 /* GL_VERTEX_ARRAY_BINDING */, &vao );
    }
    /** Puts it back, all but the active unit. */
    void restore() const
    {
        glBindFramebuffer( GL_DRAW_FRAMEBUFFER, static_cast<GLuint>( drawFb ) );
        glBindFramebuffer( GL_READ_FRAMEBUFFER, static_cast<GLuint>( readFb ) );
        glViewport( view[0], view[1], view[2], view[3] );
        if ( blend )
            glEnable( GL_BLEND );
        if ( depth )
            glEnable( GL_DEPTH_TEST );
        if ( scissor )
            glEnable( GL_SCISSOR_TEST );
        glBindVertexArray( static_cast<GLuint>( vao ) );
    }
};
} // namespace

bool ChainPasses::ahead( const ChainSource &source, bool all )
{
    static std::set<const ChainSource *> complete; // (the tables stay for the session: ChainSource::of())
    if ( complete.count( &source ) || !source.hasChain() || !helped() )
        return true;
    const std::vector<std::string> file = passFiles( source, all );
    if ( !std::all_of( file.begin(), file.end(), passThere ) )
        return false;
    if ( all )
        complete.insert( &source );
    return true;
}

bool ChainPasses::loadNext( const ChainSource &source )
{
    static std::set<const ChainSource *> complete;
    if ( complete.count( &source ) || !source.hasChain() || !helped() )
        return true;
    const std::vector<std::string> file = passFiles( source, true );
    if ( !std::all_of( file.begin(), file.end(), loadPass ) )
        return false;
    complete.insert( &source );
    return true;
}

bool ChainPasses::built( const ChainSource &source, const ChainWorld &c )
{
    if ( EngineClock::isVirtual() )
        return true; // an export builds on use: when a build is done must not decide what it shows
    std::vector<std::string> need = { IdPass, FallbackPass };
    for ( int s : { 0, 1, 2, 3, PieceStage } )
    {
        const std::vector<int> &branch = source.branches( s );
        if ( branch.empty() )
            continue;
        const int k = classPos( c.goal( s ), static_cast<int>( branch.size() ) );
        if ( k > 0 )
            need.push_back( passFile( s == PieceStage ? 'P' : Stage[s], branch[static_cast<size_t>( k )] ) );
    }
    if ( c.kind == TunnelKind && source.bake() <= 0 )
        need.push_back( TubePass );
    if ( c.kind == KaleidoKind && source.isFlat() )
        need.push_back( KaleidoPass );
    if ( helped() )
    {
        bool there = true;
        for ( const std::string &file : need )
            there = passThere( file ) && there;
        return there && std::all_of( need.begin(), need.end(), loadPass );
    }
    bool ready = shaderPrebuildPoll() == 0;
    for ( const std::string &file : need )
    {
        if ( s_passProgs.count( file ) )
            continue;
        const auto it = std::find( s_passWarm.begin(), s_passWarm.end(), file );
        if ( it == s_passWarm.end() )
            continue; // started: done once nothing is on its way
        s_passWarm.erase( it );
        s_passWarm.push_back( file ); // taken from the back
        ready = false;
    }
    return ready && s_passWarmInit;
}

GLuint ChainPasses::geometry( const ChainSource &source, const ChainWorld &w )
{
    static const char *Name[3] = { "SP", "CO", "BO" };
    std::string        d;
    char               buf[96];
    bool               variant = false;
    for ( int i = 0; i < 3; ++i )
    {
        const int               s = 5 + i;
        const std::vector<int> &branch = source.branches( s );
        if ( branch.empty() )
            return 0;
        const int n = static_cast<int>( branch.size() );
        const int p0 = classPos( w.x0[s], n );
        const int p1 = w.fading[s] ? classPos( w.x1[s], n ) : p0;
        snprintf( buf, sizeof buf, "#define SPEC_%s0 %d\n#define SPEC_%s1 %d\n", Name[i],
                  branch[static_cast<size_t>( p0 )], Name[i], branch[static_cast<size_t>( p1 )] );
        d += buf;
        // A fade to another variant of the same class: two worlds as well, though their classes are one.
        if ( p1 == p0 && w.fading[s] && fabsf( w.x1[s] - w.x0[s] ) > 1e-6f )
            variant = true;
    }
    if ( variant )
        d += "#define SPEC_VARIANT 1\n";
    std::string  src = source.geometry();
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

// ---- The textures -----------------------------------------------------------------
ChainPasses::ChainPasses( const ChainSource &source, bool tiny )
    : m_source( source ),
      m_bake( tiny ? std::min( source.bake(), 256 ) : source.bake() )
{
}

void ChainPasses::shape( TargetS &t, int format, int w, int h, bool smooth )
{
    if ( !t.tex )
    {
        glGenTextures( 1, &t.tex );
        glGenFramebuffers( 1, &t.fbo );
    }
    const GLint filter = smooth ? GL_LINEAR : GL_NEAREST;
    const GLint wrap = smooth ? 0x8370 /* GL_MIRRORED_REPEAT */ : GL_CLAMP_TO_EDGE;
    glActiveTexture( InUnit ); // a pass's own unit, not over the photo's
    glBindTexture( GL_TEXTURE_2D, t.tex );
    glTexImage2D( GL_TEXTURE_2D, 0, format, w, h, 0, format == GL_RG32F ? GL_RG : GL_RGBA, GL_FLOAT, nullptr );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, filter );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, filter );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, wrap );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, wrap );
    glBindFramebuffer( GL_FRAMEBUFFER, t.fbo );
    glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, t.tex, 0 );
}

void ChainPasses::drop( TargetS &t )
{
    if ( t.tex )
    {
        glDeleteTextures( 1, &t.tex );
        glDeleteFramebuffers( 1, &t.fbo );
    }
    t = TargetS();
}

void ChainPasses::makeTargets( int w, int h )
{
    if ( w == m_w && h == m_h && m_coord[0].tex )
        return;
    dropTargets();
    // The coordinates need two channels (RG32F: eight of them at 2880x1620 were 600 MB as RGBA32F, now 300); the start
    // (a place and a time offset) and the G-buffer keep four.  Baked ones are read at any point of the mirrored square
    // by the last pass (the passes use texelFetch).
    for ( int i = 0; i < ( m_source.is3D() ? Coords : 5 ); ++i )
        shape( m_coord[i], GL_RG32F, w, h, m_bake > 0 );
    if ( m_source.is3D() )
    {
        std::fill( m_last, m_last + 3, -1 );
        shape( m_start, GL_RGBA32F, w, h );
        shape( m_body[1], GL_RGBA32F, w, h );
        shape( m_body[0], GL_RGBA32F, w, h );
        glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT1, GL_TEXTURE_2D, m_body[1].tex, 0 );
    }
    m_w = w;
    m_h = h;
}

void ChainPasses::dropTargets()
{
    for ( TargetS &t : m_coord )
        drop( t );
    for ( TargetS &t : m_piece )
        drop( t );
    for ( TargetS &t : m_body )
        drop( t );
    drop( m_start );
    m_w = m_h = 0;
}

void ChainPasses::release()
{
    dropTargets();
    for ( TargetS &t : m_prev )
        drop( t );
    m_prevW = m_prevH = 0;
    std::fill( m_last, m_last + 3, -1 );
}

void ChainPasses::makePrev( int n, int w, int h )
{
    if ( w == m_prevW && h == m_prevH )
        return;
    for ( int i = 0; i < n; ++i )
        shape( m_prev[i], GL_RG32F, w, h );
    m_prevW = w;
    m_prevH = h;
}

void ChainPasses::keepLast( int coord, const TargetS &to, int x, int w, int h ) const
{
    glBindFramebuffer( GL_READ_FRAMEBUFFER, m_coord[coord].fbo );
    glBindFramebuffer( GL_DRAW_FRAMEBUFFER, to.fbo );
    glBlitFramebuffer( 0, 0, m_w, m_h, x, 0, x + w, h, GL_COLOR_BUFFER_BIT, GL_NEAREST );
}

int ChainPasses::spare( unsigned also ) const
{
    for ( int i = 0; i < Coords; ++i )
        if ( m_coord[i].tex && !( ( m_run.busy | also ) & ( 1u << i ) ) )
            return i;
    return 0;
}

float ChainPasses::frameRate()
{
    const double now = std::chrono::duration<double>( EngineClock::now().time_since_epoch() ).count();
    const float  since = static_cast<float>( now - m_lastAt );
    m_lastAt = now;
    return since > 1e-4f && since < 0.25f ? 1.f / since : 0.f;
}

// ---- The passes -------------------------------------------------------------------
void ChainPasses::run( const LabScene &scene, const ChainWalk &walk, const ChainCam &cam )
{
    if ( !m_source.hasChain() )
        return;
    warmPasses( m_source ); // built on first use a new class costs a frame of 25-80 ms

    const StateS was;
    glDisable( GL_BLEND );
    glDisable( GL_DEPTH_TEST );
    glDisable( GL_SCISSOR_TEST );
    glBindVertexArray( fullscreenVAO() );
    m_run = RunS();
    m_run.scene = &scene;
    m_run.walk = &walk;
    m_run.speed = scene.knobs.value( "speedP", 0.5f );
    // Not where a finished scene is bent, and not where every photo is mirrored for a comparison (EndlessPhotos.h): the
    // lab's own shader, which Tools/chain_regress.py holds the passes against, mirrors between two stages as well.
    static const char *Mirrored = getenv( "KALEIDO_NO_ENDLESS" );
    m_run.endless = glGetUniformLocation( scene.prog, "endlessAmt" ) >= 0 && !( Mirrored && atoi( Mirrored ) != 0 );
    std::copy( was.view, was.view + 4, m_run.view );
    if ( m_source.is3D() )
        draw3D( cam );
    else
        drawFlat();

    was.restore();
    glUseProgram( scene.prog );
    if ( m_source.is3D() )
        hand3D();
    else
        handFlat();
    glActiveTexture( static_cast<GLenum>( was.activeTex ) );
}

/**  What the music does to the pieces of a world (uniform pieceBeat, piece_lib.glsl).
 *
 * Every piece belongs to one sixteenth of the bar.  What the drums have there comes up over the last seventh of a bar
 * before it, is there with the hit, and lets go over the next sixth: a clock that never jumps drives it, so nothing in
 * it can.  Without a pattern (AudioFeatures::groove goes down to 0) the pieces rest, and in calm music each of them
 * belongs to one of the layers of the sound instead.
 *
 * @param f    The frame's music. (in)
 * @param out  A place's low, middle and high hit and its layer, 0..1 each. (out)
 **/
static void pieceBeats( const AudioFeatures &f, float ( &out )[AudioFeatures::GroovePlaces][4] )
{
    const auto soft = []( float x )
    {
        x = std::clamp( x, 0.f, 1.f );
        return x * x * ( 3.f - 2.f * x );
    };
    for ( int k = 0; k < AudioFeatures::GroovePlaces; ++k )
    {
        float past = f.grooveBar - static_cast<float>( k ) / static_cast<float>( AudioFeatures::GroovePlaces );
        past -= std::floor( past ); // bars since this place
        const float there = std::max( soft( ( past - 0.86f ) / 0.14f ), 1.f - soft( past / 0.16f ) );
        for ( int i = 0; i < 3; ++i )
            out[k][i] = there * f.groove[k][i];
        out[k][3] = std::clamp( f.calm, 0.f, 1.f ) * f.soundLayerLevel[k % 5];
    }
}

void ChainPasses::pass( const std::string &file, int in, int inB, int out, float subV, float mixF )
{
    RunS           &r = m_run;
    const PassProg &p = passProg( file );
    if ( !p.prog )
        return;
    glBindFramebuffer( GL_FRAMEBUFFER, r.target ? r.target : m_coord[out].fbo );
    glUseProgram( p.prog );
    glActiveTexture( InUnit );
    glBindTexture( GL_TEXTURE_2D, in >= 0 ? m_coord[in].tex : glcoreDummyTex2D() );
    glActiveTexture( GL_TEXTURE0 + 42 );
    glBindTexture( GL_TEXTURE_2D, inB >= 0 ? m_coord[inB].tex : glcoreDummyTex2D() );
    // The pass programs are shared by all labs (s_passProgs), and a program keeps its uniforms: a 3D lab starts its
    // first pass from its own start texture (useStart 1, unit 47) and left that switch on.  A flat lab whose first
    // stage then used the same pass read the 3D lab's stale start texture instead of the screen -- an empty, flickering
    // picture (ChainLabTunnel after ChainLab3D, the jump screening of the labs, 02.12.2026).  Every pass sets every
    // switch it reads (Tools/check_pass_uniforms.py).
    glActiveTexture( GL_TEXTURE0 + 47 );
    glBindTexture( GL_TEXTURE_2D, r.start ? r.start : glcoreDummyTex2D() );
    if ( p.texIn >= 0 )
        glUniform1i( p.texIn, 41 );
    if ( p.texB >= 0 )
        glUniform1i( p.texB, 42 );
    if ( p.texStart >= 0 )
        glUniform1i( p.texStart, 47 );
    if ( p.useStart >= 0 )
        glUniform1i( p.useStart, r.start ? 1 : 0 );
    if ( p.firstPass >= 0 )
        glUniform1i( p.firstPass, in < 0 ? 1 : 0 );
    if ( p.foldIn >= 0 )
        glUniform1i( p.foldIn,
                     static_cast<int>( foldOf( in ) ) | ( inB >= 0 ? static_cast<int>( foldOf( inB ) ) << 2 : 0 ) );
    r.leaves[out] = handsOn( file ) ? 0u : r.beyond;
    r.fold[out] = handsOn( file ) ? FOLD_NONE : ( r.endless && !( r.beyond & Leaps ) ? FOLD_WIDE : FOLD_MIRROR );
    if ( p.subV >= 0 )
        glUniform1f( p.subV, subV );
    if ( p.mixF >= 0 )
        glUniform1f( p.mixF, mixF );
    if ( p.chainOff >= 0 )
        glUniform2f( p.chainOff, r.offset[0], r.offset[1] );
    if ( p.bakeSize >= 0 )
        glUniform1f( p.bakeSize, static_cast<float>( m_bake ) );
    if ( p.scale >= 0 )
        glUniform1f( p.scale, r.scale );
    const LabScene      &scene = *r.scene;
    const AudioFeatures &f = *scene.audio;
    if ( p.res >= 0 )
        glUniform2f( p.res, static_cast<float>( scene.width ), static_cast<float>( scene.height ) );
    if ( p.sceneTime >= 0 )
        // On a journey through several labs the whole photo lies where the other labs have it (LabStand).
        glUniform1f( p.sceneTime,
                     scene.stand.together && file == RestPass ? scene.stand.clock : scene.sceneTime );
    if ( p.adv >= 0 )
        glUniform1f( p.adv, f.audioAdvance );
    if ( p.phase >= 0 )
        glUniform1f( p.phase, f.audioRotPhase );
    if ( p.spread >= 0 )
        glUniform1f( p.spread, f.spectralSpread );
    if ( p.swell >= 0 )
        glUniform1f( p.swell, f.swell );
    if ( p.speed >= 0 )
        glUniform1f( p.speed, r.speed );
    if ( p.tilt >= 0 )
        glUniform1f( p.tilt, r.tilt );
    if ( p.tiltA >= 0 )
        glUniform1f( p.tiltA, r.walk->tiltA );
    if ( p.walkHost >= 0 )
        glUniform1f( p.walkHost, r.walk->active ? 1.f : 0.f );
    if ( p.pieceW >= 0 && r.seeds )
        glUniform4f( p.pieceW, r.seeds[0], r.seeds[1], r.seeds[2], r.seeds[3] );
    if ( p.pieceBeat >= 0 )
    {
        float beat[AudioFeatures::GroovePlaces][4];
        pieceBeats( f, beat );
        glUniform4fv( p.pieceBeat, AudioFeatures::GroovePlaces, beat[0] );
    }
    bindParts( p, scene );
    bindPhotos( p, scene );
    if ( p.glassW >= 0 )
        bindPlay( p, scene, r.endless );
    if ( p.glassW >= 0 && r.glass ) // Kaleido.frag's own three
        glUniform4fv( p.glassW, 1, r.glass->glass );
    if ( p.glassK >= 0 && r.glass )
        glUniform4fv( p.glassK, 1, r.glass->glass + 4 );
    if ( p.glassP >= 0 && r.glass )
        glUniform2f( p.glassP, r.glass->chamber, r.glass->photoB );
    if ( p.flightW >= 0 && r.tube ) // Tube.frag's own three
        glUniform4f( p.flightW, r.way, r.tube->tubeSeed, r.tube->farLight, hasPieces( *r.tube ) ? 1.f : 0.f );
    if ( p.tubeW >= 0 && r.tube )
        glUniform4f( p.tubeW, r.tube->tube[0], r.tube->tube[1], r.tube->tube[2], r.tube->tube[3] );
    if ( p.hallW >= 0 && r.tube )
        glUniform2f( p.hallW, r.tube->hall[0], r.tube->hall[1] );

    using ClockT = std::chrono::steady_clock;
    static const bool       SpecLog = getenv( "KALEIDO_SPEC_LOG" ) != nullptr;
    static std::set<GLuint> drawn_once;
    const auto              began = ClockT::now();
    glDrawArrays( GL_TRIANGLES, 0, 3 );
    if ( SpecLog && drawn_once.insert( p.prog ).second )
    {
        const double ms = std::chrono::duration<double, std::milli>( ClockT::now() - began ).count();
        char         b[160];
        snprintf( b, sizeof b, " %s %.1f", file.substr( file.find_last_of( '\\' ) + 1 ).c_str(), ms );
        if ( ms > 2.0 )
            r.slow += b;
    }
}

ChainPasses::FoldE ChainPasses::foldOf( int in ) const
{
    const RunS &r = m_run;
    const bool  near_by = r.endless && ( r.beyond & ChainSource::NEAR_BY ) != 0;
    if ( in < 0 ) // the start; on the screen it lies in the photo but for very wide pictures
        return near_by && r.start ? FOLD_MIRROR : FOLD_NONE;
    if ( near_by || r.closes )
        return FOLD_MIRROR;
    return r.ends && r.fold[in] == FOLD_WIDE ? FOLD_NONE : r.fold[in];
}

int ChainPasses::lastStage( const ChainWorld &w, int code ) const
{
    for ( int pos = 3; pos >= 0; --pos )
    {
        const int s = ( code >> ( 2 * pos ) ) & 3;
        if ( ( m_run.walk->active && w.fading[s] && w.f[s] > 0.f )
             || classPos( w.x0[s], static_cast<int>( m_source.branches( s ).size() ) ) != 0 )
            return pos;
    }
    return -1;
}

int ChainPasses::turningStage( const ChainWorld &w, int code ) const
{
    const int pos = lastStage( w, code );
    if ( pos < 0 || !opens() || m_bake > 0 ) // (baked coordinates are interpolated: there a leap is mirrored anyway)
        return -1;
    const int s = ( code >> ( 2 * pos ) ) & 3;
    if ( !m_run.walk->active || !w.fading[s] || w.f[s] <= 0.f )
        return -1;
    // What a value of the stage leaves at the end of the chain: its class, or for 'none' the one before it.
    const auto leaves = [&]( float x )
    {
        int k = classPos( x, static_cast<int>( m_source.branches( s ).size() ) ), at = s;
        for ( int p = pos - 1; p >= 0 && k == 0; --p )
        {
            at = ( code >> ( 2 * p ) ) & 3;
            k = classPos( w.x0[at], static_cast<int>( m_source.branches( at ).size() ) );
        }
        return k == 0 ? 0u : m_source.beyond( at, k );
    };
    return ( ( leaves( w.x0[s] ) | leaves( w.x1[s] ) ) & Leaps ) ? s : -1;
}

void ChainPasses::closeSeams( int &res )
{
    if ( !opens() || !( m_run.leaves[res] & ChainSource::MIRRORED ) )
        return;
    const int out = spare( 1u << res );
    pass( IdPass, res, -1, out, 0.f, 0.f );
    res = out;
}

float ChainPasses::fadeShare( const ChainWorld &w, int s ) const
{
    if ( !m_run.walk->active || !w.fading[s] )
        return 0.f;
    return smooth01( s == m_run.turning ? ( w.f[s] - TurnRamp ) / ( 1.f - 2.f * TurnRamp ) : w.f[s] );
}

int ChainPasses::orderCode( float x ) const
{
    const std::vector<int> &codes = m_source.orders();
    return codes.size() != 24 ? 228 : codes[static_cast<size_t>( classPos( x, 24 ) )]; // 228: A, B, C, D
}

int ChainPasses::runOrder( const ChainWorld &w, int slot, int start, int code )
{
    RunS     &r = m_run;
    int       cur = start;
    const int last = opens() ? lastStage( w, code ) : -1;
    r.turning = turningStage( w, code );
    r.share[slot] = r.turning < 0 ? 0.f
                                  : smooth01( std::min( w.f[r.turning], 1.f - w.f[r.turning] ) / TurnRamp );
    for ( int pos = 0; pos < 4; ++pos )
    {
        const int               s = ( code >> ( 2 * pos ) ) & 3;
        const std::vector<int> &branch = m_source.branches( s );
        const int               n = static_cast<int>( branch.size() );
        const bool              fade = m_run.walk->active && w.fading[s] && w.f[s] > 0.f;
        if ( !fade && classPos( w.x0[s], n ) == 0 )
            continue; // 'none': the next pass folds its input itself
        const float f = fade ? fadeShare( w, s ) : 0.f;
        if ( classPos( f < 1.f ? w.x0[s] : w.x1[s], n ) == 0 && ( f <= 0.f || f >= 1.f ) && cur >= 0 )
            continue; // a turning fade before or after its mix, and nothing there
        // The stage at one knob value, from the coordinate so far, into a texture that is neither that one's nor
        // `also`.
        const auto draw = [&]( float x, unsigned also )
        {
            const int k = classPos( x, n ), out = spare( also | ( cur >= 0 ? 1u << cur : 0u ) );
            r.beyond = k == 0 ? 0u : m_source.beyond( s, k );
            r.ends = k == 0 && pos == last;
            pass( k == 0 ? IdPass : passFile( Stage[s], branch[static_cast<size_t>( k )] ), cur, -1, out,
                  within( x, n ), 0.f );
            r.beyond = 0;
            r.ends = false;
            return out;
        };
        const int a = draw( f < 1.f ? w.x0[s] : w.x1[s], 0u );
        if ( f <= 0.f || f >= 1.f )
        {
            cur = a;
            continue;
        }
        const int b = draw( w.x1[s], 1u << a );
        cur = spare( ( 1u << a ) | ( 1u << b ) );
        r.ends = pos == last;
        r.closes = s == r.turning;
        pass( MixPass, a, b, cur, 0.f, f );
        r.ends = r.closes = false;
    }
    if ( cur < 0 ) // every stage 'none'
    {
        cur = spare( 0u );
        pass( IdPass, -1, -1, cur, 0.f, 0.f );
    }
    return cur;
}

float ChainPasses::weakness( const ChainWorld &w ) const
{
    static const int Weak[4] = { 0, 2, 1, 2 }; // positions up to which a class barely changes the photo (gIdW in the
                                               // shader)
    float share = 1.f;
    for ( int s = 0; s < 4; ++s )
    {
        const auto weak = [&]( float x )
        { return classPos( x, static_cast<int>( m_source.branches( s ).size() ) ) <= Weak[s]; };
        if ( m_run.walk->active && w.fading[s] && w.f[s] > 0.f )
        {
            const float f = fadeShare( w, s );
            share *= ( weak( w.x0[s] ) ? 1.f - f : 0.f ) + ( weak( w.x1[s] ) ? f : 0.f );
        }
        else
            share *= weak( w.x0[s] ) ? 1.f : 0.f;
    }
    return share;
}

int ChainPasses::cut( const ChainWorld &w, int slot, int branch, float subV )
{
    if ( !m_piece[slot].tex )
        shape( m_piece[slot], GL_RGBA16F, m_w, m_h, m_bake > 0 );
    const int out = spare( 0u );
    glBindFramebuffer( GL_FRAMEBUFFER, m_piece[slot].fbo );
    glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_coord[out].tex, 0 );
    glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT1, GL_TEXTURE_2D, m_piece[slot].tex, 0 );
    glDrawBuffers( 2, BothTargets );
    m_run.target = m_piece[slot].fbo;
    m_run.seeds = w.pieceW;
    pass( passFile( 'P', branch ), -1, -1, out, subV, 0.f );
    m_run.target = 0;
    return out;
}

// ---- The flat labs ----------------------------------------------------------------
void ChainPasses::drawFlat()
{
    RunS            &r = m_run;
    const ChainWalk &walk = *r.walk;
    const LabScene  &scene = *r.scene;
    const bool       bakes = m_bake > 0;
    // A coarser chain (chainScale < 1): the passes on a smaller grid, the last pass reads it bilinearly.
    // A finer one (2) while a class that sparkles is on screen: the last pass averages four photo samples
    // per pixel.  It switches with the walk's fades (on as one heads for such a class, off once none is shown).
    static const bool SsEnv = !( getenv( "KALEIDO_CHAIN_SS" ) && atoi( getenv( "KALEIDO_CHAIN_SS" ) ) == 0 );
    const bool        ss = !bakes && M_ChainSS && SsEnv && M_ChainScale >= 0.999f && m_source.sparkles( walk );
    r.scale = bakes ? 1.f : ( ss ? 2.f : std::clamp( M_ChainScale, 0.5f, 1.f ) );
    r.tilt = scene.knobs.value( "tiltP", 0.f );
    for ( int i = 0; i < 2; ++i )
        r.offset[i] = bakes ? 0.f : static_cast<float>( r.view[i] );
    // The flight through a tunnel follows the scene's clock, a little faster with the music's flow.
    r.way = ( 0.22f + 0.4f * std::clamp( r.speed, 0.f, 1.f ) ) * scene.sceneTime
            + 1.3f * ( scene.audio->audioAdvance - scene.startAdvance );
    r.two = walk.acts && walk.phase != 0;

    // The acts' last pass wants to know how fast a world's coordinate moves (acCalmLod()): last frame's is kept on a
    // quarter of the picture's grid before the passes overwrite it.  When the coming world has taken over it is the
    // shown one.
    if ( walk.acts && !bakes )
    {
        const int w4 = std::max( r.view[2] / 4, 1 ), h4 = std::max( r.view[3] / 4, 1 );
        makePrev( 2, w4, h4 );
        // (An act may end and the next begin in the same frame: then there is no frame with one world between them.)
        if ( ( !r.two || walk.actN != m_act ) && m_last[1] >= 0 )
        {
            m_last[0] = m_last[1];
            m_last[1] = -1;
        }
        m_act = walk.actN;
        for ( int i = 0; i < 2 && m_coord[0].tex; ++i )
            if ( m_last[i] >= 0 )
                keepLast( m_last[i], m_prev[i], 0, w4, h4 );
    }
    const float rate = frameRate();
    r.rate[0] = walk.acts && m_last[0] >= 0 ? rate : 0.f;
    r.rate[1] = r.two && m_last[1] >= 0 ? rate : 0.f;

    const auto grid = [&]( int pixels )
    { return bakes ? m_bake : ( pixels > 0 ? static_cast<int>( ceilf( pixels * r.scale ) ) : 1 ); };
    makeTargets( grid( r.view[2] ), grid( r.view[3] ) );
    glViewport( 0, 0, m_w, m_h );

    // The world on screen; while an act changes, the old one first and the coming one behind the mask.
    const int res = runWorld( r.two ? walk.old : walk.shown(), 0 );
    int       res_b = -1;
    if ( r.two )
    {
        r.busy = 1u << res;
        res_b = runWorld( walk.shown(), 1 );
        r.busy = 0;
    }
    m_last[0] = res;
    m_last[1] = res_b;
}

bool ChainPasses::hasPieces( const ChainWorld &w ) const
{
    const int n = static_cast<int>( m_source.branches( PieceStage ).size() );
    return n > 0 && classPos( w.x0[PieceStage], n ) > 0;
}

int ChainPasses::runWorld( const ChainWorld &w, int slot )
{
    RunS          &r = m_run;
    const unsigned kept = r.busy;
    if ( isGlass( w ) ) // its mirrors stand last on the screen, and behind them the photo lies as it is: no chain
        return drawGlass( w, slot );
    if ( isTunnel( w ) )
        drawTube( w, slot );
    int start = -1;
    if ( hasPieces( w ) )
    {
        const std::vector<int> &branch = m_source.branches( PieceStage );
        const float             x = w.x0[PieceStage];
        const int               n = static_cast<int>( branch.size() );
        start = cut( w, slot, branch[static_cast<size_t>( classPos( x, n ) )], within( x, n ) );
    }
    int res = runOrder( w, slot, start, orderCode( w.x0[OrderStage] ) );
    // A lab without an order knob has one order for every value: no fade.
    const bool order_fade = m_source.orders().size() == 24 && r.walk->active && !r.walk->acts && w.fading[OrderStage]
                            && w.f[OrderStage] > 0.f
                            && classPos( w.x1[OrderStage], 24 ) != classPos( w.x0[OrderStage], 24 );
    if ( order_fade )
    {
        r.busy = kept | ( 1u << res );
        const int res2 = runOrder( w, slot, start, orderCode( w.x1[OrderStage] ) );
        r.busy = kept;
        const int out = spare( ( 1u << res ) | ( 1u << res2 ) );
        pass( MixPass, res, res2, out, 0.f, smooth01( w.f[OrderStage] ) );
        res = out;
    }
    // One more pass over the result.
    const auto over = [&]( const std::string &file, float amount )
    {
        const int out = spare( 1u << res );
        r.ends = opens();
        pass( file, res, -1, out, 0.f, amount );
        r.ends = false;
        res = out;
    };
    // Never an empty chain: where the stages are 'none' or too weak, the calm lattice fades in.  Pieces are a
    // picture of their own and need none.
    if ( const float weak = start >= 0 ? 0.f : weakness( w ); weak > 0.f )
        over( FallbackPass, weak );
    else if ( !opens() ? r.endless || m_bake > 0 : m_bake > 0 && r.fold[res] == FOLD_MIRROR )
        // The last pass takes the coordinate as it is, so it is folded here: one that leaps where it is baked (baked
        // coordinates are interpolated), and all where stages and orders fade as they like.
        over( IdPass, 0.f );
    closeSeams( res );
    r.start = 0;
    if ( w.whole > 0.f ) // on its way to the whole photo, or back: its photo is mirrored at the edge by now
    {
        r.closes = true;
        over( RestPass, w.whole );
        r.closes = false;
    }
    return res;
}

void ChainPasses::drawTube( const ChainWorld &w, int slot )
{
    RunS &r = m_run;
    if ( !m_start.tex )
        shape( m_start, GL_RGBA32F, m_w, m_h );
    if ( !m_piece[slot].tex )
        shape( m_piece[slot], GL_RGBA16F, m_w, m_h );
    glBindFramebuffer( GL_FRAMEBUFFER, m_start.fbo );
    glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT1, GL_TEXTURE_2D, m_piece[slot].tex, 0 );
    glDrawBuffers( 2, BothTargets );
    r.target = m_start.fbo;
    r.tube = &w;
    pass( TubePass, -1, -1, 7, 0.f, 0.f );
    r.tube = nullptr;
    r.target = 0;
    r.start = m_start.tex;
}

int ChainPasses::drawGlass( const ChainWorld &w, int slot )
{
    RunS &r = m_run;
    if ( !m_piece[slot].tex )
        shape( m_piece[slot], GL_RGBA16F, m_w, m_h );
    const int out = spare( 0u );
    glBindFramebuffer( GL_FRAMEBUFFER, m_piece[slot].fbo );
    glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_coord[out].tex, 0 );
    glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT1, GL_TEXTURE_2D, m_piece[slot].tex, 0 );
    glDrawBuffers( 2, BothTargets );
    r.target = m_piece[slot].fbo;
    r.glass = &w;
    r.beyond = 0u; // no class of the chain has a hand in it
    pass( KaleidoPass, -1, -1, out, 0.f, 0.f );
    r.glass = nullptr;
    r.target = 0;
    return out;
}

void ChainPasses::handFlat() const
{
    const RunS      &r = m_run;
    const ChainWalk &walk = *r.walk;
    const GLuint     prog = r.scene->prog;
    const auto       loc = [prog]( const char *name )
    { return glGetUniformLocation( prog, name ); };
    const ChainWorld &first = r.two ? walk.old : walk.shown(), &now_on = walk.shown();
    glActiveTexture( GL_TEXTURE0 + 40 );
    glBindTexture( GL_TEXTURE_2D, m_coord[m_last[0]].tex );
    glUniform1i( loc( "texChain" ), 40 );
    glUniform2f( loc( "chainOff" ), static_cast<float>( r.view[0] ), static_cast<float>( r.view[1] ) );
    glUniform1f( loc( "chainScale" ), r.scale );
    const GLint act = loc( "actW" );
    if ( m_source.branches( PieceStage ).empty() || act < 0 )
        return;

    // A lab that plays in acts: the pieces of the shown world, and the coming one with its mask.
    const bool         ga = isGlass( first ), gb = r.two && isGlass( now_on ); // (their light: as the pieces')
    const bool         pa = ga || hasPieces( first ), pb = gb || ( r.two && hasPieces( now_on ) );
    const bool         ta = isTunnel( first ), tb = r.two && isTunnel( now_on );
    static const char *Sam[5] = { "texPiece", "texChainB", "texPieceB", "texPrevA", "texPrevB" };
    const GLuint       tex[5] = { pa || ta ? m_piece[0].tex : 0u, m_last[1] >= 0 ? m_coord[m_last[1]].tex : 0u,
                                  pb || tb ? m_piece[1].tex : 0u, r.rate[0] > 0.f ? m_prev[0].tex : 0u,
                                  r.rate[1] > 0.f ? m_prev[1].tex : 0u };
    glUniform2f( loc( "prevW" ), r.rate[0], r.rate[1] );
    if ( const GLint mirror = loc( "mirrorW" ); mirror >= 0 )
        // (A kaleidoscope works its light out from the mirrored photo, so that is what it shows.)
        glUniform2f( mirror, ga ? 1.f : std::max( first.mirror, r.share[0] ),
                     gb ? 1.f : std::max( now_on.mirror, r.share[1] ) );
    for ( int i = 0; i < 5; ++i )
    {
        glActiveTexture( GL_TEXTURE0 + 43 + i ); // the 3D labs' units (and 47): each lab binds them right before its
                                                 // draw
        glBindTexture( GL_TEXTURE_2D, tex[i] ? tex[i] : glcoreDummyTex2D() );
        glUniform1i( loc( Sam[i] ), 43 + i );
    }
    const bool bakes = m_bake > 0; // the tunnel lab's last pass reads its far light there (tube_lib.glsl)
    glUniform4f( loc( "worldA" ), ga ? 2.f : pa ? 1.f
                                                : 0.f,
                 first.photoB, ta ? 1.f : 0.f, bakes ? first.farLight : first.whole );
    glUniform4f( loc( "worldB" ), gb ? 2.f : pb ? 1.f
                                                : 0.f,
                 now_on.photoB, tb ? 1.f : 0.f,
                 bakes ? now_on.farLight : now_on.whole );
    if ( const GLint mouth = loc( "mouthW" ); mouth >= 0 && ( ta || tb ) )
        putMouth( mouth, tb ? now_on : first );
    else if ( mouth >= 0 && ( ga || gb ) )
        glUniform4f( mouth, 0.f, 0.f, 0.f, 0.f ); // round the middle of the mirrors
    if ( bakes )
    {
        const float *a = first.tube, *b = now_on.tube;
        glUniform4f( loc( "tubeA" ), a[0], a[1], a[2], a[3] );
        glUniform4f( loc( "tubeB" ), b[0], b[1], b[2], b[3] );
        glUniform4f( act, static_cast<float>( walk.maskKind ), walk.maskSeed, walk.ahead, r.two ? 1.f : 0.f );
    }
    else
        glUniform4f( act, static_cast<float>( walk.maskKind ), walk.maskSeed,
                     r.two ? std::max( walk.mask, 1e-6f ) : 0.f, walk.maskEdge );
}

/**  The middle of a tunnel among the flat worlds (axisAt() in Tools/scenegen/flight_lib.glsl).
 *
 * @param z     The place along the way. (in)
 * @param s     The seed of the way. (in)
 * @param x     Its sideways place. (out)
 * @param y     Its height. (out)
 **/
static void tubeAxis( float z, float s, float &x, float &y )
{
    x = 0.8f * sinf( z * 0.11f + 1.7f * s ) + 0.22f * sinf( z * 0.27f + 2.9f * s );
    y = 0.62f * sinf( z * 0.087f + 0.6f + 2.3f * s ) + 0.18f * cosf( z * 0.21f + s );
}

void ChainPasses::putMouth( int loc, const ChainWorld &w ) const
{
    // The camera of flight_lib.glsl.  The opening grows as an end that comes nearer: its size now says how far away it
    // is, and there the tube's middle is its own.
    const float way = m_run.way;
    const float size = 0.012f * powf( 0.5f * sqrtf( 1.f + 3.16f ) / 0.012f, std::clamp( m_run.walk->mask, 0.f, 1.f ) );
    const float ahead = std::clamp( 0.95f / size, 0.3f, 12.f );
    float       p0[3] = { 0, 0, way }, p1[3] = { 0, 0, way + 2.5f }, p2[3] = { 0, 0, way + ahead };
    for ( float *p : { p0, p1, p2 } )
        tubeAxis( p[2], w.tubeSeed, p[0], p[1] );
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
    const float up[3] = { fw[1] * rt[2] - fw[2] * rt[1], fw[2] * rt[0] - fw[0] * rt[2], fw[0] * rt[1] - fw[1] * rt[0] };
    const auto  dot = [&]( const float *a )
    { return a[0] * v[0] + a[1] * v[1] + a[2] * v[2]; };
    const float d = 0.95f / std::max( dot( fw ), 1e-3f );
    glUniform4f( loc, d * dot( rt ), d * dot( up ), w.tube[1] < 0.5f ? w.tube[0] : 0.f, w.tube[2] * ( way + ahead ) );
}

// ---- The 3D labs ------------------------------------------------------------------
void ChainPasses::draw3D( const ChainCam &cam )
{
    using ClockT = std::chrono::steady_clock;
    const auto began = ClockT::now();
    const auto ms = [&]()
    { return std::chrono::duration<double, std::milli>( ClockT::now() - began ).count(); };
    RunS            &r = m_run;
    const ChainWalk &walk = *r.walk;
    const LabScene  &scene = *r.scene;

    GLuint geom = geometry( m_source, walk );
    if ( !geom )
    {
        // A structure fade waits at 0 % until its program (both worlds) is built (ChainLab::moveFade()), but this frame
        // asked for that program and drew no geometry while it was being forged: one frame of fog, black, at every
        // walk that started a structure fade (ChainSlice3D at a section change, the jump screening of the labs,
        // 02.12.2026).  The world without the waiting fade -- the same picture at 0 %, built before -- stands in.
        ChainWorld stands = walk.shown();
        for ( int s = 5; s <= 7; ++s )
            stands.fading[s] = walk.fading[s] && walk.f[s] > 0.f;
        geom = geometry( m_source, stands );
    }
    // Without a program the world is fog; the program forged meanwhile (18 s under load in the screening) brought the
    // whole world in one frame.  The last pass mixes it in over ~1 s instead (geomHide).
    const float dt = std::clamp( scene.sceneTime - m_hideT, 0.f, 0.1f );
    m_hideT = scene.sceneTime;
    m_hide = !geom ? 1.f : ( scene.freezeTime >= 0.f ? 0.f : std::max( 0.f, m_hide - dt ) );
    const double t_sel = ms();

    makeTargets( std::max( r.view[2], 1 ), std::max( r.view[3], 1 ) );
    glViewport( 0, 0, m_w, m_h );
    // The planes' coordinates of the last frame, side by side on a quarter of the grid: where a magnified spot of the
    // photo sweeps over a surface within a frame or two, the last pass reads it coarser (calmLod() there, as
    // acCalmLod() in the flat lab).
    const int w4 = std::max( m_w / 4, 1 ), h4 = std::max( m_h / 4, 1 );
    makePrev( 1, 3 * w4, h4 );
    const float rate = frameRate();
    r.rate[0] = m_last[0] >= 0 ? rate : 0.f;
    for ( int pl = 0; pl < 3 && r.rate[0] > 0.f; ++pl )
        keepLast( m_last[pl], m_prev[0], pl * w4, w4, h4 );

    drawBodies( geom, cam );

    // The pieces of the photo on the surface (stage P), and how far they have come: the surface breaks into them and
    // joins again (ChainLab::nextSkin() never fades from one class of pieces straight to another).
    int   piece_k = 0;
    float piece_v = 0.f;
    if ( const std::vector<int> &branch = m_source.branches( PieceStage );
         !branch.empty() && glGetUniformLocation( scene.prog, "pieceK" ) >= 0 )
    {
        const int   n = static_cast<int>( branch.size() );
        const float f = walk.fading[PieceStage] ? smooth01( walk.f[PieceStage] ) : 0.f;
        const bool  from = classPos( walk.x0[PieceStage], n ) > 0;
        const float x = std::clamp( from ? walk.x0[PieceStage] : walk.x1[PieceStage], 0.f, 0.9999f );
        const int   k = classPos( x, n );
        r.pieces = k <= 0 ? 0.f : ( from ? 1.f - f : f );
        piece_k = r.pieces > 0.f ? branch[static_cast<size_t>( k )] : 0;
        piece_v = within( x, n );
    }
    const int  code = orderCode( walk.x0[OrderStage] );
    const auto run_pieces = [&]( int plane )
    {
        if ( piece_k <= 0 )
            return -1;
        const int out = cut( walk, plane, piece_k, piece_v );
        if ( r.pieces >= 1.f )
            return out;
        const int whole = spare( 1u << out );
        pass( IdPass, -1, -1, whole, 0.f, 0.f );
        const int mixed = spare( ( 1u << out ) | ( 1u << whole ) );
        r.ends = lastStage( walk, code ) < 0; // no stage bends them any further
        pass( MixPass, whole, out, mixed, 0.f, r.pieces );
        r.ends = false;
        return mixed;
    };

    // The chain once per plane of projection, from the G-buffer.
    const double    t_geom = ms();
    const PassProg &st = passProg( Start3DPass );
    const GLint     st_g = glGetUniformLocation( st.prog, "texGPos" ), st_pl = glGetUniformLocation( st.prog, "plane" ),
                    st_sd = glGetUniformLocation( st.prog, "solidP" );
    const float     solid = scene.knobs.value( "solidP", 0.f );
    for ( int pl = 0; pl < 3; ++pl )
    {
        glBindFramebuffer( GL_FRAMEBUFFER, m_start.fbo ); // this plane's start: its own RGBA32F target
        glUseProgram( st.prog );
        glActiveTexture( GL_TEXTURE0 + 45 );
        glBindTexture( GL_TEXTURE_2D, m_body[0].tex );
        glUniform1i( st_g, 45 );
        glUniform1i( st_pl, pl );
        glUniform1f( st_sd, solid );
        glDrawArrays( GL_TRIANGLES, 0, 3 );
        r.start = m_start.tex;
        int res = runOrder( walk, 0, run_pieces( pl ), code );
        if ( const float weak = weakness( walk ) * ( 1.f - r.pieces ); weak > 0.f ) // pieces are a picture of their own
        {
            const int out = spare( 1u << res );
            r.ends = true;
            pass( FallbackPass, res, -1, out, 0.f, weak );
            r.ends = false;
            res = out;
        }
        closeSeams( res );
        r.busy |= 1u << res;
        m_last[pl] = res;
    }
    static const bool SpecLog = getenv( "KALEIDO_SPEC_LOG" ) != nullptr;
    if ( const double t_all = ms(); SpecLog && t_all > 15.0 )
        fprintf( stderr, "CHAIN3D slow frame: %.1f ms (select %.1f, geom %.1f, passes %.1f)%s%s\n", t_all, t_sel,
                 t_geom - t_sel, t_all - t_geom, r.slow.empty() ? "" : " first draws:", r.slow.c_str() );
}

void ChainPasses::drawBodies( GLuint geom, const ChainCam &cam ) const
{
    const LabScene      &scene = *m_run.scene;
    const ChainWalk     &walk = *m_run.walk;
    const AudioFeatures &f = *scene.audio;
    glBindFramebuffer( GL_FRAMEBUFFER, m_body[0].fbo );
    glDrawBuffers( 2, BothTargets );
    if ( geom )
    {
        glUseProgram( geom );
        const auto put = [geom]( const char *name, float v )
        {
            if ( const GLint l = glGetUniformLocation( geom, name ); l >= 0 )
                glUniform1f( l, v );
        };
        for ( const Uniform *u : scene.knobs.all() )
            if ( const std::string &name = u->getName(); !name.empty() && name.back() == 'P' )
                put( name.c_str(), u->snapshotValue() );
        put( "sceneTime", scene.sceneTime );
        put( "sceneAdvance", f.audioAdvance - scene.startAdvance );
        put( "audioAdvance", f.audioAdvance );
        put( "audioPhase", f.audioRotPhase );
        put( "audioSpread", f.spectralSpread );
        put( "audioSwell", f.swell );
        put( "audioKick", f.kickVis );
        put( "audioMode", f.musicalMode );
        put( "audioLevel", f.overallLevel );
        put( "walkHost", walk.active ? 1.f : 0.f );
        put( "camHost", glGetUniformLocation( scene.prog, "camHost" ) >= 0 ? 1.f : 0.f );
        put( "camZ", cam.z );
        glUniform2f( glGetUniformLocation( geom, "resolution" ), static_cast<float>( scene.width ),
                     static_cast<float>( scene.height ) );
        glUniform3f( glGetUniformLocation( geom, "camGaze" ), static_cast<float>( cam.g0 ),
                     static_cast<float>( cam.g1 ), cam.f );
        static const char *Walk[3] = { "walkSpace", "walkCore", "walkBody" };
        for ( int i = 0; i < 3; ++i )
            glUniform3f( glGetUniformLocation( geom, Walk[i] ), walk.x0[5 + i], walk.goal( 5 + i ),
                         walk.fading[5 + i] ? walk.f[5 + i] : 0.f );
        static GLuint last_geom = 0;
        const auto    began = std::chrono::steady_clock::now();
        glDrawArrays( GL_TRIANGLES, 0, 3 );
        if ( geom != last_geom && getenv( "KALEIDO_SPEC_LOG" ) )
            fprintf( stderr, "GEOM first draw %u: %.1f ms\n", geom,
                     std::chrono::duration<double, std::milli>( std::chrono::steady_clock::now() - began ).count() );
        last_geom = geom;
    }
    else
    {
        const GLfloat miss[4] = { 0.f, 0.f, 0.f, -1.f }, up[4] = { 0.f, 0.f, 1.f, 1.f };
        glClearBufferfv( GL_COLOR, 0, miss );
        glClearBufferfv( GL_COLOR, 1, up );
    }
}

void ChainPasses::hand3D() const
{
    const RunS  &r = m_run;
    const GLuint prog = r.scene->prog;
    const auto   bind = [prog]( int unit, GLuint tex, const char *name )
    {
        glActiveTexture( GL_TEXTURE0 + unit );
        glBindTexture( GL_TEXTURE_2D, tex ? tex : glcoreDummyTex2D() );
        glUniform1i( glGetUniformLocation( prog, name ), unit );
    };
    bind( 45, m_body[0].tex, "texGPos" );
    bind( 46, m_body[1].tex, "texGNrm" );
    bind( 40, m_coord[m_last[0]].tex, "texChain0" );
    bind( 43, m_coord[m_last[1]].tex, "texChain1" );
    bind( 44, m_coord[m_last[2]].tex, "texChain2" );
    glUniform2f( glGetUniformLocation( prog, "chainOff" ), static_cast<float>( r.view[0] ),
                 static_cast<float>( r.view[1] ) );
    glUniform1f( glGetUniformLocation( prog, "geomHide" ), m_hide );
    glUniform2f( glGetUniformLocation( prog, "mirrorW" ), r.share[0], 0.f );
    // The pieces' joints and light, one texture per plane.
    if ( const GLint lk = glGetUniformLocation( prog, "pieceK" ); lk >= 0 )
    {
        glUniform1f( lk, r.pieces );
        static const char *Skin[3] = { "texSkin0", "texSkin1", "texSkin2" };
        static const int   Unit[3] = { 41, 42, 47 }; // the passes' units, free again
        for ( int i = 0; i < 3; ++i )
            bind( Unit[i], r.pieces > 0.f ? m_piece[i].tex : 0u, Skin[i] );
    }
    if ( const GLint lr = glGetUniformLocation( prog, "prevRate" ); lr >= 0 )
    {
        glUniform1f( lr, r.rate[0] );
        bind( 49, m_prev[0].tex, "texPrev3" );
    }
}
