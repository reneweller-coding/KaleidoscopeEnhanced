//---------------------------------------------------------------------------
//                              ChainSource
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  What a chain laboratory's files say about it, and the tables of the poor worlds and chains; see ChainSource.h.
 *
 *  @author René Weller
 */

#include "ChainSource.h"

#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <map>
#include <memory>
#include <mutex>
#include <sstream>

#include <QtCore/QDir>
#include <QtCore/QSet>

#include "PlatformQt.h"
#include "textfile.h"

bool ChainSource::M_ChainRunner = false;

namespace
{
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
bool chainPassHas( const std::string &file )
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

/**  The name of a scene: its file without folder and ending.
 *
 * @param file  The entry's fragment file. (in)
 *
 * @return
 *   E.g. "ChainLab2D".
 **/
std::string sceneName( const std::string &file )
{
    const size_t      a = file.find_last_of( "\\/" );
    const std::string base = file.substr( a == std::string::npos ? 0 : a + 1 );
    return base.substr( 0, base.rfind( ".frag" ) );
}

/**  The parts of a list "a|b|c".
 *
 * @param list  It. (in)
 *
 * @return
 *   At least one part, which may be empty.
 **/
std::vector<std::string> split( const std::string &list )
{
    std::vector<std::string> parts;
    for ( size_t a = 0; a <= list.size(); )
    {
        const size_t b = std::min( list.find( '|', a ), list.size() );
        parts.push_back( list.substr( a, b - a ) );
        a = b + 1;
    }
    return parts;
}

/**  The numbers of a list "4|17|3".
 *
 * @param list  It. (in)
 *
 * @return
 *   They; empty parts left out.
 **/
std::vector<int> numbers( const std::string &list )
{
    std::vector<int> n;
    for ( const std::string &p : split( list ) )
        if ( !p.empty() )
            n.push_back( atoi( p.c_str() ) );
    return n;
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
std::vector<int> returnedValues( const std::string &text, const char *fn )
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

/**  Whether a shader text declares the walk host: "uniform float walkHost", with any spaces between the words (the
 * layout may align a run of declarations).
 *
 * @param t  The shader text. (in)
 *
 * @return
 *   True if the declaration is there.
 **/
bool declaresWalkHost( const std::string &t )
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
const std::vector<float> &worldPoornessTable( bool slice )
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

/**  The flat labs' chain terms (Engine/chain2d_classes.tsv), read once.
 *
 * @return
 *   Per stage A..D (index 0..3) the terms of each class position, mush and blur interleaved, and at index 4 the two
 *   intercepts; empty without the table.
 **/
const std::vector<std::vector<float>> &chainTermTable()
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
} // namespace

std::string ChainSource::passesFile( const std::string &file )
{
    const std::string name = "Final_" + sceneName( file ) + ".frag";
    if ( !M_ChainRunner || getenv( "KALEIDO_NO_CHAINPASS" ) || !chainPassHas( name ) )
        return std::string();
    return "..\\Engine\\ChainPass\\" + name;
}

const ChainSource &ChainSource::of( const std::string &file, const std::string &passes )
{
    static std::map<std::string, std::unique_ptr<const ChainSource>> read;
    std::unique_ptr<const ChainSource>                              &s = read[file + "|" + passes];
    if ( !s )
        s.reset( new ChainSource( file, passes ) );
    return *s;
}

ChainSource::ChainSource( const std::string &file, const std::string &passes )
    : m_file( file ),
      m_passes( !passes.empty() ),
      m_slice( file.find( "ChainSlice3D" ) != std::string::npos )
{
    const std::string  text = textFileRead( file.c_str() );
    std::istringstream lines( text );
    for ( std::string line; std::getline( lines, line ); )
    {
        if ( !line.empty() && line.back() == '\r' )
            line.pop_back();
        parseLine( line );
    }
    // "int permCode( int i ) { if ( i == 0 ) return 228; ... }": the 24 stage orders
    m_orders = returnedValues( text, "permCode" );
    m_walks = declaresWalkHost( text ) && text.find( "// @chainclasses " ) != std::string::npos;
    if ( !m_passes )
        return;
    const std::string final = textFileRead( passes.c_str() );
    if ( const size_t b = final.find( "// @chainbake " ); b != std::string::npos )
        m_bake = atoi( final.c_str() + b + 14 );
    if ( final.find( "// @chain3d" ) != std::string::npos )
        m_geometry = textFileRead( ( "..\\Engine\\ChainPass\\Geom_" + sceneName( file ) + ".frag" ).c_str() );
    m_is3D = !m_geometry.empty();
}

void ChainSource::parseLine( const std::string &line )
{
    // frozen likes: "const float chainAP = 0.4752;"
    static const std::string Const = "const float ", Mark = "// @chain";
    if ( line.compare( 0, Const.size(), Const ) == 0 )
    {
        const size_t eq = line.find( '=' );
        std::string  name = line.substr( Const.size(), eq == std::string::npos ? eq : eq - Const.size() );
        while ( !name.empty() && name.back() == ' ' )
            name.pop_back();
        for ( int s = 0; s < WalkN && eq != std::string::npos; ++s )
            if ( name == kWalkKnob[s] )
            {
                m_stage[s].frozen = static_cast<float>( atof( line.c_str() + eq + 1 ) );
                m_stage[s].isFrozen = true;
            }
        return;
    }
    if ( line.compare( 0, Mark.size(), Mark ) != 0 )
        return;
    // "// @chainWHAT KNOB LIST": the list may be empty
    const size_t      a = line.find( ' ', Mark.size() );
    const std::string what = line.substr( Mark.size(), a == std::string::npos ? a : a - Mark.size() );
    const std::string rest = a == std::string::npos ? std::string() : line.substr( a + 1 );
    const size_t      sp = rest.find( ' ' );
    const std::string knob = rest.substr( 0, sp );
    const std::string list = sp == std::string::npos ? std::string() : rest.substr( sp + 1 );
    m_lab = m_lab || ( what == "classes" && sp != std::string::npos );
    for ( int s = 0; s < WalkN; ++s )
    {
        if ( knob != kWalkKnob[s] )
            continue;
        if ( what == "classes" && sp != std::string::npos )
            m_stage[s].classes = split( list );
        else if ( what == "ord" ) // position -> branch
            m_stage[s].branches = numbers( list );
        else if ( what == "opening" ) // the classes streaming into an opening (flat labs only)
            m_stage[s].opening = numbers( list );
        else if ( what == "ss" ) // the classes that sparkle most
            m_stage[s].sparkle = numbers( list );
        else if ( what == "turn" ) // what the classes do beyond the photo (beyond())
            m_stage[s].turn = numbers( list );
        else if ( what == "mirror" )
            m_stage[s].mirror = numbers( list );
        else if ( what == "near" )
            m_stage[s].nearby = numbers( list );
        else if ( what == "pos" ) // where a lab with fewer classes finds them in the flat labs' table
            m_stage[s].flatPos = numbers( list );
        else if ( what == "groups" && s == PieceStage ) // the sizes of the piece stage's class groups
            m_pieceGroups = numbers( list );
        else if ( what == "plain" ) // the classes that carry no world of their own
            m_stage[s].plain = numbers( list );
    }
}

bool ChainSource::hasBranches() const
{
    return std::any_of( std::begin( m_stage ), std::end( m_stage ),
                        []( const StageS &s )
    { return !s.branches.empty(); } );
}

bool ChainSource::hasChain() const
{
    return std::none_of( m_stage, m_stage + 4, []( const StageS &s )
    { return s.branches.empty(); } );
}

const std::string &ChainSource::className( int s, float x ) const
{
    static const std::string None;
    return count( s ) > 0 ? m_stage[s].classes[static_cast<size_t>( at( s, x ) )] : None;
}

bool ChainSource::isPlain( int s, float x ) const
{
    const std::vector<int> &p = m_stage[s].plain;
    return count( s ) > 0 && std::find( p.begin(), p.end(), at( s, x ) ) != p.end();
}

bool ChainSource::opensAt( int s, float x ) const
{
    const std::vector<int> &o = m_stage[s].opening;
    return count( s ) > 0 && std::find( o.begin(), o.end(), at( s, x ) ) != o.end();
}

unsigned ChainSource::beyond( int s, int k ) const
{
    const StageS &st = m_stage[s];
    const auto    has = [k]( const std::vector<int> &l )
    { return std::find( l.begin(), l.end(), k ) != l.end(); };
    return ( has( st.turn ) ? TURNS : 0u ) | ( has( st.mirror ) ? MIRRORED : 0u ) | ( has( st.nearby ) ? NEAR_BY : 0u );
}

float ChainSource::closedClass( int s, float x ) const
{
    const int cnt = count( s );
    if ( cnt == 0 )
        return x;
    const int   k = at( s, x );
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

bool ChainSource::sparkles( const ChainWalk &w ) const
{
    for ( int s = 0; s < 4; ++s )
    {
        const std::vector<int> &most = m_stage[s].sparkle;
        if ( most.empty() || count( s ) == 0 )
            continue;
        const auto has = [&]( float x )
        { return std::find( most.begin(), most.end(), at( s, x ) ) != most.end(); };
        const auto on = [&]( const ChainWorld &c )
        { return has( c.x0[s] ) || ( c.fading[s] && has( c.x1[s] ) ); };
        if ( on( w ) || ( w.phase != 0 && on( w.old ) ) )
            return true;
    }
    return false;
}

float ChainSource::worldPoorness( const float *x ) const
{
    static const bool Off = getenv( "KALEIDO_NO_WORLD_FILTER" ) != nullptr;
    if ( Off || ( !m_slice && m_file.find( "ChainLab3D" ) == std::string::npos ) )
        return 0.f;
    const std::vector<float> &t = worldPoornessTable( m_slice );
    if ( t.empty() )
        return 0.f;
    if ( count( 5 ) != 20 || count( 6 ) != 22 || count( 7 ) != 22 )
        return 0.f; // the lab's class lists changed: the table no longer matches them
    return t[static_cast<size_t>( ( at( 5, x[5] ) * 22 + at( 6, x[6] ) ) * 22 + at( 7, x[7] ) )];
}

float ChainSource::chainPoorness( const float *x ) const
{
    static const bool Off = getenv( "KALEIDO_NO_CHAIN_FILTER" ) != nullptr;
    if ( Off
         || ( m_file.find( "ChainLab2D" ) == std::string::npos && m_file.find( "FxChain" ) == std::string::npos ) )
        return 0.f;
    const std::vector<std::vector<float>> &t = chainTermTable();
    if ( t.empty() )
        return 0.f;
    float mush = t[4][0], blur = t[4][1];
    for ( int s = 0; s < 4; ++s )
    {
        const std::vector<int> &pos = m_stage[s].flatPos; // FxChain has some of the classes only
        const int               n = static_cast<int>( t[s].size() ) / 2;
        if ( count( s ) != ( pos.empty() ? n : static_cast<int>( pos.size() ) ) )
            return 0.f; // the lab's class lists changed: the table no longer matches them
        const int k = at( s, x[s] ), p = pos.empty() ? k : pos[static_cast<size_t>( k )];
        if ( p >= n )
            return 0.f;
        mush += t[s][2 * p];
        blur += t[s][2 * p + 1];
    }
    return mush > blur ? mush : blur;
}
