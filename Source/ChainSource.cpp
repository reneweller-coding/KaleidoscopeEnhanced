//---------------------------------------------------------------------------
//                              ChainSource
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The chain laboratories of EffectShader: what a lab's shader file says about its classes, the tables of
 *  the poor worlds and chains, the viewer's taste and memory of the classes.
 *
 *  @author René Weller
 */

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <map>
#include <mutex>
#include <sstream>
#include <string>
#include <vector>

#include "ChainWalk.h"
#include "EffectShader.h"
#include "LongRunVariety.h"
#include "textfile.h"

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

bool sourceHasWalk( const std::string &path )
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
