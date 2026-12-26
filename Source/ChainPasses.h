//---------------------------------------------------------------------------
//                              ChainPasses
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The chain of a laboratory, drawn as one small pass per transform.
 *
 *  The lab's own shader, which the editor and the catalogue show, holds every class of every stage.  In the app each
 *  class is a shader of its own (Engine/ChainPass, written by Tools/scenegen/make_chainpass.py and shared by all labs):
 *  a pass reads the coordinate the stage before it left and writes the next one, and the lab's last pass
 *  (Final_NAME.frag) reads the photo there.
 *
 *  A flat lab draws its chain once per world, two while an act changes; a tunnel among the flat worlds and the
 *  pieces of the photo come before the chain.  A 3D lab draws the bodies of its world into a G-buffer first
 *  (Geom_NAME.frag, built for the classes on screen by the shader forge) and then the chain once per plane of
 *  projection.
 *
 *  @author René Weller
 */

#pragma once

#include <string>

#include "ChainSource.h"
#include "ChainWalk.h"
#include "LabScene.h"

typedef unsigned int GLuint; ///< As in GL: the header stays free of glcore.h, whose macros the editor must not see.

/** @class ChainPasses
 *
 * The textures one picture of a lab is made in, and the passes that fill them.
 *
 * A lab has two: one for the screen and a tiny one for the looks out of sight.  The pass programs are shared by all
 * labs and built in the background, a few at a time.
 **/
class ChainPasses
{
public:
    /** The 2D chain runner's resolution relative to the frame (ini "chainScale", 0.5..1; KALEIDO_CHAIN_SCALE): below
     * 1 the chain passes run on a coarser grid and the lab's last pass reads them bilinearly (not across seams).
     **/
    static float M_ChainScale;
    /** Supersampling of the sparkling chain classes (ini "chainSupersample", KALEIDO_CHAIN_SS=0 off): their chain
     * passes run on a doubled grid and the last pass averages four photo samples; only at chainScale 1.
     **/
    static bool M_ChainSS;

    /**  No textures yet: run() makes them.
     *
     * @param source  The lab's tables; must outlive this object. (in)
     * @param tiny    For the looks out of sight: a baked chain is baked no larger than 256 x 256. (in)
     **/
    ChainPasses( const ChainSource &source, bool tiny );
    /** Frees the textures. */
    ~ChainPasses() { release(); }

    /**  Draws the chain, and hands it to the lab's last pass: its textures are bound, its uniforms set.
     *
     * @param scene  The scene; its program is the last pass, and the current one afterwards. (in)
     * @param walk   What is on screen. (in)
     * @param cam    The flight; only a 3D lab has one. (in)
     *
     * Draws on a grid of the viewport's size (times M_ChainScale), or the baked square.  Framebuffer, viewport, tests,
     * vertex array and active unit are as they were afterwards; the texture units 40 to 47 and 49 to 51 are not.
     **/
    void run( const LabScene &scene, const ChainWalk &walk, const ChainCam &cam );
    /** Frees the textures; the next run() makes them again. */
    void release();

    /**  Whether the passes a world needs are built; those that are not go to the front of the queue (warmPasses()).
     *
     * @param source  The lab's tables. (in)
     * @param c       The world. (in)
     *
     * @return
     *   True when drawing the world builds nothing; in a video export always.
     **/
    static bool built( const ChainSource &source, const ChainWorld &c );
    /**  Has the helper process build a lab's passes before the lab is on screen, one after the other (shaderAhead()).
     *
     * @param source  The lab's tables. (in)
     * @param all     Those of every class; else those that any world may need. (in)
     *
     * @return
     *   True when they are there, and without the helper: then they are built while the lab runs (warmPasses()).
     **/
    static bool ahead( const ChainSource &source, bool all );
    /**  Loads a lab's passes from the disk, one at a time: a new act would else load all of its passes in one frame
     * (258 ms, measured live on 26.12.2026).
     *
     * @param source  The lab's tables; ahead() has said they are there. (in)
     *
     * @return
     *   True when all are loaded, and without the helper.
     *
     * @sideeffects
     *   Adds to the loaded passes, one every 50 ms.
     **/
    static bool loadNext( const ChainSource &source );
    /**  The geometry program of a 3D lab for a world, both ends of a structure fade included.
     *
     * @param source  The lab's tables. (in)
     * @param w       The world; only its structure stages 5..7 matter. (in)
     *
     * @return
     *   The program, or 0 while the helper builds it (ShaderForge.h) or if the lab has no world stages.
     **/
    static GLuint geometry( const ChainSource &source, const ChainWorld &w );

private:
    /** Not copyable. */
    ChainPasses( const ChainPasses & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    ChainPasses &operator=( const ChainPasses & ) = delete;

    static constexpr int Coords = 8; ///< Coordinate textures at most: a flat lab gets along with five.

    /** How far beyond the photo a coordinate is taken over by the pass that reads it (foldUV() in make_chainpass.py).
     *
     * Until 25.12.2026 every pass mirrored the coordinate into the photo, and so did every look at the photo: its own
     * edge became a mirror nobody had asked for.  Now the photo goes on beyond its edge (EndlessPhotos.h), and the
     * coordinate leads there.  The last pass takes it as it is; between two stages it is mirrored one photo further
     * out. Only what leaps there is still mirrored into the photo.
     **/
    enum FoldE
    {
        FOLD_MIRROR = 0, ///< Mirrored into the photo.
        FOLD_NONE = 1,   ///< As it is: a start, or what a pass has folded already.
        FOLD_WIDE = 2    ///< Mirrored one photo beyond it on either side.
    };

    /** A texture and the framebuffer it is drawn through. */
    struct TargetS
    {
        GLuint tex = 0; ///< The texture, 0: not made yet.
        GLuint fbo = 0; ///< Its framebuffer.
    };
    /** What the passes of one run() share. */
    struct RunS
    {
        const LabScene   *scene = nullptr;     ///< The scene.
        const ChainWalk  *walk = nullptr;      ///< The walk.
        int               view[4] = {};        ///< The viewport the last pass is drawn in.
        float             offset[2] = {};      ///< `chainOff` of the passes: their picture's corner in the framebuffer.
        float             scale = 1.f;         ///< The passes' grid relative to the picture's.
        float             speed = 0.5f;        ///< The knob speedP.
        float             tilt = 0.f;          ///< The knob tiltP (the flat labs').
        float             way = 0.f;           ///< How far the flight through a tunnel among the flat worlds has got.
        const ChainWorld *tube = nullptr;      ///< The tunnel whose wall is being drawn.
        const ChainWorld *glass = nullptr;     ///< The kaleidoscope being drawn.
        const float      *seeds = nullptr;     ///< The seeds of the pieces being drawn (ChainWorld::pieceW).
        GLuint            start = 0; ///< Texture with the place where the chain starts per pixel, 0: the screen.
        GLuint            target = 0;          ///< Framebuffer of the next pass, 0: the one of its coordinate texture.
        bool              endless = false;     ///< The last pass shows what lies beyond the photo (endless_lib.glsl).
        FoldE             fold[Coords] = {};   ///< How the coordinate in each texture is to be taken over.
        unsigned          beyond = 0; ///< What the class being drawn does beyond the photo (ChainSource::beyond()).
        unsigned          leaves[Coords] = {}; ///< ... and what the class did that drew each texture, 0: no class did.
        bool              ends = false; ///< The pass being drawn is no class, and the last pass reads its result.
        bool              closes = false;      ///< It mixes two coordinates of which one leaps: mirrored, neither does.
        int               turning = -1; ///< The stage whose fade goes through the mirrored photo (turningStage()).
        float             share[2] = {};       ///< How far each world shows its photo mirrored for that fade.
        unsigned          busy = 0;            ///< Coordinate textures whose content is still needed, a bit each.
        bool              two = false;         ///< Flat labs: an act changes, two worlds are in the picture.
        float             rate[2] = {};        ///< One over the seconds since the coordinates in m_prev, per world (3D
                                               ///< labs: the first), 0: no frame before this one.
        float       pieces = 0.f;              ///< 3D labs: how far the surface has broken into pieces, 0..1.
        std::string slow;                      ///< First draws of pass programs that took long (KALEIDO_SPEC_LOG).
    };

    /** @name The textures
     *  @{ */
    /**  Makes a target if there is none yet, and gives its texture format and size.
     *
     * @param t       The target. (in,out)
     * @param format  GL_RG32F, GL_RGBA16F or GL_RGBA32F. (in)
     * @param w       Width. (in)
     * @param h       Height. (in)
     * @param smooth  Read between its texels, and mirrored beyond its edges. (in)
     **/
    static void shape( TargetS &t, int format, int w, int h, bool smooth = false );
    /**  Frees a target.
     *
     * @param t  The target; empty afterwards. (in,out)
     **/
    static void drop( TargetS &t );
    /**  Makes the textures of the chain, if there are none of this size.
     *
     * @param w  Width of the passes' grid. (in)
     * @param h  Its height. (in)
     **/
    void makeTargets( int w, int h );
    /** Frees everything of the passes' size: the coordinates, the pieces, the start, the G-buffer. */
    void dropTargets();
    /**  Makes the textures the last frame's coordinates are kept in, if there are none of this size.
     *
     * @param n  How many: one per world, or one for all planes of a 3D lab. (in)
     * @param w  Width. (in)
     * @param h  Height. (in)
     **/
    void makePrev( int n, int w, int h );
    /**  Keeps a coordinate of the last frame, on a coarser grid, before the passes overwrite it.
     *
     * @param coord  Its texture in m_coord. (in)
     * @param to     Where it is kept. (in)
     * @param x      Left edge of its place there. (in)
     * @param w      Width of its place. (in)
     * @param h      Height of its place. (in)
     **/
    void keepLast( int coord, const TargetS &to, int x, int w, int h ) const;
    /**  A coordinate texture that is free.
     *
     * @param also  Textures that are not, besides RunS::busy, a bit each. (in)
     *
     * @return
     *   Its place in m_coord.
     **/
    int spare( unsigned also ) const;
    /**  One over the seconds since the last run.
     *
     * @return
     *   Frames a second; 0 at the first run and after a pause.
     **/
    float frameRate();
    /** @} */

    /** @name The passes
     *  @{ */
    /**  Draws one pass.
     *
     * @param file  Its shader. (in)
     * @param in    The coordinate texture it reads, -1: it starts from the screen, or RunS::start. (in)
     * @param inB   The second one it reads (the mix of a fade), or -1. (in)
     * @param out   The coordinate texture it writes, unless RunS::target says otherwise. (in)
     * @param subV  Where the knob stands within its class, 0..1. (in)
     * @param mixF  Progress of the fade it mixes, or how strong it is. (in)
     **/
    void pass( const std::string &file, int in, int inB, int out, float subV, float mixF );
    /**  How the pass about to be drawn takes a coordinate over.
     *
     * @param in  Its coordinate texture, -1: the start. (in)
     *
     * @return
     *   The fold.  Every pass that is no class hands on what it has folded, so a fade begins and ends with what the
     *   next one reads while the stage stands; a class that wants its input near the photo gets it mirrored whatever
     *   comes.
     **/
    FoldE foldOf( int in ) const;
    /**  Whether the last pass shows the photo's surroundings as the chain finds them, not only one photo of them: where
     * worlds follow each other whole (the acts), and in the 3D labs, whose stages fade one by one.
     *
     * @return
     *   True for those.
     **/
    bool opens() const { return m_run.endless && ( m_run.walk->acts || m_source.is3D() ); }
    /**  The stage of a world that acts last on the coordinate.
     *
     * @param w     The world. (in)
     * @param code  The order of the stages (orderCode()). (in)
     *
     * @return
     *   Its place in the order, -1 if no stage does anything.
     **/
    int lastStage( const ChainWorld &w, int code ) const;
    /**  The stage whose fade has to go through the mirrored photo.  A class that turns a full circle leaps there by a
     * tile, which nobody sees while it stands at the end of the chain; mixed with another coordinate the leap would be
     * a seam.  So its photo fades into the mirrored one first, the maps change there, and it fades back.
     *
     * @param w     The world. (in)
     * @param code  The order of its stages. (in)
     *
     * @return
     *   The walk stage, -1: none.
     **/
    int turningStage( const ChainWorld &w, int code ) const;
    /**  Mirrors the end of a chain into the photo, if nothing else closes the seam of its last class.
     *
     * @param res  The coordinate texture that holds it. (in,out)
     **/
    void closeSeams( int &res );
    /**  How far a fading stage has come.
     *
     * @param w  The world. (in)
     * @param s  The walk stage. (in)
     *
     * @return
     *   The share of the class it fades to, 0..1; 0 while the stage stands.
     **/
    float fadeShare( const ChainWorld &w, int s ) const;
    /**  Draws the stages A to D of a world.
     *
     * @param w      The world. (in)
     * @param slot   0 for the first one of the picture, 1 for the coming one. (in)
     * @param start  The coordinate texture they start from, -1: the screen, or RunS::start. (in)
     * @param code   Their order, base-4 digits (orderCode()). (in)
     *
     * @return
     *   The coordinate texture that holds the result.
     **/
    int runOrder( const ChainWorld &w, int slot, int start, int code );
    /**  The order of the stages for a knob value.
     *
     * @param x  The knob orderP. (in)
     *
     * @return
     *   Base-4 digits, the first stage lowest; A, B, C, D for a lab without that knob.
     **/
    int orderCode( float x ) const;
    /**  How far a world's stages A to D are too weak to carry a picture: there the calm lattice fades in, so the chain
     * is never empty.
     *
     * @param w  The world. (in)
     *
     * @return
     *   0: at least one of them shows; 1: none does.
     **/
    float weakness( const ChainWorld &w ) const;
    /**  Takes the photo apart: draws a pass of the piece stage, into a coordinate texture and into the texture with the
     * pieces' joints and light.
     *
     * @param w       The world the pieces belong to. (in)
     * @param slot    Which piece texture: the world's (0 the first, 1 the coming one), or the plane's. (in)
     * @param branch  The branch of the class. (in)
     * @param subV    Where the knob stands within its class, 0..1. (in)
     *
     * @return
     *   The coordinate texture that holds the result.
     **/
    int cut( const ChainWorld &w, int slot, int branch, float subV );
    /** @} */

    /** @name The flat labs
     *  @{ */
    /** Draws the chain of the world on screen, and of the one going out while an act changes. */
    void drawFlat();
    /**  Whether a world takes the photo apart.
     *
     * @param w  The world. (in)
     *
     * @return
     *   True for every class of the piece stage but 'none'.
     **/
    bool hasPieces( const ChainWorld &w ) const;
    /**  Whether a world is a tunnel among the flat ones.
     *
     * @param w  The world. (in)
     *
     * @return
     *   False in the tunnel lab, which is one itself.
     **/
    bool isTunnel( const ChainWorld &w ) const { return m_run.walk->acts && m_bake <= 0 && w.kind == TunnelKind; }
    /**  Whether a world is a real kaleidoscope.
     *
     * @param w  The world. (in)
     *
     * @return
     *   False in the tunnel lab, where that kind never comes.
     **/
    bool isGlass( const ChainWorld &w ) const { return m_run.walk->acts && m_bake <= 0 && w.kind == KaleidoKind; }
    /**  Draws one world: its tunnel, its pieces, its chain, its order fade, and the lattice where the chain is too weak
     * to carry a picture.
     *
     * @param w     The world. (in)
     * @param slot  0 for the first one of the picture, 1 for the coming one. (in)
     *
     * @return
     *   The coordinate texture that holds the result.
     **/
    int runWorld( const ChainWorld &w, int slot );
    /**  Draws the place on a tunnel's wall behind every pixel: there the pieces and the chain begin.
     *
     * @param w     The tunnel. (in)
     * @param slot  As for runWorld(). (in)
     **/
    void drawTube( const ChainWorld &w, int slot );
    /**  Draws a kaleidoscope: the place on the photo behind its mirrors for every pixel, and the light there, which
     * goes the way of the pieces' light.
     *
     * @param w     The kaleidoscope. (in)
     * @param slot  As for runWorld(). (in)
     *
     * @return
     *   The coordinate texture that holds the result.
     **/
    int drawGlass( const ChainWorld &w, int slot );
    /** Binds the worlds' coordinates and pieces for the last pass, and tells it how they meet. */
    void handFlat() const;
    /**  Tells the last pass where a tunnel's far end stands in the picture: the mask that opens there.
     *
     * @param loc  Its uniform mouthW. (in)
     * @param w    The tunnel. (in)
     **/
    void putMouth( int loc, const ChainWorld &w ) const;
    /** @} */

    /** @name The 3D labs
     *  @{ */
    /**  Draws the bodies of the world, and the chain on each plane of projection.
     *
     * @param cam  The flight. (in)
     **/
    void draw3D( const ChainCam &cam );
    /**  Draws the bodies into the G-buffer: what the ray of every pixel hits.
     *
     * @param geom  The geometry program, 0: there is none yet, every ray ends in the fog. (in)
     * @param cam   The flight. (in)
     **/
    void drawBodies( GLuint geom, const ChainCam &cam ) const;
    /** Binds the G-buffer and the planes' coordinates and pieces for the last pass. */
    void hand3D() const;
    /** @} */

    const ChainSource &m_source;        ///< The lab's tables.
    const int          m_bake;          ///< Side of the baked square, 0: the picture's own grid.
    RunS               m_run;           ///< The run in progress.
    TargetS            m_coord[Coords]; ///< The coordinates (RG32F): a pass reads one and writes another.
    TargetS            m_piece[3];      ///< Per world, or per plane, the pieces' joint distance, light and
                                        ///< photo share (RGBA16F); made on use.
    TargetS m_start;                    ///< Where the chain starts per pixel: on a tunnel's wall (made on
                                        ///< use), or on a plane of a 3D lab, with a time offset (RGBA32F).
    TargetS m_body[2];                  ///< The G-buffer (RGBA32F): hit point and distance, normal and
                                        ///< ambient occlusion; both hang on the first one's
                                        ///< framebuffer.
    TargetS m_prev[2];                  ///< The coordinates one frame ago on a quarter of the grid (RG32F):
                                        ///< per world, or all planes side by side in the first.
    int m_w = 0;                        ///< Width of the passes' grid.
    int m_h = 0;                        ///< Its height.
    int m_prevW = 0;                    ///< Width of m_prev.
    int m_prevH = 0;                    ///< Height of m_prev.
    int m_last[3] = { -1, -1, -1 };     ///< Per world, or per plane, the place in m_coord of its last
                                        ///< result, -1: none.
    int    m_act = 0;                   ///< ChainWalk::actN when m_last was written.
    double m_lastAt = 0.0;              ///< When that was, seconds of the engine's clock.
    float  m_hide = 0.f;                ///< 1 while a 3D lab has no geometry program (fog), falling to 0 over
                                        ///< a second after.
    float m_hideT = 0.f;                ///< The scene time m_hide was last stepped at.
};
