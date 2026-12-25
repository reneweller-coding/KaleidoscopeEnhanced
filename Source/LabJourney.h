//---------------------------------------------------------------------------
//                              LabJourney
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  One photo through several laboratories: now and then three to five labs follow each other with the same photo.
 *
 *  Each laboratory takes a photo apart in a way of its own, but the photo changed with the lab, so nobody saw that it
 *  was the photo that made the difference (25.12.2026).  On a journey the photo stays (SceneScheduler::holdsPhoto()),
 *  and one lab hands it to the next at the moment it stands whole: the lab on screen goes back to the photo as it is,
 * the next one begins with it as it is, at the same place on the screen (LabStand in LabScene.h), and breaks it up in
 * its own way.
 *
 *  This class plans it: which labs, in which order, and how long each stays.  Never the same lab twice, never two of
 *  a kind in a row (kindOf()), and shorter visits than a lab has alone.  The scheduler keeps the music's say over the
 *  hand-over (SceneScheduler::handsOver()) and books the time as lab time, so the preset's labShare holds.
 *
 *  Which labs can take part is asked of each scene (EffectShader::canStandWhole()): those whose looks leave the whole
 *  photo and come back to it.  The 3D labs and the lab with a memory cannot.
 *
 *  No GL and no clock here, so the self test (`Kaleidoscope.exe -q`) and the scene plan run (`--schedule`) exercise the
 *  same code as the show.
 *
 *  @author René Weller
 */

#ifndef LABJOURNEY_H
#define LABJOURNEY_H

#include <algorithm>
#include <cstddef>
#include <functional>
#include <string>
#include <vector>

/** @class LabJourney
 *
 * Which laboratories can hand a photo on, the journey under way, and how long ago the last one was.
 **/
class LabJourney
{
public:
    /** One lab of a journey. */
    struct Stop
    {
        unsigned    entry = 0;  ///< The scene entry's index.
        std::string file;       ///< Its shader file name.
        float       stay = 0.f; ///< How long it is to stay, seconds.
    };

    static const int Fewest = 3; ///< Labs of a journey, at least; a preset with fewer has no journeys.
    static const int Most = 5;   ///< And at most.
    static const int Gap = 5;    ///< Scenes between the end of one journey and the start of the next, at least.

    static constexpr float ShortStay = 38.f; ///< The shortest visit, seconds: the way out of the whole photo, one look,
                                             ///< the way back.
    static constexpr float LongStay = 110.f; ///< The longest one.

    /** Default construction, which the declared copy operations would otherwise suppress: no labs. */
    LabJourney() = default;

    /** Forgets every lab and the journey. */
    void clear()
    {
        m_labs.clear();
        m_route.clear();
        m_pos = -1;
        m_since = Gap;
        m_count = 0;
    }
    /**  Adds a laboratory that can hand a photo on.
     *
     * @param entry  Its scene entry's index. (in)
     * @param file   Its shader file name. (in)
     **/
    void add( unsigned entry, const std::string &file )
    {
        Stop s;
        s.entry = entry;
        s.file = file;
        m_labs.push_back( s );
    }
    /**  How often a visit to a lab becomes a journey.
     *
     * @param share  The share of the visits, 0..1; 0: no journeys. (in)
     **/
    void setRate( float share ) { m_rate = std::clamp( share, 0.f, 1.f ); }
    /**  How long a lab stays alone in this preset; a visit on a journey takes a third to a good half of it.
     *
     * @param secs  Seconds on average; 0: not known. (in)
     **/
    void setStay( float secs ) { m_stay = secs > 0.f ? secs : 150.f; }
    /**  Whether a scene entry can be a stop.
     *
     * @param entry  Its index. (in)
     *
     * @return
     *   True if add() was called for it.
     **/
    bool knows( unsigned entry ) const
    {
        return std::any_of( m_labs.begin(), m_labs.end(), [entry]( const Stop &s )
        { return s.entry == entry; } );
    }
    /**  What a lab's pictures look like, roughly: two of a kind never follow each other.
     *
     * @param file  Its shader file name. (in)
     *
     * @return
     *   A word; for a lab that is not in the table its own name.
     **/
    static std::string kindOf( const std::string &file )
    {
        struct Kind
        {
            const char *word, *labs;
        };
        static const Kind Kinds[] = {
            { "mirrors", " ChainLab2D MirrorBilliardLab DefectLab TimeChainLab " },
            { "cells", " PartitionLab MeterLab SequenceLab GrammarLab TwistLab " },
            { "sheets", " FoldLab LayerCutLab AtlasLab " },
            { "smears", " ExposureLab FlowPaintLab StripLab " },
            { "lenses", " GlassLab DiffractionLab MicroscopeLab " },
            { "maps", " SelfMapLab BranchLab PhaseLab BandLab " },
            { "prints", " EngravingLab SeparationLab PerceptionLab " },
        };
        const std::string name = file.substr( 0, file.rfind( '.' ) );
        for ( const Kind &k : Kinds )
            if ( std::string( k.labs ).find( " " + name + " " ) != std::string::npos )
                return k.word;
        return name;
    }
    /**  The scheduler has rolled the next scene: perhaps a journey begins with it.
     *
     * @param rolled  The entry it rolled. (in)
     * @param lab     It is a laboratory (whether it can hand a photo on or not). (in)
     * @param fit     How well a lab fits now: 0 not at all (it was on a moment ago, it is banned), else the larger the
     *                longer ago it was on. (in)
     * @param uni     Uniform random numbers 0..1. (in)
     *
     * @return
     *   The journey's first lab, which takes the place of @p rolled; -1: no journey.
     **/
    int begin( unsigned rolled, bool lab, const std::function<int( unsigned )> &fit, const std::function<float()> &uni )
    {
        if ( underWay() || m_rate <= 0.f || m_since < Gap || !( lab || knows( rolled ) ) )
            return -1;
        if ( uni() >= m_rate )
            return -1;
        std::vector<Fits> can;
        for ( const Stop &s : m_labs )
            if ( const int f = fit( s.entry ); f > 0 )
                can.push_back( Fits{ s, f } );
        const int want = std::min( Fewest + static_cast<int>( uni() * static_cast<float>( Most - Fewest + 1 ) ),
                                   int( Most ) );
        for ( int tries = 0; tries < 8; ++tries ) // a small preset can run into a dead end of one kind
        {
            m_route.clear();
            for ( const Fits &c : can )
                if ( c.lab.entry == rolled )
                    m_route.push_back( c.lab );
            while ( static_cast<int>( m_route.size() ) < want && addNext( can, uni ) )
                ;
            if ( static_cast<int>( m_route.size() ) >= Fewest )
                break;
        }
        if ( static_cast<int>( m_route.size() ) < Fewest )
        {
            m_route.clear();
            return -1;
        }
        for ( Stop &s : m_route )
            s.stay = std::clamp( m_stay * ( 0.34f + 0.2f * uni() ), ShortStay, LongStay );
        m_pos = -1;
        return static_cast<int>( m_route.front().entry );
    }
    /**  A scene has come on screen: the journey follows it.
     *
     * @param act  Its entry. (in)
     *
     * @return
     *   The lab that comes after it; -1: none -- the last one is on, or the show has gone elsewhere (a jump by hand, a
     *   section's scene), which ends the journey.
     **/
    int follow( unsigned act )
    {
        if ( !underWay() )
            return -1;
        if ( m_pos + 1 < static_cast<int>( m_route.size() ) && m_route[static_cast<size_t>( m_pos + 1 )].entry == act )
        {
            if ( ++m_pos == 0 )
                ++m_count;
        }
        else if ( !at( act ) )
        {
            if ( begun() )
                m_since = 0;
            m_route.clear();
            m_pos = -1;
            return -1;
        }
        return next();
    }
    /** A scene has come on screen (every one, before follow()): the time since the last journey. */
    void noteShown() { ++m_since; }

    /**  Whether a journey is planned or under way.
     *
     * @return
     *   True from begin() until the scene after its last lab has come on.
     **/
    bool underWay() const { return !m_route.empty(); }
    /**  Whether its first lab has come on screen.
     *
     * @return
     *   True if so.
     **/
    bool begun() const { return m_pos >= 0; }
    /**  Whether a scene is the lab on screen.
     *
     * @param entry  The scene. (in)
     *
     * @return
     *   True if the journey stands there.
     **/
    bool at( unsigned entry ) const { return begun() && m_route[static_cast<size_t>( m_pos )].entry == entry; }
    /**  The lab that comes after the one on screen.
     *
     * @return
     *   Its entry; -1: there is none.
     **/
    int next() const
    {
        const size_t i = static_cast<size_t>( m_pos + 1 );
        return i < m_route.size() ? static_cast<int>( m_route[i].entry ) : -1;
    }
    /**  How long the lab on screen is to stay.
     *
     * @return
     *   Seconds; 0 without one.
     **/
    float stay() const { return begun() ? m_route[static_cast<size_t>( m_pos )].stay : 0.f; }
    /**  The labs of the journey.
     *
     * @return
     *   They, in their order; empty without one.
     **/
    const std::vector<Stop> &route() const { return m_route; }
    /**  Journeys that have come on screen.
     *
     * @return
     *   Their number since clear().
     **/
    int count() const { return m_count; }
    /**  The journey in words, for the log and the scene plan.
     *
     * @return
     *   "ExposureLab.frag > ChainLab2D.frag > GlassLab.frag".
     **/
    std::string text() const
    {
        std::string t;
        for ( const Stop &s : m_route )
            t += ( t.empty() ? "" : " > " ) + s.file;
        return t;
    }

private:
    /** A lab, and how well it fits now. */
    struct Fits
    {
        Stop lab; ///< The lab.
        int  fit; ///< begin()'s fit.
    };
    /**  Adds one more lab to the route: of those that are of another kind than the last, one of the half that was on
     * longest ago.
     *
     * @param can  The labs that fit now. (in)
     * @param uni  Uniform random numbers 0..1. (in)
     *
     * @return
     *   False if there is none left.
     **/
    bool addNext( const std::vector<Fits> &can, const std::function<float()> &uni )
    {
        std::vector<Fits> pool;
        for ( const Fits &c : can )
        {
            const bool been = std::any_of( m_route.begin(), m_route.end(), [&c]( const Stop &s )
            { return s.file == c.lab.file; } );
            if ( !been && ( m_route.empty() || kindOf( m_route.back().file ) != kindOf( c.lab.file ) ) )
                pool.push_back( c );
        }
        if ( pool.empty() )
            return false;
        std::stable_sort( pool.begin(), pool.end(), []( const Fits &a, const Fits &b )
        { return a.fit > b.fit; } );
        const size_t half = std::min( pool.size(), std::max<size_t>( ( pool.size() + 1 ) / 2, 3 ) );
        m_route.push_back( pool[std::min( static_cast<size_t>( uni() * static_cast<float>( half ) ), half - 1 )].lab );
        return true;
    }

    std::vector<Stop> m_labs;         ///< The labs that can hand a photo on.
    std::vector<Stop> m_route;        ///< The journey planned or under way; empty: none.
    int               m_pos = -1;     ///< Where on it the show is; -1: its first lab is still to come.
    int               m_since = Gap;  ///< Scenes shown since the last journey.
    int               m_count = 0;    ///< count()
    float             m_rate = 0.f;   ///< setRate()
    float             m_stay = 150.f; ///< setStay()
private:
    /** Not copyable (CGVR template: copy constructor and assignment are always declared). */
    LabJourney( const LabJourney & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    LabJourney &operator=( const LabJourney & ) = delete;
};

#endif // LABJOURNEY_H
