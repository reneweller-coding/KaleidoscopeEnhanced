//---------------------------------------------------------------------------
//                              ChainSource
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  What the files of a chain laboratory say about it: its classes, their order and branches, how its chain is drawn;
 *  and what has been measured about them.
 *
 *  The generators (Tools/scenegen/chain_classes.py, make_chainpass.py) write lines for the app into every lab,
 *  "// @chainclasses chainAP none|lens|...".  They are read once per file and session: a preset holds a few lab files
 *  and many entries of them.
 *
 *  @author René Weller
 */

#pragma once

#include <string>
#include <vector>

#include "ChainWalk.h"

/** @class ChainSource
 *
 * The tables of one lab file.  For any other shader it is empty: isLab() and walks() are false.
 **/
class ChainSource
{
public:
    /** True in the app (main.cpp): chain labs with Engine/ChainPass/Final_NAME.frag run as passes; the editor keeps
     * the uber-shaders. */
    static bool M_ChainRunner;

    /**  The shader that shows a lab whose chain runs as passes: a small final one instead of the uber-shader with all
     * classes (which the editor and the catalogue keep).
     *
     * @param file  The entry's fragment file. (in)
     *
     * @return
     *   Engine/ChainPass/Final_NAME.frag; empty for every other shader, without M_ChainRunner and with
     *   KALEIDO_NO_CHAINPASS set.
     **/
    static std::string passesFile( const std::string &file );
    /**  The tables of a file, read at the first call.
     *
     * @param file    The entry's fragment file. (in)
     * @param passes  Its passesFile(). (in)
     *
     * @return
     *   They, for the rest of the session.
     **/
    static const ChainSource &of( const std::string &file, const std::string &passes );

    /**  The entry's fragment file.
     *
     * @return
     *   Its path; also the lab's name in the log.
     **/
    const std::string &file() const { return m_file; }
    /**  Whether the file lists classes at all.
     *
     * @return
     *   True for the chain labs and for the likes frozen from them.
     **/
    bool isLab() const { return m_lab; }
    /**  Whether the host can walk the lab: its shader takes the walk ("uniform float walkHost") and lists its classes.
     *
     * @return
     *   True for a chain lab.
     **/
    bool walks() const { return m_walks; }
    /**  Whether the chain is drawn as passes (ChainPasses).
     *
     * @return
     *   True with a passesFile().
     **/
    bool passes() const { return m_passes; }
    /**  The side of the square the chain is baked over [0,1]^2 on ("// @chainbake N": the tunnel lab).
     *
     * @return
     *   Texels; 0: the chain is drawn on the picture's own grid.
     **/
    int bake() const { return m_bake; }
    /**  Whether the lab draws its chain on the bodies of a 3D world ("// @chain3d").
     *
     * @return
     *   True for the flight and the slice.
     **/
    bool is3D() const { return m_is3D; }
    /**  Whether this is the lab that shows a cut through the 3D worlds.
     *
     * @return
     *   True for ChainSlice3D.
     **/
    bool isSlice() const { return m_slice; }
    /**  Whether the lab is the flat one, no space of its own: only there the tunnel is a kind of world.
     *
     * @return
     *   False for the tunnel lab and the 3D labs.
     **/
    bool isFlat() const { return m_bake <= 0 && !m_is3D; }
    /**  The geometry pass of a 3D lab, its world classes as \#if selections (Engine/ChainPass/Geom_NAME.frag).
     *
     * @return
     *   The source text; empty for the flat labs.
     **/
    const std::string &geometry() const { return m_geometry; }

    /**  The classes of a stage, calm to energetic ("// @chainclasses").
     *
     * @param s  Walk stage. (in)
     *
     * @return
     *   Their names; empty for a stage the lab does not have.
     **/
    const std::vector<std::string> &classes( int s ) const { return m_stage[s].classes; }
    /**  Which branch of the shader each class is ("// @chainord").
     *
     * @param s  Walk stage. (in)
     *
     * @return
     *   The branch per class; empty without a table.
     **/
    const std::vector<int> &branches( int s ) const { return m_stage[s].branches; }
    /**  Whether any stage has a branch table.
     *
     * @return
     *   True if the shader can be specialised to the classes on screen.
     **/
    bool hasBranches() const;
    /**  Whether the stages A to D all have their branches: what the passes need.
     *
     * @return
     *   True if the chain can be drawn as passes.
     **/
    bool hasChain() const;
    /**  The 24 orders of the stages A to D, base-4 digits ("int permCode( int i )").
     *
     * @return
     *   They; anything but 24 means the lab has no order knob: A, B, C, D.
     **/
    const std::vector<int> &orders() const { return m_orders; }
    /**  The sizes of the piece stage's class groups: cut, space, nested, whole, motif ("// @chaingroups").
     *
     * @return
     *   They; empty without that stage.
     **/
    const std::vector<int> &pieceGroups() const { return m_pieceGroups; }

    /**  The number of classes of a stage: those the shader has a branch for.
     *
     * @param s  Walk stage. (in)
     *
     * @return
     *   0 for a stage the lab does not have.
     **/
    int count( int s ) const { return static_cast<int>( m_stage[s].classes.size() ); }
    /**  The position of the class a knob value picks.
     *
     * @param s  Walk stage the lab has. (in)
     * @param x  Knob value 0..1. (in)
     *
     * @return
     *   0 .. count( s ) - 1.
     **/
    int at( int s, float x ) const { return classPos( x, count( s ) ); }
    /**  The class a knob value picks.
     *
     * @param s  Walk stage. (in)
     * @param x  Knob value 0..1. (in)
     *
     * @return
     *   Its name; empty for a stage the lab does not have.
     **/
    const std::string &className( int s, float x ) const;
    /**  Whether a knob value picks a class that does something (the first one of the stages A to D and of the pieces is
     * 'none').
     *
     * @param s  Walk stage. (in)
     * @param x  Knob value 0..1. (in)
     *
     * @return
     *   False for the first class and for a stage the lab does not have.
     **/
    bool shows( int s, float x ) const { return count( s ) > 0 && at( s, x ) != 0; }
    /**  The value of a stage's knob frozen into the source of a like ("const float chainAP = 0.4752;").
     *
     * @param s  Walk stage. (in)
     *
     * @return
     *   It, or null if the knob is rolled.
     **/
    const float *frozen( int s ) const { return m_stage[s].isFrozen ? &m_stage[s].frozen : nullptr; }

    /**  Whether a class carries no world of its own ("// @chainplain"): of the maps those too plain for it, of the
     * mirrors the folds along fractal curves, whose shreds read as mush.
     *
     * @param s  The stage. (in)
     * @param x  Knob value 0..1. (in)
     *
     * @return
     *   True for such a class.
     **/
    bool isPlain( int s, float x ) const;
    /**  Whether a knob value picks a class that streams the picture into an opening ("// @chainopening";
     * chain_classes.OPENING).
     *
     * @param s  Walk stage, 0..3 for A..D. (in)
     * @param x  Knob value 0..1. (in)
     *
     * @return
     *   True if the class at x has an opening, false otherwise or without an opening table.
     **/
    bool opensAt( int s, float x ) const;
    /**  The nearest class of a stage without an opening (energy order), same sub-variant.
     *
     * @param s  Walk stage, 0..3 for A..D. (in)
     * @param x  Knob value 0..1. (in)
     *
     * @return
     *   A knob value for the nearest closed class; x itself if there is none.
     **/
    float closedClass( int s, float x ) const;
    /**  Whether a walk shows, or fades to, one of the classes that sparkle most ("// @chainss"): the passes then
     * supersample.
     *
     * @param w  The walk. (in)
     *
     * @return
     *   True if such a class is on screen or fading in on a stage A..D.
     **/
    bool sparkles( const ChainWalk &w ) const;
    /** Where a class's coordinate leads beyond the photo (chain_classes.TURN, MIRROR and NEAR, which say it was
     * measured); flags. */
    enum BeyondE
    {
        TURNS = 1,    ///< It jumps by whole tiles where an angle closes: no seam on the tile, one in the next stage.
        MIRRORED = 2, ///< Only the mirrored photo closes its seam.
        NEAR_BY = 4   ///< It wants its input near the photo: far away it collapses to a colour or to grain.
    };
    /**  What a class does beyond the photo.
     *
     * @param s  Walk stage. (in)
     * @param k  Position of the class. (in)
     *
     * @return
     *   Flags of BeyondE; 0: its coordinate is continuous and may come from anywhere.
     **/
    unsigned beyond( int s, int k ) const;

    /**  How poor the 3D lab's world at the structure knob values looks from the lab's camera: its share of rays into
     * the haze, its share of pixels on a fine-grained carpet, or a stretch of the flight in haze, whichever is worst
     * (Engine/chain3d_worlds.tsv, measured by Tools/chain3d_world_probe.py); for the slice lab the share of its cut
     * drawn out into stripes, ground to grain or crumbled (Engine/chain3d_slices.tsv).  Above 0.4 (WorldLine) the world
     * counts as poor.
     *
     * @param x  Knob value per walk stage; only the structure stages 5..7 are read. (in)
     *
     * @return
     *   The poorness 0..1; 0 for any shader but the two 3D labs, without the table, if the lab's class lists no longer
     *   match it, or with KALEIDO_NO_WORLD_FILTER set.
     **/
    float worldPoorness( const float *x ) const;
    /**  How poor the flat labs' chain at the stage knob values A..D looks: the larger of its predicted share of mush
     * (the photo mip-averaged to one colour or a grain) and of blur, from the classes' terms in
     * Engine/chain2d_classes.tsv (a fit by Tools/chain2d_probe.py); above 0.5 (ChainLine) the chain counts as poor.
     *
     * @param x  Knob value per walk stage; only the stages 0..3 (A..D) are read. (in)
     *
     * @return
     *   The predicted poorness; 0 for any shader but ChainLab2D and FxChain, without the table, if the lab's class
     *   lists no longer match it, or with KALEIDO_NO_CHAIN_FILTER set.
     **/
    float chainPoorness( const float *x ) const;

private:
    /** What the file says about one stage. */
    struct StageS
    {
        std::vector<std::string> classes;  ///< classes()
        std::vector<int>         branches; ///< branches()
        std::vector<int>         opening;  ///< Positions of the classes with an opening.
        std::vector<int>         sparkle;  ///< Positions of the classes that sparkle most.
        std::vector<int>         plain;    ///< Positions of the classes of isPlain().
        std::vector<int>         turn;     ///< Positions of the classes of TURNS.
        std::vector<int>         mirror;   ///< Positions of the classes of MIRRORED.
        std::vector<int>         nearby;   ///< Positions of the classes of NEAR_BY.
        std::vector<int>         flatPos;  ///< Where Engine/chain2d_classes.tsv has each class; empty: at its
                                           ///< own position.
        float frozen = 0.f;                ///< frozen()
        bool  isFrozen = false;            ///< Whether there is one.
    };
    /**  Reads the files.
     *
     * @param file    The entry's fragment file. (in)
     * @param passes  Its passesFile(). (in)
     **/
    ChainSource( const std::string &file, const std::string &passes );
    /**  Reads one line of the lab's file, if it is one for the app.
     *
     * @param line  The line without its end. (in)
     **/
    void parseLine( const std::string &line );

    const std::string m_file;          ///< file()
    bool              m_lab = false;   ///< isLab()
    bool              m_walks = false; ///< walks()
    const bool        m_passes;        ///< passes()
    int               m_bake = 0;      ///< bake()
    bool              m_is3D = false;  ///< is3D()
    bool              m_slice = false; ///< isSlice()
    std::string       m_geometry;      ///< geometry()
    StageS            m_stage[WalkN];  ///< The stages.
    std::vector<int>  m_orders;        ///< orders()
    std::vector<int>  m_pieceGroups;   ///< pieceGroups()
};
