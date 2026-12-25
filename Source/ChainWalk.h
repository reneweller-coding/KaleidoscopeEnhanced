//---------------------------------------------------------------------------
//                              ChainWalk
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The stages of a chain laboratory's walk, by number and by name, and what every part of the
 *  laboratories asks about them (ChainLab.cpp, ChainTrial.cpp, ChainPasses.cpp, ChainSource.cpp).
 *
 *  @author René Weller
 */

#pragma once

#include <string>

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

/** Short stage names for the log. */
static const char *kWalkName[WalkN] = { "A", "B", "C", "D", "look", "space", "core", "body", "order", "pieces" };
static const int   WorldKinds = 9; ///< Kinds of world the labs' acts choose from (buildWorld()).

static const int TunnelKind = 7; ///< The tunnel among them: the flat lab's alone, the others are spaces already.

/** The kinds of world, as the overlay shows them. */
static const char *kWorldName[WorldKinds] = { "Spiegelkette", "Abbildung", "Fluss", "Schnitt", "Raum",
                                              "Nest", "Mosaik", "Tunnel", "Motiv" };

/**  Whether walk stage s is a structure stage (space, core, body) of the 3D labs.
 *
 * @param s  Walk stage index (as kWalkKnob). (in)
 *
 * @return
 *   True for the 3D lab's structure stages (space, fold core, body).
 **/
inline bool isStructure( int s )
{
    return s >= 5 && s <= 7;
}

/**  Class position of a knob value, exactly as the shader's pickStage().
 *
 * @param x  Knob value 0..1. (in)
 * @param n  Number of classes of the stage. (in)
 *
 * @return
 *   Position 0..n-1.
 **/
inline int classPos( float x, int n )
{
    int k = static_cast<int>( ( x < 0.f ? 0.f : ( x > 1.f ? 1.f : x ) ) * n );
    return k > n - 1 ? n - 1 : k;
}

/**  Test hook KALEIDO_ACT_SWEEP=A|B|C|D|P: the acts run through every class of one stage, alone, eight seconds each or
 * as many as follow the letter (P45); Tools/chain_sweep.py looks for jumps and flicker in the export.
 *
 * @param secs  Receives the seconds per class. (out)
 *
 * @return
 *   The walk stage, -1 without the variable.
 **/
int actSweep( float *secs = nullptr );

/**  Whether a fragment file is a chain lab the host can walk: it declares the walk host and lists its classes.
 *
 * @param path  The fragment file, as the entry names it. (in)
 *
 * @return
 *   True if the file declares "uniform float walkHost" and has a "// @chainclasses " line.
 *
 * Read once per file and cached: a preset holds a few lab files and many entries of them (the genre variants).
 **/
bool sourceHasWalk( const std::string &path );
