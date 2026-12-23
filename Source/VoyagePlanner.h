//---------------------------------------------------------------------------
//                              VoyagePlanner
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Space journeys: now and then three to five space scenes follow each other as one voyage of one ship.
 *
 *  The catalogue holds some eighty scenes with ships, and the scheduler rolled each of them on its own: a freighter
 *  casts off, and the next picture is a mandala.  A scene entry may now say where in a voyage it belongs and which
 *  ship it shows (attribute `voyage`, see add()):
 *
 *      depart   at the station: the ship at its berth, the dockside, the last beacon
 *      way      under way: past the camera, along the hull, on the bridge
 *      jump     the leap itself: a gate, or falling out of the jump
 *      far      the strange place at the other end: twin suns, a ring plane, a dark mass
 *
 *  When the last voyage is long enough ago, the scheduler's next rolls may become one -- often when the roll falls on
 *  such a scene, now and then otherwise (setRate()): the no-repeat memory lets each of these scenes come only once in
 *  many hours, too seldom to wait for.  The planner then writes a route of three to five scenes in that order for one
 *  ship, and the scheduler follows it.  The music keeps its say: it
 *  decides as always when the next scene comes, and a drop goes straight to the leap (leap()).
 *
 *  No GL and no clock here, so the self test (`Kaleidoscope.exe -q`) and the scene plan run (`--schedule`) exercise the
 *  same code as the show.
 *
 *  @author René Weller
 */

#ifndef VOYAGEPLANNER_H
#define VOYAGEPLANNER_H

#include <algorithm>
#include <cstddef>
#include <cstdlib>
#include <deque>
#include <functional>
#include <string>
#include <vector>

/** @class VoyagePlanner
 *
 * Which scenes make a voyage, the route under way, and how long ago the last one was.
 **/
class VoyagePlanner
{
public:
    /** The stages of a voyage, in the order they are travelled. */
    enum Stage
    {
        Depart = 0, ///< At the station.
        Way = 1,    ///< Under way.
        Jump = 2,   ///< The leap.
        Far = 3     ///< The strange place at the other end.
    };
    /** One scene of a route. */
    struct Leg
    {
        unsigned    entry = 0;      ///< The scene entry's index.
        int         stage = Depart; ///< Where in the voyage it belongs (Stage).
        float       at = 0.f;       ///< Progress at which the scene's event happens: a drop's cut enters there.
        std::string file;           ///< Its shader file name.
    };
    /** How well a scene fits now, for begin(). */
    enum Fit
    {
        No = 0,   ///< Not at all: banned, or shown a moment ago.
        Good = 1, ///< It was on some while ago.
        Fresh = 2 ///< Outside the scheduler's no-repeat memory.
    };

    static const int Gap = 6;      ///< Scenes between the end of one voyage and the start of the next, at least.
    static const int ShipRest = 4; ///< A ship travels again only after this many voyages of other ships.
    static const int Chance = 60;  ///< Percent of the rolls on a scene of a voyage that become one, once the gap is
                                   ///< over.

    /** Default construction, which the declared copy operations would otherwise suppress: no voyages. */
    VoyagePlanner() = default;

    /** Forgets every scene, the route and the ships travelled with. */
    void clear()
    {
        m_berths.clear();
        m_ships.clear();
        m_route.clear();
        m_rested.clear();
        m_pos = -1;
        m_since = 0;
        m_count = 0;
    }
    /**  Adds a scene entry.
     *
     * @param entry  Its index. (in)
     * @param tag    The attribute `voyage`: "stage:Ship", several separated by commas ("way:LinerEveningTide",
     *               "way:X,far:X").  The ship "*" stands for a scene that shows none and fits every voyage (a
     *               dockside, a cabin).  "jump@0.12:X" names the progress at which the scene's event happens. (in)
     * @param file   Its shader file name. (in)
     *
     * A part that names no stage is skipped.
     **/
    void add( unsigned entry, const std::string &tag, const std::string &file )
    {
        for ( size_t from = 0; from < tag.size(); )
        {
            size_t to = tag.find( ',', from );
            if ( to == std::string::npos )
                to = tag.size();
            const std::string part = tag.substr( from, to - from );
            from = to + 1;
            const size_t colon = part.find( ':' );
            if ( colon == std::string::npos || colon + 1 >= part.size() )
                continue;
            std::string  word = part.substr( 0, colon );
            const size_t at = word.find( '@' );
            Berth        b;
            b.leg.entry = entry;
            b.leg.file = file;
            if ( at != std::string::npos )
            {
                b.leg.at = static_cast<float>( std::atof( word.c_str() + at + 1 ) );
                word.resize( at );
            }
            static const char *Names[] = { "depart", "way", "jump", "far" };
            const auto         stage = std::find( std::begin( Names ), std::end( Names ), word );
            if ( stage == std::end( Names ) )
                continue;
            b.leg.stage = static_cast<int>( stage - std::begin( Names ) );
            b.ship = shipIndex( part.substr( colon + 1 ) );
            m_berths.push_back( b );
        }
    }
    /**  How often a voyage begins on its own.
     *
     * @param percent  Percent of the scheduler's rolls that become one once the gap is over; 0: no voyages at all. (in)
     **/
    void setRate( float percent ) { m_rate = percent > 0.f ? percent : 0.f; }
    /**  Whether a scene entry belongs to voyages at all.
     *
     * @param entry  Its index. (in)
     *
     * @return
     *   True if add() was called for it.
     **/
    bool knows( unsigned entry ) const
    {
        for ( const Berth &b : m_berths )
            if ( b.leg.entry == entry )
                return true;
        return false;
    }
    /**  Counts a scene that has come on screen, for the gap between voyages. */
    void noteShown()
    {
        if ( m_pos < 0 )
            ++m_since;
    }
    /**  The scheduler rolled scene @p rolled: perhaps a voyage begins here instead.
     *
     * @param rolled  The entry rolled. (in)
     * @param fit     How well an entry fits now (Fit). (in)
     * @param uni     A uniform random number 0..1, a new one with every call. (in)
     *
     * @return
     *   The entry of the first scene, or -1: no voyage (the last one is too recent, the dice said no, or no ship has a
     *   route that fits).
     *
     * The rolled scene's ship goes first, then the others in a random order; those without a jump of their own come
     * last.
     **/
    int begin( unsigned rolled, const std::function<int( unsigned )> &fit, const std::function<float()> &uni )
    {
        if ( m_berths.empty() || m_rate <= 0.f || m_since < Gap
             || uni() * 100.f >= ( knows( rolled ) ? static_cast<float>( Chance ) : m_rate ) )
            return -1;
        std::vector<int> order;
        for ( int s = 0; s < static_cast<int>( m_ships.size() ); ++s )
            order.push_back( s );
        for ( size_t i = order.size(); i > 1; --i )
            std::swap( order[i - 1], order[below( i, uni )] );
        for ( const Berth &b : m_berths )
            if ( b.leg.entry == rolled && b.ship >= 0 )
                order.insert( order.begin(), b.ship );
        std::stable_partition( order.begin(), order.end(),
                               [this]( int ship )
        {
            return std::any_of( m_berths.begin(), m_berths.end(), [ship]( const Berth &b )
            { return b.ship == ship && b.leg.stage == Jump; } );
        } );
        for ( const int ship : order )
        {
            if ( std::find( m_rested.begin(), m_rested.end(), ship ) != m_rested.end() )
                continue;
            std::vector<Leg> r = route( ship, fit, uni );
            if ( r.empty() )
                continue;
            m_route = std::move( r );
            m_ship = ship;
            m_pos = -1;
            return static_cast<int>( m_route.front().entry );
        }
        return -1;
    }
    /**  Follows the route: scene @p act is on screen for its solo.
     *
     * @param act  The entry on screen. (in)
     *
     * @return
     *   The entry to come after it, or -1 when no voyage is under way (any more): the last scene has come on screen, or
     *   @p act is no part of the route (a jump by hand, a drop's own scene before the voyage had begun).
     **/
    int follow( unsigned act )
    {
        if ( m_route.empty() )
            return -1;
        for ( int i = std::max( m_pos, 0 ); i < static_cast<int>( m_route.size() ); ++i )
        {
            if ( m_route[i].entry != act )
                continue;
            if ( m_pos < 0 )
                ++m_count;
            m_pos = i;
            if ( i + 1 < static_cast<int>( m_route.size() ) )
                return static_cast<int>( m_route[i + 1].entry );
            break;
        }
        // Over: the last scene is on, or the show went somewhere else.
        if ( m_pos >= 0 )
        {
            m_rested.push_back( m_ship );
            while ( static_cast<int>( m_rested.size() ) > ShipRest )
                m_rested.pop_front();
            m_since = 0;
        }
        m_route.clear();
        m_pos = -1;
        return -1;
    }
    /**  Whether a voyage is under way: its first scene has come on screen, and its last has not.
     *
     * @return
     *   True between the two.
     **/
    bool underWay() const { return m_pos >= 0; }
    /**  Whether an entry is a scene still to come of the route (also of one that has not begun).
     *
     * @param entry  The entry. (in)
     *
     * @return
     *   True if it is.
     **/
    bool ahead( unsigned entry ) const
    {
        for ( size_t i = static_cast<size_t>( m_pos + 1 ); i < m_route.size(); ++i )
            if ( m_route[i].entry == entry )
                return true;
        return false;
    }
    /**  The scene a drop goes to: the leap, or the strange place when the route has no jump.
     *
     * @return
     *   Its entry, or -1: no voyage under way, or the leap is behind.
     **/
    int leap() const
    {
        if ( m_pos < 0 || m_route[m_pos].stage >= Jump )
            return -1;
        for ( size_t i = static_cast<size_t>( m_pos + 1 ); i < m_route.size(); ++i )
            if ( m_route[i].stage >= Jump )
                return static_cast<int>( m_route[i].entry );
        return -1;
    }
    /**  The progress at which a scene of the route has its event.
     *
     * @param entry  The scene's entry. (in)
     *
     * @return
     *   0..1; 0 when it names none, or is no part of the route.
     **/
    float eventAt( unsigned entry ) const
    {
        for ( const Leg &l : m_route )
            if ( l.entry == entry )
                return l.at;
        return 0.f;
    }
    /**  Voyages begun so far (their first scene came on screen).
     *
     * @return
     *   The count since clear().
     **/
    int count() const { return m_count; }
    /**  The route as text, for the log and the scene plan.
     *
     * @return
     *   "Ship: a.frag > b.frag > ..."; empty without a route.
     **/
    std::string text() const
    {
        if ( m_route.empty() )
            return std::string();
        std::string t = m_ships[m_ship] + ":";
        for ( size_t i = 0; i < m_route.size(); ++i )
            t += ( i ? " > " : " " ) + m_route[i].file;
        return t;
    }

private:
    /** A scene entry with its place in a voyage. */
    struct Berth
    {
        Leg leg;       ///< The scene.
        int ship = -1; ///< Index into m_ships; -1: fits every ship.
    };

    /**  A ship's index, added when it is new.
     *
     * @param name  Its name; "*" is no ship. (in)
     *
     * @return
     *   The index, or -1 for "*".
     **/
    int shipIndex( const std::string &name )
    {
        if ( name == "*" )
            return -1;
        const auto it = std::find( m_ships.begin(), m_ships.end(), name );
        if ( it != m_ships.end() )
            return static_cast<int>( it - m_ships.begin() );
        m_ships.push_back( name );
        return static_cast<int>( m_ships.size() ) - 1;
    }
    /**  A random index.
     *
     * @param n    How many there are, at least 1. (in)
     * @param uni  A uniform random number 0..1. (in)
     *
     * @return
     *   0..n-1.
     **/
    static size_t below( size_t n, const std::function<float()> &uni )
    {
        return std::min( static_cast<size_t>( uni() * static_cast<float>( n ) ), n - 1 );
    }
    /**  Picks a scene for one stage of a ship's route and appends it.
     *
     * @param r      The route so far. (inout)
     * @param stage  The stage wanted. (in)
     * @param ship   The ship. (in)
     * @param any    A scene that shows no ship will do as well. (in)
     * @param fit    How well an entry fits now. (in)
     * @param uni    A uniform random number 0..1. (in)
     *
     * @return
     *   True if there was one: never a shader file twice in a route, and one outside the no-repeat memory if possible.
     **/
    bool append( std::vector<Leg> &r, int stage, int ship, bool any, const std::function<int( unsigned )> &fit,
                 const std::function<float()> &uni ) const
    {
        std::vector<const Berth *> best;
        int                        top = No;
        for ( const Berth &b : m_berths )
        {
            if ( b.leg.stage != stage || ( any ? b.ship >= 0 : b.ship != ship ) )
                continue;
            if ( std::any_of( r.begin(), r.end(), [&b]( const Leg &l )
            { return l.file == b.leg.file; } ) )
                continue;
            const int f = fit( b.leg.entry );
            if ( f == No || f < top )
                continue;
            if ( f > top )
                best.clear();
            top = f;
            best.push_back( &b );
        }
        if ( best.empty() )
            return false;
        r.push_back( best[below( best.size(), uni )]->leg );
        return true;
    }
    /**  Writes a route for a ship.
     *
     * @param ship  The ship. (in)
     * @param fit   How well an entry fits now. (in)
     * @param uni   A uniform random number 0..1. (in)
     *
     * @return
     *   Three to five scenes in the stages' order, or an empty route when the ship has too few that fit: at least
     *   three scenes, all but one of them (of five: all but two) showing the ship, one before the leap and one at the
     *   other end.
     **/
    std::vector<Leg> route( int ship, const std::function<int( unsigned )> &fit,
                            const std::function<float()> &uni ) const
    {
        const float      size = uni();
        const int        want = size < 0.2f ? 3 : ( size < 0.6f ? 4 : 5 );
        int              strangers = want == 5 ? 2 : 1; // scenes without the ship
        std::vector<Leg> r;
        // One scene of a stage: the ship's own, or now and then (or in need) one that shows no ship.
        const auto one = [&]( int stage )
        {
            const bool first = strangers > 0 && stage < Jump && uni() < 0.35f;
            if ( first && append( r, stage, ship, true, fit, uni ) )
                --strangers;
            else if ( append( r, stage, ship, false, fit, uni ) )
                return true;
            else if ( strangers > 0 && !first && append( r, stage, ship, true, fit, uni ) )
                --strangers;
            else
                return false;
            return true;
        };
        const bool out = ( want > 3 || uni() < 0.5f ) && one( Depart );
        if ( ( want > 3 || !out ) && !one( Way ) && !out )
            return {};
        const bool twice = want == 5 && uni() < 0.6f && one( Way );
        const bool jumped = one( Jump );
        if ( !one( Far ) )
            return {};
        if ( ( want == 5 && !twice ) || !jumped )
            one( Far );
        if ( r.size() < 3 )
            return {};
        int own = 0;
        for ( const Leg &l : r )
            for ( const Berth &b : m_berths )
                if ( b.leg.entry == l.entry && b.leg.stage == l.stage && b.ship == ship )
                {
                    ++own;
                    break;
                }
        return own >= static_cast<int>( r.size() ) - ( r.size() >= 5 ? 2 : 1 ) ? r : std::vector<Leg>();
    }

    std::vector<Berth>       m_berths;     ///< Every scene of every stage.
    std::vector<std::string> m_ships;      ///< The ships by name.
    std::vector<Leg>         m_route;      ///< The route; empty: none.
    std::deque<int>          m_rested;     ///< The ships of the last voyages, oldest first.
    int                      m_ship = 0;   ///< The route's ship.
    int                      m_pos = -1;   ///< The scene of the route on screen; -1: not begun, or none.
    int                      m_since = 0;  ///< Scenes shown since the last voyage.
    int                      m_count = 0;  ///< Voyages begun.
    float                    m_rate = 5.f; ///< Percent of the rolls that become a voyage (setRate()).
private:
    /** Not copyable (CGVR template: copy constructor and assignment are always declared). */
    VoyagePlanner( const VoyagePlanner & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    VoyagePlanner &operator=( const VoyagePlanner & ) = delete;
};

#endif
