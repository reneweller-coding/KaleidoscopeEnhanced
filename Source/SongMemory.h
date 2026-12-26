//---------------------------------------------------------------------------
//                              SongMemory
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Knows a piece again: a rough sketch of everything heard, and where it turned.
 *
 *  While a piece plays for the first time, the analyser can only notice that a new part has begun -- a second or two
 *  late, and one time in three.  Afterwards the whole piece lies there, and its turning points are easy to see.  So the
 *  program keeps a sketch of what it hears: twice a second the colour of the sound in 16 bands, the twelve pitch classes
 *  and the loudness, 29 bytes, some 17 kilobytes for five minutes.  No sound can be made of it, and no title is kept.
 *
 *  When a piece comes again, its sketch is found among the others within some ten seconds, wherever it begins, louder
 *  or quieter, through another codec; and then the show knows what comes: the seconds to the next turn and to the next
 *  drop (AudioFeatures::turnIn, dropIn).
 *
 *  The search (Ellis' and Haitsma's fingerprints find a recording among millions; this one finds a place among some
 *  hundred hours, and needs the time beside): the sketch now heard is compared with every step of every piece, and the
 *  likeness is summed along the diagonals of that comparison, forgetting within half a minute.  A diagonal is one
 *  assumption "this piece, begun then"; the right one grows, the others stay in the noise.  A piece that repeats itself
 *  note by note has several good diagonals: then the piece is known and the place is not, and nothing is said about
 *  what comes (26.12.2026, 21 pieces, each heard again from its middle, quieter and through a 64-kbit codec: known in
 *  96 % of the time after 8 s, the place in 69 %; none ever taken for another one, nor a piece that was not in the
 *  memory for one that was).
 *
 *  @author René Weller
 */

#ifndef SONGMEMORY_H
#define SONGMEMORY_H

#include "AudioFrame.h"

#include <cstdint>
#include <future>
#include <string>
#include <vector>

/** @class SongMemory
 *
 * A listener that goes last: it reads the finished block.
 *
 * In:  AudioFrame::bands, chroma, seconds, newSong; out.musicPresence, dropCount.
 * Out: published: pieceKnown, turnIn, turnRise, dropIn.
 **/
class SongMemory
{
public:
    /** Without a folder it stays silent and keeps nothing. */
    SongMemory() = default;
    /** Learns the piece that was playing. */
    ~SongMemory();
    SongMemory( const SongMemory & ) = delete;
    SongMemory &operator=( const SongMemory & ) = delete;

    /**  Where the sketches are kept, for every memory that starts listening afterwards.  Called once, before the
     * analyser runs.  KALEIDO_SONG_MEMORY=<folder> goes before it, in every program (0: none).
     *
     * @param path  The folder (made if needed), empty: the program remembers nothing. (in)
     **/
    static void setFolder( const std::string &path );

    /**  Listens to one block.
     *
     * @param frame  The block, after every other stage. (in,out)
     **/
    void process( AudioFrame &frame );

    /** The piece has ended: it is learnt, and the next one begins. */
    void newSong();

    /** A turning point of a piece. */
    struct TurnS
    {
        float   at = 0.f;   ///< Seconds from its beginning.
        float   rise = 0.f; ///< How much louder it goes on, dB.
        uint8_t drop = 0;   ///< 1: a drop.
    };

private:
    static constexpr int Shape = 16;                        ///< Bands of the sound's colour.
    static constexpr int Raw = Shape + 12 + 1;              ///< Bytes of a step: colour, pitch classes, loudness.
    static constexpr int Code = 2 * Shape + 12;             ///< Numbers a step is compared by.
    static constexpr float Step = 0.5f;                     ///< Seconds of a step.
    static constexpr float Forget = 30.f;                   ///< Seconds the search remembers.
    static constexpr float LeastPiece = 100.f;              ///< A piece shorter than this is not learnt.
    static constexpr float LongestPiece = 1200.f;           ///< One that is longer is cut (a mix without a pause).
    static constexpr float KnownScore = 0.54f;              ///< Likeness a piece needs ...
    static constexpr float KnownLead = 0.14f;               ///< ... and its lead over every other piece.
    static constexpr float Stranger = 0.44f;                ///< What some other piece always has: with few in the memory.
    static constexpr float SureLead = 0.05f;                ///< Lead of the place over the piece's other places.
    static constexpr float StartBonus = 0.04f;              ///< What the place gains that began with the piece.
    static constexpr size_t MostPieces = 1500;              ///< The ones not heard for longest go.

    /** A piece that was heard. */
    struct PieceS
    {
        std::string         file;      ///< Its sketch on the disk.
        unsigned int        plays = 1; ///< How often it was heard.
        int                 taken = 0; ///< Steps of this hearing for which it was taken to be what plays.
        std::vector<int8_t> raw;       ///< The sketch, #Raw a step.
        std::vector<int8_t> code;      ///< What it is compared by, #Code a step (encode()).
        std::vector<TurnS>  turns;     ///< Where it turns, in order.
        std::vector<float>  run;       ///< The search: the likeness along the diagonal that ends at each step.
        /**  Its length.
         *
         * @return
         *   Steps.
         **/
        int steps() const { return static_cast<int>( raw.size() / Raw ); }
    };

    /**  Reads the folder; runs on a thread of its own.
     *
     * @param folder  The folder. (in)
     *
     * @return
     *   The pieces.
     **/
    static std::vector<PieceS> load( std::string folder );
    /**  Writes a piece's file.
     *
     * @param p  The piece; gets its name if it has none. (in,out)
     **/
    static void save( PieceS &p );
    /**  Makes what the search compares from a sketch: the colour, the colour against its own last twenty seconds (what
     * changes tells pieces apart, and what a codec does to the sound drops out), the pitch classes; unit vectors,
     * weighted.
     *
     * @param raw   The sketch. (in)
     * @param slow  The colour's slow mean, #Shape numbers, carried from step to step. (in,out)
     * @param seen  Steps the mean has seen. (in,out)
     * @param out   Receives #Code numbers. (out)
     **/
    static void encode( const int8_t *raw, float *slow, int &seen, int8_t *out );
    /**  Finds the turning points of a whole piece: how different the 13 seconds before and after each step are, in units
     * of how much they vary in themselves; the strongest, one for every #TurnEvery seconds, and the drops that were
     * heard.
     *
     * @param p      The piece. (in,out)
     * @param drops  Its drops, seconds from its beginning. (in)
     **/
    static void findTurns( PieceS &p, const std::vector<float> &drops );

    /** A step is complete: it joins the sketch, and the search begins to compare it. */
    void closeStep();
    /**  Compares the last step with some of the pieces.
     *
     * @param pieces  How many. (in)
     **/
    void search( size_t pieces );
    /** Every piece has been compared: which one is it, and where are we in it? */
    void judge();
    /** Learns the piece just heard. */
    void learn();

    static constexpr float TurnEvery = 35.f; ///< Seconds of a piece per turning point.
    /**  The folder in force.
     *
     * @return
     *   Where the sketches are, empty: nowhere.
     **/
    static const std::string &folder();
    static std::string        M_Folder;      ///< setFolder()

    std::future<std::vector<PieceS>> m_loading; ///< The folder being read.
    bool                m_started = false;      ///< The loading has begun.
    std::vector<PieceS> m_pieces;               ///< The pieces known.

    // the step that is running
    double m_power[2 * Shape] = {}; ///< The bands' power, summed over its blocks.
    float  m_chroma[12] = {};       ///< The pitch classes, summed.
    int    m_blocks = 0;            ///< Its blocks.
    float  m_secs = 0.f;            ///< Its length so far.

    // the piece that is playing
    PieceS             m_now;            ///< Its sketch.
    std::vector<float> m_drops;          ///< Its drops.
    int                m_dropCount = -1; ///< AudioFeatures::dropCount as last seen, -1: never.
    float              m_slow[Shape] = {}; ///< encode()'s mean.
    int                m_slowSeen = 0;   ///< Its steps.
    int                m_musicTo = 0;    ///< Steps up to the last one with music.
    bool               m_fromStart = false; ///< It was heard from its beginning (a pause or a title came before it).

    // the search
    size_t m_at = 0;        ///< The next piece to compare the last step with.
    float  m_norm = 0.f;    ///< What a perfect diagonal has now.
    int    m_piece = -1;    ///< The piece it is, -1: not known.
    int    m_place = -1;    ///< The step we are at in it, -1: not sure.
    int    m_sureFor = 0;   ///< Steps the same diagonal has led.
    bool   m_told = false;  ///< The log has the piece.
};

#endif // SONGMEMORY_H
