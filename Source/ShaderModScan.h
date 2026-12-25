//---------------------------------------------------------------------------
//                              ShaderModScan
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Which knobs and which constants of a fragment shader may be modulated without a jump (02.12.2026, the modulation
 *  of docs/engine-internals.md (74)).
 *
 *  A value moved smoothly gives a smooth picture only where the shader is smooth in it.  It is not, wherever the
 *  value reaches -- through variables, function parameters, return values and globals -- a step (floor, int(), step,
 *  sign, an array index), a comparison (a branch, a loop bound, a ternary's condition), or a product with a clock that
 *  grows without bound (sceneTime x speed: a small change of the speed moves the phase by minutes' worth).  The scan
 *  follows every value through the source and sorts it:
 *
 *    CONT     reaches none of these: free to move
 *    DISC     reaches a step or a comparison
 *    TIME     is multiplied (or divided, or taken modulo) with a growing clock
 *    UNUSED   reaches nothing that is read
 *
 *  For the constants it also picks the few worth moving: float literals in a scene's own functions (not in the
 *  shared hashing, noise, colour and photo helpers, not epsilons, not the structural 0, 0.5, 1, 2 and the pi family,
 *  not in const declarations or global initialisers), ranked by whether they scale or bend space (a factor of, or an
 *  argument beside, a coordinate that comes from gl_FragCoord).  rewrite() turns the chosen ones into
 *  `(c*(1.0+kmodC_[i]))`: at kmodC_ 0 the shader draws what it drew.
 *
 *  A lexer and a token-level analysis, not a GLSL compiler: it errs towards "not free" (a name taints by scope, a
 *  function's parameter by any tainted call, a call's result by any tainted argument).  Kept Qt- and GL-free so
 *  `Kaleidoscope.exe -q` tests it with snippets.
 *
 *  @author René Weller
 */

#pragma once

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdlib>
#include <map>
#include <set>
#include <string>
#include <vector>

namespace modscan
{

/** What a value may do. */
enum class ClassE
{
    CONT = 0, ///< free to move
    DISC,     ///< reaches a step or a comparison
    TIME,     ///< multiplied with a growing clock
    UNUSED    ///< reaches nothing
};

/**  A class as a word (logs, the scan's table).
 *
 * @param c  The class. (in)
 *
 * @return
 *   "cont", "disc", "time" or "unused".
 **/
inline const char *className( ClassE c )
{
    return c == ClassE::CONT ? "cont" : c == ClassE::DISC ? "disc"
                                    : c == ClassE::TIME   ? "time"
                                                          : "unused";
}

/** One token of the source. */
struct Tok
{
    /** The token kinds. */
    enum KindE
    {
        IDENT,                   ///< a name
        NUMBER,                  ///< a literal
        PUNCT                    ///< an operator or bracket
    } kind = PUNCT;              ///< What it is.
    std::string s;               ///< Its text.
    size_t      pos = 0;         ///< Byte offset in the source.
    bool        isFloat = false; ///< NUMBER only: a float literal (a '.' or an exponent), not an int.
    int         depth = 0; ///< Nesting of ( and [ around it (braces not counted; a bracket has its outside depth).
    int         func = -1;       ///< Index of the function whose body holds it, -1 outside every body.
    int         stmt = -1;       ///< Index of its statement, -1 outside every body.
    int         var = -1;        ///< A variable read or written here: its scope-qualified id; -1 for anything else.
    int         call = -1;       ///< A call of a function of this source: its index; -1 otherwise.
};

/** A function definition. */
struct Func
{
    std::string              name;     ///< Its name.
    std::vector<std::string> params;   ///< Parameter names in order.
    std::vector<int>         paramVar; ///< Their variable ids.
    std::vector<bool>        outs;     ///< Per parameter: out or inout.
    size_t                   b0 = 0;   ///< First token of the body (after '{').
    size_t                   b1 = 0;   ///< Its closing '}'.
};

/** A float literal the scan may let move. */
struct Literal
{
    size_t      tok = 0;              ///< Token index.
    double      value = 0.0;          ///< Its value.
    ClassE      cls = ClassE::UNUSED; ///< What it may do.
    float       score = 0.f;          ///< 3 scales space, 2 sits beside a coordinate, 1 anything else (+0.25 in main).
    int         slot = 0;             ///< Its slot (pickLiterals()): the same number has the same one, 0 the best.
    std::string where;                ///< The function it is in.
};

/** The analysed source. */
class Scan
{
public:
    /**  Lexes and structures a fragment shader, and spreads the clocks and the fragment coordinate.
     *
     * @param src  The GLSL source. (in)
     **/
    explicit Scan( const std::string &src )
        : m_src( src )
    {
        lex();
        structure();
        computeReach();
        m_time = taintFromNames( { "sceneTime", "time", "iTime", "audioAdvance", "sceneAdvance", "audioHarmAdvance",
                                   "audioPhase", "audioRotPhase", "audioChromaHue", "audioSectionAge" },
                                 true );
        std::vector<std::string> spatial = { "gl_FragCoord" };
        for ( const std::string &v : m_inputs )
            spatial.push_back( v );
        m_space = taintFromNames( spatial, false, true );
        m_spaceS = taintFromNames( spatial, false, true, true );
        m_angle = blank();
        m_angle.bounded = true; // a sine of the angle is no angle any more
        m_angle.angle = true;
        spreadAll( m_angle, false );
    }

    /**  What a knob (a uniform of the shader) may do.
     *
     * @param name  The uniform's name. (in)
     *
     * @return
     *   Its class; UNUSED for a name the shader does not read.
     **/
    ClassE classifyName( const std::string &name ) const
    {
        return classify( taintFromNames( { name } ), size_t( -1 ) );
    }
    /**  Why a knob is not free: the statement of the use that decided it (the scan's table, a failing test).
     *
     * @param name  The uniform's name. (in)
     *
     * @return
     *   "disc: <statement>" or "time: <statement>", or "" for a free or unused knob.
     **/
    std::string explainName( const std::string &name ) const
    {
        std::string why;
        classify( taintFromNames( { name } ), size_t( -1 ), &why );
        return why;
    }
    /**  Where a value is a factor of a growing clock, whatever else it reaches: every such statement.
     *
     * classifyName() answers DISC at the first step or comparison -- and nearly every knob is compared once
     * (`float s = ( k > 0.0 ) ? k : 1.0`).  A value that the music moves must not multiply a clock either way: the
     * presets bind knobs to formulas with the swell in them, and CyberRibbonHighway's twist times the distance flown
     * turned the whole bundle with every change of the swell (04.12.2026; Tools/check_knob_clock.py asks this for
     * every such knob and every audio uniform of every stage).
     *
     * @param name   The name: a uniform of the stage (a knob, an audio value). (in)
     * @param local  Only what surely carries the value (true: fewer findings through shared helpers). (in)
     *
     * @return
     *   "<function>: <statement>" per statement with such a use, the first factor in it in square brackets; empty
     *   if there is none.
     **/
    std::vector<std::string> clockUses( const std::string &name, bool local = true ) const
    {
        const Taint              t = taintFromNames( { name }, false, local );
        std::vector<std::string> out;
        int                      last = -1;
        for ( size_t i = 0; i < m_tok.size(); ++i )
        {
            if ( m_tok[i].stmt < 0 )
                continue;
            const bool isCall = m_tok[i].call >= 0 && i + 1 < m_tok.size() && m_tok[i + 1].s == "(";
            if ( isCall ? !callTainted( t, i ) : !tokenTainted( t, i ) )
                continue;
            // written, not read: an assignment's target or a declared name
            if ( m_tok[i].var >= 0 && i + 1 < m_tok.size()
                 && ( m_tok[i + 1].s == "="
                      || ( i > 0 && m_tok[i - 1].kind == Tok::IDENT && isType( m_tok[i - 1].s ) ) ) )
                continue;
            if ( m_tok[i].stmt == last || !inProductWith( i, m_time, t ) )
                continue;
            last = m_tok[i].stmt;
            const Stmt &st = m_stmt[static_cast<size_t>( m_tok[i].stmt )];
            std::string s = m_func[static_cast<size_t>( st.func )].name + ": ";
            for ( size_t q = st.a; q < st.b && q < st.a + 60; ++q )
                s += ( q == i ? "[" : "" ) + m_tok[q].s + ( q == i ? "]" : "" ) + " ";
            out.push_back( s );
        }
        return out;
    }
    /**  Why a literal is not free (see explainName()).
     *
     * @param tok  The literal's token index. (in)
     *
     * @return
     *   The deciding use, or "".
     **/
    std::string explainLiteral( size_t tok ) const
    {
        std::string why;
        classify( taintFromLiteral( tok ), tok, &why );
        return why;
    }

    /**  Every float literal candidate, judged, in source order (the tests, the scan's table).
     *
     * @return
     *   The candidates; literals that are never candidates (helpers, epsilons, structural values, const contexts)
     *   are left out.
     **/
    std::vector<Literal> literals() const
    {
        std::vector<Literal> out;
        for ( size_t i : candidates() )
            out.push_back( judge( i ) );
        return out;
    }

    /**  The numbers worth moving, at most @p n (and at most two per statement), with every place where they stand.
     *
     * A formula written twice -- the picture before a boundary and after it -- holds the same numbers twice, and has to
     * move as one: so a number has one slot, and all its candidates move with it.  A number that also stands where
     * nothing may move (a comparison, a speed) stays: the two uses may belong together.
     *
     * Judging a literal follows it through the whole source; in a shader with a big library that is costly, so the
     * candidates are first ranked cheaply (a statement that differs from pixel to pixel first, main() first) and only
     * the first @p evalMax of them are judged, and those with a number that was chosen.
     *
     * @param n        How many numbers. (in)
     * @param evalMax  How many candidates are judged at most in the choice. (in)
     *
     * @return
     *   The literals of the chosen numbers (class CONT; the best of each number moves space), in source order; their
     *   slots count from the best number.
     **/
    std::vector<Literal> pickLiterals( size_t n, size_t evalMax = 60 ) const
    {
        std::vector<size_t> cand = candidates();
        std::vector<float>  pre( m_tok.size(), 0.f );
        for ( size_t i : cand )
        {
            const Stmt &st = m_stmt[static_cast<size_t>( m_tok[i].stmt )];
            pre[i] = ( rangeTainted( m_space, st.a, st.b ) ? 2.f : 0.f )
                     + ( m_func[static_cast<size_t>( m_tok[i].func )].name == "main" ? 0.5f : 0.f );
        }
        std::stable_sort( cand.begin(), cand.end(), [&]( size_t x, size_t y )
        { return pre[x] > pre[y]; } );
        std::vector<Literal>      ok;
        std::map<size_t, Literal> judged;
        for ( size_t k = 0; k < cand.size() && k < evalMax; ++k )
        {
            const Literal l = judge( cand[k] );
            judged[cand[k]] = l;
            if ( l.cls == ClassE::CONT && l.score > 1.f )
                ok.push_back( l );
        }
        std::stable_sort( ok.begin(), ok.end(), []( const Literal &x, const Literal &y )
        { return x.score > y.score; } );
        std::vector<Literal> out;
        std::map<int, int>   perStmt;
        std::set<double>     seen;
        int                  n_slots = 0; // (`slots` is a macro of Qt's)
        for ( const Literal &l : ok )
        {
            if ( n_slots >= static_cast<int>( n ) )
                break;
            int &c = perStmt[m_tok[l.tok].stmt];
            if ( c >= 2 || !seen.insert( l.value ).second )
                continue;
            // every other place where the number stands
            std::vector<Literal> same;
            bool                 free = true;
            for ( size_t i : cand )
            {
                if ( !free || atof( m_tok[i].s.c_str() ) != l.value )
                    continue;
                const auto at = judged.find( i );
                same.push_back( at != judged.end() ? at->second : judge( i ) );
                same.back().slot = n_slots;
                free = same.back().cls == ClassE::CONT || same.back().cls == ClassE::UNUSED;
            }
            if ( !free )
                continue;
            ++c;
            ++n_slots;
            out.insert( out.end(), same.begin(), same.end() );
        }
        std::sort( out.begin(), out.end(), []( const Literal &x, const Literal &y )
        { return x.tok < y.tok; } );
        return out;
    }

    /**  Every number that can be measured (PlaceProbe.h): the candidates of whatever class, one slot a number, but for
     * the numbers a clock is multiplied with somewhere.
     *
     * @param n  How many numbers at most. (in)
     *
     * @return
     *   Their literals in source order; the numbers the scan thinks most of have the lowest slots.
     **/
    std::vector<Literal> allNumbers( size_t n ) const
    {
        std::map<double, std::vector<Literal>> by;
        std::set<double>                       out_of_it;
        for ( size_t i : candidates() )
        {
            const Literal l = judge( i );
            by[l.value].push_back( l );
            if ( l.cls == ClassE::TIME || ( l.cls == ClassE::DISC && clocked( i ) ) )
                out_of_it.insert( l.value );
        }
        std::vector<std::pair<float, double>> order;
        for ( const auto &kv : by )
        {
            float best = 0.f;
            for ( const Literal &l : kv.second )
                best = std::max( best, l.score );
            if ( !out_of_it.count( kv.first ) )
                order.push_back( { -best, kv.first } );
        }
        std::sort( order.begin(), order.end() );
        std::vector<Literal> out;
        for ( size_t k = 0; k < order.size() && k < n; ++k )
            for ( Literal l : by[order[k].second] )
            {
                l.slot = static_cast<int>( k );
                out.push_back( l );
            }
        std::sort( out.begin(), out.end(), []( const Literal &x, const Literal &y )
        { return x.tok < y.tok; } );
        return out;
    }

    /**  The places of given numbers: every candidate that holds one of them.
     *
     * @param values  The numbers; the first has slot 0. (in)
     *
     * @return
     *   The literals in source order, without class or score.
     **/
    std::vector<Literal> numbers( const std::vector<double> &values ) const
    {
        std::vector<Literal> out;
        for ( size_t i : candidates() )
        {
            const auto at = std::find( values.begin(), values.end(), atof( m_tok[i].s.c_str() ) );
            if ( at == values.end() )
                continue;
            Literal l;
            l.tok = i;
            l.value = *at;
            l.where = m_func[static_cast<size_t>( m_tok[i].func )].name;
            l.slot = static_cast<int>( at - values.begin() );
            out.push_back( l );
        }
        return out;
    }

    /**  How many slots the literals have.
     *
     * @param lits  From pickLiterals(). (in)
     *
     * @return
     *   The number of different numbers among them.
     **/
    static int slotsOf( const std::vector<Literal> &lits )
    {
        int n = 0;
        for ( const Literal &l : lits )
            n = std::max( n, l.slot + 1 );
        return n;
    }

    /**  The source with the given literals turned into slots of `uniform float kmodC_[n]`.
     *
     * @param lits  The literals (from pickLiterals()), in source order. (in)
     *
     * @return
     *   The rewritten source: the uniform declared after the version line, each literal c of slot i as
     *   (c*(1.0+kmodC_[i])).  The source unchanged when @p lits is empty.
     **/
    std::string rewrite( const std::vector<Literal> &lits ) const
    {
        if ( lits.empty() )
            return m_src;
        std::string out;
        size_t      at = 0;
        for ( size_t k = 0; k < lits.size(); ++k )
        {
            const Tok &t = m_tok[lits[k].tok];
            out.append( m_src, at, t.pos - at );
            out += "(" + t.s + "*(1.0+kmodC_[" + std::to_string( lits[k].slot ) + "]))";
            at = t.pos + t.s.size();
        }
        out.append( m_src, at, std::string::npos );
        const std::string decl = "uniform float kmodC_[" + std::to_string( slotsOf( lits ) )
                                 + "]; // the moving constants (ShaderModScan.h)\n";
        const size_t      v = out.find( "#version" );
        const size_t      eol = v == std::string::npos ? std::string::npos : out.find( '\n', v );
        if ( eol == std::string::npos )
            return decl + out;
        return out.insert( eol + 1, decl );
    }

    /**  The tokens (tests).
     *
     * @return
     *   The token list.
     **/
    const std::vector<Tok> &tokens() const { return m_tok; }

private:
    /** A taint: the variables and the function results a value reaches, plus the literal it started from. */
    struct Taint
    {
        std::vector<char> var;                ///< Per variable id: reached.
        std::vector<char> retNP; ///< Per function: its result is reached without entering through its parameters.
        size_t            lit = size_t( -1 ); ///< The literal token it started from (-1: from names).
        bool bounded = false; ///< A clock's taint: it does not pass through a bounded call (sin, fract, clamp ...).
        bool stepped = false; ///< The coordinate's taint that stops at a step (floor, int ...): a cell's number.
        bool angle = false;   ///< Seeded by every atan() call: an angle, up to the periodic call that takes it.
    };
    /** An assignment (or initialisation) inside a statement. */
    struct Assign
    {
        int    target = -1; ///< The variable written.
        size_t r0 = 0;      ///< First token of the right side.
        size_t r1 = 0;      ///< One past its last token.
    };
    /** A call of a function of this source inside a statement. */
    struct Call
    {
        int                                    func = -1; ///< The function.
        std::vector<std::pair<size_t, size_t>> args;      ///< Token ranges of the arguments.
    };
    /** A statement inside a body. */
    struct Stmt
    {
        size_t              a = 0;       ///< First token.
        size_t              b = 0;       ///< One past the last token.
        int                 func = -1;   ///< The function it is in.
        bool                ret = false; ///< A return statement.
        std::vector<Assign> assigns;     ///< Its assignments.
        std::vector<Call>   calls;       ///< Its calls of this source's functions.
    };

    std::string                                         m_src;         ///< The source.
    std::vector<Tok>                                    m_tok;         ///< Its tokens.
    std::vector<Func>                                   m_func;        ///< Its functions.
    std::vector<Stmt>                                   m_stmt;        ///< Its statements (in bodies).
    std::vector<char>                                   m_stmtConst;   ///< Per statement: a const declaration.
    std::vector<std::string>                            m_inputs;      ///< `in` variables at file scope.
    std::set<std::string>                               m_structs;     ///< Struct names.
    std::map<std::string, int> m_funcIdx; ///< Function name -> index (the last of an overloaded name: overload()).
    std::map<std::string, int>                          m_varId;       ///< "f::name" / "::name" -> variable id.
    std::map<int, std::set<std::string>>                m_locals; ///< Per function: its parameters and declared locals.
    std::vector<char> m_boundedOpen; ///< Per token: a '(' opening a call whose result is bounded.
    std::vector<char> m_stepOpen;    ///< Per token: a '(' opening a step (floor, int, ivec2 ...).
    std::vector<size_t>                                 m_matchOf;     ///< Per '(' or '[': the index of its partner.
    std::vector<std::vector<std::pair<size_t, size_t>>> m_callArgs;    ///< Per call name token: its argument ranges.
    std::vector<std::vector<char>> m_reach;  ///< Per function and parameter: the parameter reaches the result.
    std::vector<std::vector<char>> m_reachB; ///< The same for a clock (which stops at bounded calls).
    std::vector<std::vector<char>> m_reachS; ///< The same for the coordinate stopped at steps (m_spaceS).
    std::vector<char>                                   m_globalVar;   ///< Per variable id: a file-scope name.
    Taint                                               m_time;        ///< What the growing clocks reach.
    Taint                                               m_space;       ///< What the fragment's coordinate reaches.
    /** What it reaches without passing a step: floor( p * 4.0 ) is the same over a whole cell, and a hash of it, a
     * threshold on that hash, its fract are a switch per cell, not an edge that moves (03.12.2026). */
    Taint m_spaceS;
    /** What an angle from atan() reaches before a periodic or bounded call takes it: a factor of it must stay a whole
     * number, or the angle's jump of 2 pi where atan() wraps becomes a seam (04.12.2026). */
    Taint m_angle;

    /**  True for a type keyword or a struct of this source.
     *
     * @param s  The word. (in)
     *
     * @return
     *   True for a type.
     **/
    bool isType( const std::string &s ) const
    {
        static const std::set<std::string> T = {
            "float", "int", "uint", "bool", "vec2", "vec3", "vec4", "ivec2", "ivec3",
            "ivec4", "uvec2", "uvec3", "uvec4", "bvec2", "bvec3", "bvec4", "mat2", "mat3",
            "mat4", "mat2x2", "mat2x3", "mat2x4", "mat3x2", "mat3x3", "mat3x4", "mat4x2", "mat4x3",
            "mat4x4", "void", "sampler2D", "sampler3D", "samplerCube", "sampler2DArray", "usampler2D",
            "isampler2D" };
        return T.count( s ) != 0 || m_structs.count( s ) != 0;
    }

    /**  The id of a scope-qualified variable, made on first use.
     *
     * @param k  "f::name" or "::name". (in)
     *
     * @return
     *   Its id.
     **/
    int varId( const std::string &k )
    {
        auto it = m_varId.find( k );
        if ( it != m_varId.end() )
            return it->second;
        const int id = static_cast<int>( m_varId.size() );
        m_varId[k] = id;
        return id;
    }
    /**  The id of a name read in a function: its local or parameter if it has one, the file-scope name otherwise.
     *
     * @param fi    The function (-1: file scope). (in)
     * @param name  The name. (in)
     *
     * @return
     *   Its id.
     **/
    int nameId( int fi, const std::string &name )
    {
        if ( fi >= 0 )
        {
            auto it = m_locals.find( fi );
            if ( it != m_locals.end() && it->second.count( name ) )
                return varId( std::to_string( fi ) + "::" + name );
        }
        return varId( "::" + name );
    }

    /**  Splits the source into tokens; comments and preprocessor lines are skipped.
     **/
    void lex()
    {
        const std::string &s = m_src;
        const size_t       n = s.size();
        size_t             i = 0;
        bool               lineStart = true;
        auto               digit = [&]( size_t k )
        { return k < n && isdigit( static_cast<unsigned char>( s[k] ) ) != 0; };
        while ( i < n )
        {
            const char c = s[i];
            if ( c == '\n' )
            {
                lineStart = true;
                ++i;
                continue;
            }
            if ( c == ' ' || c == '\t' || c == '\r' )
            {
                ++i;
                continue;
            }
            if ( lineStart && c == '#' )
            {
                while ( i < n && s[i] != '\n' )
                    i += ( s[i] == '\\' && i + 1 < n && s[i + 1] == '\n' ) ? 2 : 1;
                continue;
            }
            lineStart = false;
            if ( c == '/' && i + 1 < n && s[i + 1] == '/' )
            {
                while ( i < n && s[i] != '\n' )
                    ++i;
                continue;
            }
            if ( c == '/' && i + 1 < n && s[i + 1] == '*' )
            {
                const size_t e = s.find( "*/", i + 2 );
                i = e == std::string::npos ? n : e + 2;
                continue;
            }
            Tok t;
            t.pos = i;
            if ( isalpha( static_cast<unsigned char>( c ) ) || c == '_' )
            {
                size_t j = i;
                while ( j < n && ( isalnum( static_cast<unsigned char>( s[j] ) ) || s[j] == '_' ) )
                    ++j;
                t.kind = Tok::IDENT;
                t.s = s.substr( i, j - i );
                i = j;
            }
            else if ( digit( i ) || ( c == '.' && digit( i + 1 ) ) )
            {
                size_t j = i;
                bool   fl = false;
                while ( digit( j ) )
                    ++j;
                if ( j < n && s[j] == '.' )
                {
                    fl = true;
                    ++j;
                    while ( digit( j ) )
                        ++j;
                }
                if ( j < n && ( s[j] == 'e' || s[j] == 'E' )
                     && ( digit( j + 1 )
                          || ( j + 1 < n && ( s[j + 1] == '-' || s[j + 1] == '+' ) && digit( j + 2 ) ) ) )
                {
                    fl = true;
                    j += 2;
                    while ( digit( j ) )
                        ++j;
                }
                if ( j < n && ( s[j] == 'f' || s[j] == 'F' ) )
                    ++j;
                const bool isUnsigned = j < n && ( s[j] == 'u' || s[j] == 'U' );
                if ( isUnsigned )
                    ++j;
                t.kind = Tok::NUMBER;
                t.s = s.substr( i, j - i );
                t.isFloat = fl && !isUnsigned;
                i = j;
            }
            else
            {
                static const char *Two[] = { "<=", ">=", "==", "!=", "&&", "||", "^^", "++", "--", "+=",
                                             "-=", "*=", "/=", "%=", "<<", ">>", "&=", "|=", "^=" };
                t.kind = Tok::PUNCT;
                t.s = std::string( 1, c );
                for ( const char *op : Two )
                    if ( i + 1 < n && s[i] == op[0] && s[i + 1] == op[1] )
                        t.s = op;
                i += t.s.size();
            }
            m_tok.push_back( t );
        }
    }

    /**  Index of the bracket closing the one at @p i ('(' or '{').
     *
     * @param i  Index of the opening bracket. (in)
     *
     * @return
     *   Index of its partner (or the last token).
     **/
    size_t match( size_t i ) const
    {
        const std::string open = m_tok[i].s, close = open == "(" ? ")" : open == "[" ? "]"
                                                                                     : "}";
        int               d = 0;
        for ( size_t j = i; j < m_tok.size(); ++j )
        {
            if ( m_tok[j].s == open )
                ++d;
            else if ( m_tok[j].s == close && --d == 0 )
                return j;
        }
        return m_tok.size() - 1;
    }

    /**  The function a call means where its name is overloaded: the last one that takes as many arguments.
     *
     * Until 24.12.2026 it was the last one of the name.  The labs' labActs() with rooms calls the one without, which
     * hashes the seed: the call was taken for one of itself, the seed for harmless, and its factor would have been
     * moved -- every look rolled anew in every frame.
     *
     * @param last  The last function of the name. (in)
     * @param open  The call's opening bracket. (in)
     *
     * @return
     *   Its index; @p last if none takes as many.
     **/
    int overload( int last, size_t open ) const
    {
        const size_t close = match( open );
        size_t       args = close > open + 1 ? 1 : 0;
        for ( size_t q = open + 1; q < close; ++q )
            args += m_tok[q].s == "," && m_tok[q].depth == m_tok[open].depth + 1 ? 1 : 0;
        for ( int f = last; f >= 0; --f )
            if ( m_func[static_cast<size_t>( f )].name == m_func[static_cast<size_t>( last )].name
                 && m_func[static_cast<size_t>( f )].params.size() == args )
                return f;
        return last;
    }

    /**  Finds the functions, their parameters and bodies, the statements, the file-scope inputs; resolves names.
     **/
    void structure()
    {
        int d = 0;
        for ( Tok &t : m_tok )
        {
            if ( t.s == ")" || t.s == "]" )
                --d;
            t.depth = d;
            if ( t.s == "(" || t.s == "[" )
                ++d;
        }
        // pass 1: structs, functions (name, parameters, body), file-scope inputs
        std::vector<std::pair<size_t, size_t>> bodies;
        size_t                                 i = 0;
        while ( i < m_tok.size() )
        {
            if ( m_tok[i].s == "struct" && i + 1 < m_tok.size() )
            {
                m_structs.insert( m_tok[i + 1].s );
                size_t j = i;
                while ( j < m_tok.size() && m_tok[j].s != "{" )
                    ++j;
                if ( j < m_tok.size() )
                    j = match( j );
                while ( j < m_tok.size() && m_tok[j].s != ";" )
                    ++j;
                i = j + 1;
                continue;
            }
            if ( m_tok[i].kind == Tok::IDENT && i + 2 < m_tok.size() && m_tok[i + 1].kind == Tok::IDENT
                 && m_tok[i + 2].s == "(" && isType( m_tok[i].s ) )
            {
                const size_t close = match( i + 2 );
                if ( close + 1 < m_tok.size() && m_tok[close + 1].s == "{" )
                {
                    Func f;
                    f.name = m_tok[i + 1].s;
                    size_t a = i + 3;
                    while ( a < close )
                    {
                        size_t b = a;
                        while ( b < close && !( m_tok[b].s == "," && m_tok[b].depth == m_tok[i + 2].depth + 1 ) )
                            ++b;
                        std::string name;
                        bool        out = false;
                        for ( size_t k = a; k < b; ++k )
                        {
                            if ( m_tok[k].s == "out" || m_tok[k].s == "inout" )
                                out = true;
                            if ( m_tok[k].s == "[" )
                                break;
                            if ( m_tok[k].kind == Tok::IDENT )
                                name = m_tok[k].s;
                        }
                        if ( !name.empty() && name != "void" && !isType( name ) )
                        {
                            f.params.push_back( name );
                            f.outs.push_back( out );
                        }
                        a = b + 1;
                    }
                    f.b0 = close + 2;
                    f.b1 = match( close + 1 );
                    const int fi = static_cast<int>( m_func.size() );
                    for ( const std::string &p : f.params )
                        m_locals[fi].insert( p );
                    m_funcIdx[f.name] = fi;
                    m_func.push_back( f );
                    i = f.b1 + 1;
                    continue;
                }
                i = close + 1;
                continue;
            }
            size_t j = i;
            bool   isIn = false;
            while ( j < m_tok.size() && m_tok[j].s != ";" )
            {
                if ( m_tok[j].s == "{" )
                    j = match( j );
                if ( j < m_tok.size() && m_tok[j].s == "in" )
                    isIn = true;
                ++j;
            }
            if ( isIn )
                for ( size_t k = i; k < j && k + 1 < m_tok.size(); ++k )
                    if ( m_tok[k].kind == Tok::IDENT && m_tok[k].depth == 0 && !isType( m_tok[k].s )
                         && ( m_tok[k + 1].s == ";" || m_tok[k + 1].s == "," || m_tok[k + 1].s == "[" ) )
                        m_inputs.push_back( m_tok[k].s );
            i = j + 1;
        }
        // pass 2: statements and locals per body
        for ( size_t fi = 0; fi < m_func.size(); ++fi )
            splitBody( static_cast<int>( fi ) );
        for ( size_t fi = 0; fi < m_func.size(); ++fi )
            for ( const std::string &p : m_func[fi].params )
                m_func[fi].paramVar.push_back( varId( std::to_string( fi ) + "::" + p ) );
        // the calls whose result stays bounded however their argument grows (a clock inside them stops growing)
        static const std::set<std::string> Bounded = {
            "sin", "cos", "tan", "fract", "mod", "clamp", "smoothstep", "step", "sign",
            "tanh", "atan", "asin", "acos", "normalize", "texture", "textureLod", "texelFetch", "cross" };
        m_matchOf.assign( m_tok.size(), 0 );
        {
            std::vector<size_t> st;
            for ( size_t k = 0; k < m_tok.size(); ++k )
            {
                if ( m_tok[k].s == "(" || m_tok[k].s == "[" )
                    st.push_back( k );
                else if ( ( m_tok[k].s == ")" || m_tok[k].s == "]" ) && !st.empty() )
                {
                    m_matchOf[st.back()] = k;
                    st.pop_back();
                }
            }
        }
        m_boundedOpen.assign( m_tok.size(), 0 );
        for ( size_t k = 1; k < m_tok.size(); ++k )
            if ( m_tok[k].s == "(" && m_tok[k - 1].kind == Tok::IDENT && Bounded.count( m_tok[k - 1].s ) )
                m_boundedOpen[k] = 1;
        static const std::set<std::string> Steps = { "floor", "ceil", "round", "roundEven", "trunc", "int",
                                                     "uint", "ivec2", "ivec3", "ivec4", "uvec2", "uvec3",
                                                     "uvec4" };
        m_stepOpen.assign( m_tok.size(), 0 );
        for ( size_t k = 1; k < m_tok.size(); ++k )
            if ( m_tok[k].s == "(" && m_tok[k - 1].kind == Tok::IDENT && Steps.count( m_tok[k - 1].s ) )
                m_stepOpen[k] = 1;
        // pass 3: resolve every name in a body to a variable id or a call
        for ( size_t k = 0; k < m_tok.size(); ++k )
        {
            Tok &t = m_tok[k];
            if ( t.kind != Tok::IDENT || t.func < 0 )
                continue;
            if ( k + 1 < m_tok.size() && m_tok[k + 1].s == "(" )
            {
                auto it = m_funcIdx.find( t.s );
                if ( it != m_funcIdx.end() )
                    t.call = overload( it->second, k + 1 );
                continue;
            }
            if ( ( k > 0 && m_tok[k - 1].s == "." ) || isType( t.s ) )
                continue;
            t.var = nameId( t.func, t.s );
        }
        // pass 4: assignments and calls per statement; the argument ranges per call; which ids are file-scope
        for ( Stmt &st : m_stmt )
            digest( st );
        m_callArgs.assign( m_tok.size(), {} );
        for ( size_t k = 0; k + 1 < m_tok.size(); ++k )
            if ( m_tok[k].call >= 0 && m_tok[k + 1].s == "(" )
            {
                const size_t close = match( k + 1 );
                size_t       a = k + 2;
                for ( size_t q = k + 2; q <= close && q < m_tok.size(); ++q )
                    if ( q == close || ( m_tok[q].s == "," && m_tok[q].depth == m_tok[k + 1].depth + 1 ) )
                    {
                        if ( q > a )
                            m_callArgs[k].push_back( { a, q } );
                        a = q + 1;
                    }
            }
        m_globalVar.assign( m_varId.size() + 1, 0 );
        for ( const auto &kv : m_varId )
            if ( kv.first.rfind( "::", 0 ) == 0 )
                m_globalVar[static_cast<size_t>( kv.second )] = 1;
    }

    /**  Splits a function body into statements and records its locals.
     *
     * @param fi  The function. (in)
     **/
    void splitBody( int fi )
    {
        const Func &f = m_func[static_cast<size_t>( fi )];
        size_t      a = f.b0;
        for ( size_t j = f.b0; j < f.b1; ++j )
        {
            m_tok[j].func = fi;
            const std::string &s = m_tok[j].s;
            const bool         end = ( s == ";" && m_tok[j].depth == 0 ) || s == "{" || s == "}";
            const bool         hdr = s == ")" && m_tok[j].depth == 0 && headerAt( a, j );
            if ( end || hdr )
            {
                if ( j > a || hdr )
                    addStmt( a, hdr ? j + 1 : j, fi );
                a = j + 1;
            }
        }
        if ( f.b1 > a )
            addStmt( a, f.b1, fi );
    }
    /**  True if the tokens from @p a to the ')' at @p j are a for/if/while/switch header.
     *
     * @param a  First token of the statement. (in)
     * @param j  The ')'. (in)
     *
     * @return
     *   True for a header.
     **/
    bool headerAt( size_t a, size_t j ) const
    {
        if ( a >= j )
            return false;
        size_t k = a;
        if ( m_tok[k].s == "else" && k + 1 < j )
            ++k;
        const std::string &w = m_tok[k].s;
        if ( w != "for" && w != "if" && w != "while" && w != "switch" )
            return false;
        return k + 1 < j && m_tok[k + 1].s == "(" && match( k + 1 ) == j;
    }
    /**  Records a statement and the locals it declares.
     *
     * @param a   First token. (in)
     * @param b   One past the last. (in)
     * @param fi  The function. (in)
     **/
    void addStmt( size_t a, size_t b, int fi )
    {
        Stmt st;
        st.a = a;
        st.b = b;
        st.func = fi;
        st.ret = m_tok[a].s == "return";
        bool isConst = false;
        for ( size_t k = a; k < b; ++k )
            if ( m_tok[k].s == "const" )
                isConst = true;
        const int si = static_cast<int>( m_stmt.size() );
        for ( size_t k = a; k < b; ++k )
            m_tok[k].stmt = si;
        for ( size_t k = a; k + 1 < b; ++k )
            if ( m_tok[k].kind == Tok::IDENT && isType( m_tok[k].s ) && m_tok[k + 1].kind == Tok::IDENT
                 && ( k + 2 >= b || m_tok[k + 2].s != "(" ) )
            {
                const int dep = m_tok[k].depth;
                for ( size_t q = k + 1; q < b && m_tok[q].depth >= dep; ++q )
                    if ( m_tok[q].kind == Tok::IDENT && m_tok[q].depth == dep
                         && ( q == k + 1 || m_tok[q - 1].s == "," ) )
                        m_locals[fi].insert( m_tok[q].s );
            }
        m_stmt.push_back( st );
        m_stmtConst.push_back( isConst ? 1 : 0 );
    }

    /**  Collects a statement's assignments and its calls of this source's functions.
     *
     * @param st  The statement. (in,out)
     **/
    void digest( Stmt &st )
    {
        for ( size_t k = st.a; k < st.b; ++k )
        {
            const std::string &op = m_tok[k].s;
            if ( op == "=" || op == "+=" || op == "-=" || op == "*=" || op == "/=" )
            {
                const int dep = m_tok[k].depth;
                size_t    e = k + 1;
                while ( e < st.b && m_tok[e].depth >= dep && !( m_tok[e].depth == dep && m_tok[e].s == "," ) )
                    ++e;
                // the target: walk left over the lvalue (name, .xy, [i]) to its first name
                size_t q = k;
                while ( q > st.a && m_tok[q - 1].depth >= dep
                        && ( m_tok[q - 1].kind == Tok::IDENT || m_tok[q - 1].kind == Tok::NUMBER
                             || m_tok[q - 1].s == "." || m_tok[q - 1].s == "[" || m_tok[q - 1].s == "]" ) )
                {
                    if ( m_tok[q - 1].kind == Tok::IDENT && isType( m_tok[q - 1].s ) )
                        break;
                    --q;
                }
                for ( size_t r = q; r < k; ++r )
                    if ( m_tok[r].var >= 0 )
                    {
                        st.assigns.push_back( { m_tok[r].var, k + 1, e } );
                        break;
                    }
            }
            if ( m_tok[k].call >= 0 && k + 1 < st.b && m_tok[k + 1].s == "(" )
            {
                Call c;
                c.func = m_tok[k].call;
                const size_t close = match( k + 1 );
                size_t       a = k + 2;
                for ( size_t q = k + 2; q <= close && q < m_tok.size(); ++q )
                    if ( q == close || ( m_tok[q].s == "," && m_tok[q].depth == m_tok[k + 1].depth + 1 ) )
                    {
                        if ( q > a )
                            c.args.push_back( { a, q } );
                        a = q + 1;
                    }
                st.calls.push_back( c );
            }
        }
    }

    /**  True if the token at @p i carries the taint by itself: the literal it started from or a reached variable.
     * (A call is judged at its site, callTainted().)
     *
     * @param t  The taint. (in)
     * @param i  The token. (in)
     *
     * @return
     *   True if reached.
     **/
    bool tokenTainted( const Taint &t, size_t i ) const
    {
        const Tok &k = m_tok[i];
        if ( i == t.lit )
            return true;
        if ( t.angle && k.kind == Tok::IDENT && k.s == "atan" && i + 1 < m_tok.size() && m_tok[i + 1].s == "(" )
            return true;
        return k.var >= 0 && static_cast<size_t>( k.var ) < t.var.size() && t.var[static_cast<size_t>( k.var )];
    }
    /**  True if a call of this source's function carries the taint at this site: its result is reached without
     * its parameters (globals, literals, other calls inside it), or an argument at this site is reached and its
     * parameter reaches the result.
     *
     * @param t  The taint. (in)
     * @param i  The call's name token. (in)
     *
     * @return
     *   True if the call's result here carries it.
     **/
    bool callTainted( const Taint &t, size_t i ) const
    {
        const size_t f = static_cast<size_t>( m_tok[i].call );
        // a noise, a hash, a colour conversion is bounded whatever grows in its argument: a clock stops there (inside
        // its argument it still counts, judged where the argument is written)
        if ( t.bounded && boundedHelper( m_func[f].name ) )
            return false;
        if ( t.retNP[f] )
            return true;
        const std::vector<std::pair<size_t, size_t>> &args = m_callArgs[i];
        const std::vector<char> &reach = ( t.bounded ? m_reachB : ( t.stepped ? m_reachS : m_reach ) )[f];
        for ( size_t p = 0; p < args.size() && p < reach.size(); ++p )
            if ( reach[p] && rangeTainted( t, args[p].first, args[p].second ) )
                return true;
        return false;
    }
    /**  True if anything in [a, b) carries the taint.
     *
     * @param t  The taint. (in)
     * @param a  First token. (in)
     * @param b  One past the last. (in)
     *
     * @return
     *   True if the range is tainted.
     **/
    bool rangeTainted( const Taint &t, size_t a, size_t b ) const
    {
        // A call of this source's own function counts by its result at this site (callTainted()); a clock's taint
        // also stops inside a bounded built-in call opened within the range (sin, fract, clamp, ...).
        std::vector<char> open; // per '(' opened in the range: bounded
        int               inside = 0;
        for ( size_t i = a; i < b; ++i )
        {
            const Tok &k = m_tok[i];
            if ( k.call >= 0 && i + 1 < b && m_tok[i + 1].s == "(" )
            {
                if ( inside == 0 && callTainted( t, i ) )
                    return true;
                i = m_matchOf[i + 1]; // past its arguments
                continue;
            }
            if ( k.s == "(" )
            {
                const char bnd = t.bounded ? m_boundedOpen[i] : ( t.stepped ? m_stepOpen[i] : 0 );
                open.push_back( bnd );
                inside += bnd;
            }
            else if ( k.s == ")" && !open.empty() )
            {
                inside -= open.back();
                open.pop_back();
            }
            else if ( inside == 0 && tokenTainted( t, i ) )
                return true;
        }
        return false;
    }

    /**  Spreads a taint to its fixpoint over the statements of one function (or all).
     *
     * Without @p params: assignments and returns -- what a value reaches without entering a function through its
     * parameters (a function's result so reached is retNP).  With @p params: also into the parameters of the
     * functions it is handed to (and back out of out-parameters) -- what it reaches anywhere, for judging its uses.
     *
     * @param t       The taint, seeded. (in,out)
     * @param params  Enter functions through their parameters. (in)
     * @param only    Only the statements of this function (-1: all). (in)
     *
     * @return
     *   True if anything changed.
     **/
    bool spread( Taint &t, bool params, int only = -1 ) const
    {
        bool any = false;
        for ( int round = 0; round < 64; ++round )
        {
            bool changed = false;
            auto set = [&]( std::vector<char> &v, int id )
            {
                if ( id >= 0 && !v[static_cast<size_t>( id )] )
                {
                    v[static_cast<size_t>( id )] = 1;
                    changed = true;
                }
            };
            for ( const Stmt &st : m_stmt )
            {
                if ( only >= 0 && st.func != only )
                    continue;
                // A statement counts by its value, in which a call of this source's function stands for its result
                // (rangeTainted() skips the arguments of a call whose result does not carry the taint).  Entering the
                // functions, its calls' arguments count as well: `labWalk( seedP * 83.0, ... );` returns nothing and
                // writes the lab's classes into globals -- judged by the statement alone, the seed never entered it,
                // and the scan let the modulation move it (every 2D lab's classes flickered, the jump screening of
                // 02.12.2026).
                if ( !rangeTainted( t, st.a, st.b ) )
                {
                    bool arg = false;
                    if ( params )
                        for ( const Call &c : st.calls )
                            for ( const auto &r : c.args )
                                arg = arg || rangeTainted( t, r.first, r.second );
                    if ( !arg )
                        continue;
                }
                if ( st.ret && !params )
                    set( t.retNP, st.func );
                for ( const Assign &as : st.assigns )
                    if ( rangeTainted( t, as.r0, as.r1 ) )
                        set( t.var, as.target );
                if ( !params )
                    continue;
                for ( const Call &c : st.calls )
                {
                    const Func &g = m_func[static_cast<size_t>( c.func )];
                    bool        anyIn = false;
                    for ( size_t p = 0; p < c.args.size() && p < g.paramVar.size(); ++p )
                        if ( rangeTainted( t, c.args[p].first, c.args[p].second ) )
                        {
                            anyIn = true;
                            set( t.var, g.paramVar[p] );
                        }
                    for ( size_t p = 0; p < c.args.size() && p < g.outs.size(); ++p )
                        if ( g.outs[p] && ( anyIn || t.var[static_cast<size_t>( g.paramVar[p] )] ) )
                            for ( size_t r = c.args[p].first; r < c.args[p].second; ++r )
                                if ( m_tok[r].var >= 0 )
                                {
                                    set( t.var, m_tok[r].var );
                                    break;
                                }
                }
            }
            if ( !changed )
                break;
            any = true;
        }
        return any;
    }

    /**  Computes, once, which parameter of which function reaches the function's result (m_reach; for a clock,
     * which stops at bounded calls, m_reachB), through the function's own statements and the calls it makes (a
     * fixpoint over all functions).
     **/
    void computeReach()
    {
        for ( int mode = 0; mode < 3; ++mode )
        {
            const bool                      bounded = mode == 1;
            std::vector<std::vector<char>> &R = mode == 1 ? m_reachB : ( mode == 2 ? m_reachS : m_reach );
            R.assign( m_func.size(), {} );
            for ( size_t f = 0; f < m_func.size(); ++f )
                R[f].assign( m_func[f].params.size(), 0 );
            for ( int round = 0; round < 32; ++round )
            {
                bool changed = false;
                for ( size_t f = 0; f < m_func.size(); ++f )
                    for ( size_t p = 0; p < m_func[f].params.size(); ++p )
                    {
                        if ( R[f][p] )
                            continue;
                        Taint t = blank();
                        t.bounded = bounded;
                        t.stepped = mode == 2;
                        t.var[static_cast<size_t>( m_func[f].paramVar[p] )] = 1;
                        spread( t, false, static_cast<int>( f ) );
                        if ( t.retNP[f] )
                        {
                            R[f][p] = 1;
                            changed = true;
                        }
                    }
                if ( !changed )
                    break;
            }
        }
    }

    /**  True if the name at @p k is written, not read: an assignment's target or a declared name.
     *
     * @param k  The token. (in)
     *
     * @return
     *   True for a write.
     **/
    bool isWrite( size_t k ) const
    {
        if ( k + 1 < m_tok.size() )
        {
            const std::string &n = m_tok[k + 1].s;
            if ( n == "=" )
                return true;
        }
        return k > 0 && m_tok[k - 1].kind == Tok::IDENT && isType( m_tok[k - 1].s );
    }
    /**  An empty taint sized for this source.
     *
     * @return
     *   The taint.
     **/
    Taint blank() const
    {
        Taint t;
        t.var.assign( m_varId.size() + 1, 0 );
        t.retNP.assign( m_func.size() + 1, 0 );
        return t;
    }
    /**  Spreads a seeded taint: first without entering functions through their parameters (each function's result
     * so reached), then, unless @p local, through them too; a global written inside a function from a parameter
     * and read by another function makes that one's result reached (one more round).
     *
     * @param t      The seeded taint. (in,out)
     * @param local  Stop after the first stage (the fragment coordinate: per pixel only where surely so). (in)
     **/
    void spreadAll( Taint &t, bool local ) const
    {
        // what is reached without entering any function through its parameters (np), kept apart from what is
        // reached through them (t): a function's result counts at every site only by np (callTainted())
        Taint np = t;
        spread( np, false );
        t.retNP = np.retNP;
        t.var = np.var;
        if ( local )
            return;
        for ( int round = 0; round < 6; ++round )
        {
            spread( t, true );
            // a global written from a parameter (a side channel out of a function): its readers see it at every
            // site, so it joins np, and the readers' results are reached without their parameters
            bool more = false;
            for ( size_t v = 0; v < t.var.size() && v < m_globalVar.size(); ++v )
                if ( m_globalVar[v] && t.var[v] && !np.var[v] )
                {
                    np.var[v] = 1;
                    more = true;
                }
            if ( !more )
                break;
            spread( np, false );
            t.retNP = np.retNP;
            for ( size_t v = 0; v < t.var.size(); ++v )
                t.var[v] = static_cast<char>( t.var[v] | np.var[v] );
        }
    }

    /**  A taint seeded from names (uniforms, globals, built-ins).
     *
     * @param names    The names. (in)
     * @param bounded  A clock: its taint stops at bounded calls. (in)
     * @param local    Only what surely carries it (see spreadAll()). (in)
     * @param stepped  A coordinate whose taint stops at a step (floor, int ...): a cell's number. (in)
     *
     * @return
     *   The spread taint.
     **/
    Taint taintFromNames( const std::vector<std::string> &names, bool bounded = false, bool local = false,
                          bool stepped = false ) const
    {
        Taint t = blank();
        t.bounded = bounded;
        t.stepped = stepped;
        for ( const std::string &n : names )
        {
            auto it = m_varId.find( "::" + n );
            if ( it != m_varId.end() )
                t.var[static_cast<size_t>( it->second )] = 1;
        }
        spreadAll( t, local );
        return t;
    }
    /**  A taint seeded from one literal token.
     *
     * @param i  The token. (in)
     *
     * @return
     *   The spread taint.
     **/
    Taint taintFromLiteral( size_t i ) const
    {
        Taint t = blank();
        t.lit = i;
        spreadAll( t, false );
        return t;
    }

    /**  True for a token that ends an operand: a name, a number, a closing bracket.
     *
     * @param q  The token. (in)
     *
     * @return
     *   True if a following '-' is binary.
     **/
    bool endsOperand( size_t q ) const
    {
        return m_tok[q].kind != Tok::PUNCT || m_tok[q].s == ")" || m_tok[q].s == "]";
    }
    /**  True if the token at @p q separates operand groups at its depth (for the comparison test) or terms (for the
     * product test, @p terms true: also + and binary -).
     *
     * @param q      The token. (in)
     * @param terms  Also additive operators. (in)
     *
     * @return
     *   True for a separator.
     **/
    bool separator( size_t q, bool terms ) const
    {
        const std::string &s = m_tok[q].s;
        if ( s == "," || s == "?" || s == ":" || s == "=" || s == "+=" || s == "-=" || s == "*=" || s == "/="
             || s == "return" || s == ";" )
            return true;
        if ( !terms )
            return false;
        if ( s == "+" || s == "<" || s == ">" || s == "<=" || s == ">=" || s == "==" || s == "!=" || s == "&&"
             || s == "||" )
            return true;
        return s == "-" && q > 0 && endsOperand( q - 1 );
    }
    /**  The span at depth @p dep around token @p i, bounded by separators or the enclosing bracket.
     *
     * @param i      The token. (in)
     * @param dep    The depth. (in)
     * @param terms  Bound also by additive operators (a term) instead of only by separators (a group). (in)
     * @param a      First token. (out)
     * @param b      One past the last. (out)
     **/
    void spanAt( size_t i, int dep, bool terms, size_t &a, size_t &b ) const
    {
        const Stmt &st = m_stmt[static_cast<size_t>( m_tok[i].stmt )];
        auto        stop = [&]( size_t q )
        { return m_tok[q].depth < dep || ( m_tok[q].depth == dep && separator( q, terms ) ); };
        a = i;
        while ( a > st.a && !stop( a - 1 ) )
            --a;
        b = i + 1;
        while ( b < st.b && !stop( b ) )
            ++b;
    }
    /**  The opening bracket of depth @p dep around token @p i (index of the '(' or '['), or npos at depth 0.
     *
     * @param i    The token. (in)
     * @param dep  The depth (>= 1). (in)
     *
     * @return
     *   The bracket's index, or npos.
     **/
    size_t openerOf( size_t i, int dep ) const
    {
        const Stmt &st = m_stmt[static_cast<size_t>( m_tok[i].stmt )];
        for ( size_t o = i; o > st.a; --o )
            if ( m_tok[o - 1].depth == dep - 1 && ( m_tok[o - 1].s == "(" || m_tok[o - 1].s == "[" ) )
                return o - 1;
        return std::string::npos;
    }

    /**  True if the token at @p i is an operand of a comparison, an argument of a step-like call, an array index, or
     * inside a for/while header.
     *
     * @param i       The token. (in)
     * @param src     The taint of the value being judged. (in)
     * @param region  The value is a whole region's (regionValue()): a comparison switches it even where the
     *                operands vary from pixel to pixel. (in)
     *
     * @return
     *   True for a discrete use.
     **/
    bool discreteUse( size_t i, const Taint &src, bool region = false ) const
    {
        static const std::set<std::string> Step = {
            "floor", "ceil", "round", "roundEven", "trunc", "int", "uint", "bool",
            "ivec2", "ivec3", "ivec4", "uvec2", "uvec3", "uvec4", "bvec2", "bvec3",
            "bvec4", "step", "sign", "lessThan", "greaterThan", "equal", "notEqual", "lessThanEqual",
            "greaterThanEqual", "isnan", "isinf" };
        // A comparison or a step of something that differs from pixel to pixel draws an edge, and the value moves
        // the edge (a silhouette, a ray's hit, a cell wall): continuous.  One that is the same for the whole frame
        // switches the whole frame.
        for ( int dep = m_tok[i].depth; dep >= 0; --dep )
        {
            size_t a, b;
            spanAt( i, dep, false, a, b );
            for ( size_t q = a; q < b; ++q )
            {
                const std::string &s = m_tok[q].s;
                if ( m_tok[q].depth == dep
                     && ( s == "<" || s == ">" || s == "<=" || s == ">=" || s == "==" || s == "!=" )
                     && ( region || !rangeTainted( m_spaceS, a, b ) ) )
                    return true;
            }
            if ( dep == 0 )
                break;
            const size_t o = openerOf( i, dep );
            if ( o == std::string::npos )
                break;
            if ( m_tok[o].s == "[" )
                return true;
            if ( o > 0 && m_tok[o - 1].kind == Tok::IDENT )
            {
                const std::string &fn = m_tok[o - 1].s;
                // a hash's argument: the smallest change of it gives another number, every frame (03.12.2026:
                // hash21( vec2( yr, 7.0 ) ) with the 7.0 moved flickered every layer of VarveYearBands; about a hundred
                // scenes had a hash's seed moved).  A noise is continuous in its argument and stays free.
                if ( hashName( fn ) )
                    return true;
                // the same for a hash written out where it is used, fract( sin( id * 12.9898 ) * 43758.5453 ): since
                // 04.12.2026 -- with the 12.9898 moved every square of KaleidoCubeUnfold but the one numbered 0 showed
                // another kaleidoscope every frame; some 650 shaders write such a sine, most of them in a hash helper
                if ( inlineHash( o - 1 ) )
                    return true;
                // mod()'s period: of a whole number (a pitch class, a tile's index) every value that crosses a
                // multiple switches, and of a coordinate the wrap runs the faster the farther out -- 37 periods were
                // moved until 04.12.2026, twelve of them the 12 of the pitch classes
                // (a period of a growing clock is judged as a clock's factor below: a jump of the clock, TIME)
                if ( fn == "mod" )
                {
                    size_t comma = std::string::npos;
                    for ( size_t q = o + 1; q < i && comma == std::string::npos; ++q )
                        if ( m_tok[q].depth == dep && m_tok[q].s == "," )
                            comma = q;
                    if ( comma != std::string::npos && !rangeTainted( m_time, o + 1, comma ) )
                        return true;
                }
                if ( fn == "for" || fn == "while" )
                    return true;
                if ( Step.count( fn ) && ( region || !rangeTainted( m_spaceS, o + 1, match( o ) ) ) )
                    return true;
                // a wrap of a cell's value: fract( hash( cell ) * 7.3 ), mod( cell.x + cell.y, 3.0 ) -- each cell
                // jumps when its value crosses a whole number, one at a time (383 such literals moved until
                // 03.12.2026: cells that changed colour or lit one by one, too small for the bench's whole-frame
                // measure).  A wrap of a continuous coordinate is a moving stripe, of a frame-wide value a hue's
                // or a phase's turn (judged elsewhere).
                if ( ( fn == "fract" || fn == "mod" ) && rangeTainted( m_space, o + 1, match( o ) )
                     && !rangeTainted( m_spaceS, o + 1, match( o ) ) )
                    return true;
                // smoothstep's two edges and clamp's two bounds: modulated apart they can cross --
                // smoothstep( 1.0, 0.95, x ) with 0.95 carried to 1.12 -- and the result flips for the whole frame
                // (ChihulyPersianCeiling's glass vanished at once, the jump screening of 02.12.2026).  The value they
                // weigh stays modulated.
                if ( fn == "smoothstep" || fn == "clamp" )
                {
                    int commas = 0;
                    for ( size_t q = o + 1; q < i; ++q )
                        if ( m_tok[q].depth == dep && m_tok[q].s == "," )
                            ++commas;
                    if ( fn == "smoothstep" ? commas < 2 : commas >= 1 )
                        return true;
                }
                // an argument of this source's function: what happens to it there is judged there; outside, only
                // the result counts, and only if the value reaches it
                if ( m_tok[o - 1].call >= 0 && !callTainted( src, o - 1 ) )
                    return false;
            }
        }
        const Stmt &st = m_stmt[static_cast<size_t>( m_tok[i].stmt )];
        return m_tok[st.a].s == "for" || m_tok[st.a].s == "while";
    }

    /**  True if the token at @p i is a factor of a product (or a quotient) another factor of which carries the taint
     * @p other -- at its own bracket level or at any level outside -- or an argument of mod/pow/atan/modf beside it.
     *
     * @param i      The token. (in)
     * @param other  The other factor's taint. (in)
     * @param src    The taint of the value being judged (where it stops at a function boundary). (in)
     *
     * @return
     *   True if multiplied with it.
     **/
    bool inProductWith( size_t i, const Taint &other, const Taint &src ) const
    {
        size_t atomA = i, atomB = i + 1; // the factor that holds i at the current level
        if ( i + 1 < m_tok.size() && m_tok[i].kind == Tok::IDENT && m_tok[i + 1].s == "(" )
            atomB = m_matchOf[i + 1] + 1; // a call is a factor with its arguments
        for ( int dep = m_tok[i].depth; dep >= 0; --dep )
        {
            size_t a, b;
            spanAt( i, dep, true, a, b );
            if ( rangeTainted( other, a, atomA ) || rangeTainted( other, atomB, b ) )
                return true;
            if ( dep == 0 )
                break;
            const size_t o = openerOf( i, dep );
            if ( o == std::string::npos )
                break;
            const size_t close = match( o );
            if ( o > 0 && m_tok[o - 1].call >= 0 && !callTainted( src, o - 1 ) )
                return false; // its result does not carry the value: the product outside is not with it
            if ( o > 0 && m_tok[o - 1].kind == Tok::IDENT )
            {
                const std::string &fn = m_tok[o - 1].s;
                if ( ( fn == "mod" || fn == "pow" || fn == "atan" || fn == "modf" )
                     && ( rangeTainted( other, o + 1, a ) || rangeTainted( other, b, close ) ) )
                    return true;
                atomA = o - 1; // the call is the factor one level out
            }
            else
                atomA = o;
            atomB = close + 1;
        }
        return false;
    }

    /**  The literal tokens that may be candidates at all: float literals in a scene's own functions, outside const
     * declarations, with a value worth moving.
     *
     * @return
     *   Their token indices, in source order.
     **/
    std::vector<size_t> candidates() const
    {
        std::vector<size_t> out;
        for ( size_t i = 0; i < m_tok.size(); ++i )
        {
            const Tok &t = m_tok[i];
            if ( t.kind != Tok::NUMBER || !t.isFloat || t.func < 0 || t.stmt < 0 )
                continue;
            // nothing in a field's step (the generator's stateStep(), the state pass): a simulation's constants keep
            // it stable and in balance -- WaveSpeedPhotoTank's wave speed moved past the grid's limit (c2 0.45 to
            // 0.54 where 0.5 is the most) and its Laplacian's 4.0 off its neighbours' sum, and the tank swung up to
            // its clamp, its sign turning every step (04.12.2026)
            if ( m_func[static_cast<size_t>( t.func )].name == "stateStep" )
                continue;
            if ( m_stmtConst[static_cast<size_t>( t.stmt )]
                 || helperFunc( m_func[static_cast<size_t>( t.func )].name ) )
                continue;
            if ( interestingValue( atof( t.s.c_str() ), t.s ) )
                out.push_back( i );
        }
        return out;
    }
    /**  Judges one candidate: its class, and how much it moves space.
     *
     * @param i  The literal's token. (in)
     *
     * @return
     *   The literal with class and score.
     **/
    Literal judge( size_t i ) const
    {
        Literal l;
        l.tok = i;
        l.value = atof( m_tok[i].s.c_str() );
        l.where = m_func[static_cast<size_t>( m_tok[i].func )].name;
        const Taint lt = taintFromLiteral( i );
        l.cls = classify( lt, i );
        l.score = 1.f;
        if ( l.cls == ClassE::CONT )
        {
            if ( inProductWith( i, m_space, lt ) )
                l.score = 3.f;
            else if ( besideIn( i, m_space ) )
                l.score = 2.f;
            if ( l.where == "main" )
                l.score += 0.25f;
            // a threshold or a cut-off (a comparison's operand) and a step of an accumulator (x += c * eps) move
            // nothing worth seeing
            if ( comparedAt( i ) )
                l.score -= 1.5f;
            if ( accumulatorStep( i ) )
                l.score -= 1.f;
        }
        return l;
    }
    /**  True if the token at @p i is an operand of a comparison at its own level.
     *
     * @param i  The token. (in)
     *
     * @return
     *   True for a threshold.
     **/
    bool comparedAt( size_t i ) const
    {
        size_t a, b;
        spanAt( i, m_tok[i].depth, false, a, b );
        for ( size_t q = a; q < b; ++q )
        {
            const std::string &s = m_tok[q].s;
            if ( m_tok[q].depth == m_tok[i].depth
                 && ( s == "<" || s == ">" || s == "<=" || s == ">=" || s == "==" || s == "!=" ) )
                return true;
        }
        return false;
    }
    /**  True if the token at @p i stands on the right of a += or -= (the step of an accumulator).
     *
     * @param i  The token. (in)
     *
     * @return
     *   True for a step.
     **/
    bool accumulatorStep( size_t i ) const
    {
        const Stmt &st = m_stmt[static_cast<size_t>( m_tok[i].stmt )];
        for ( size_t q = st.a; q < i; ++q )
            if ( m_tok[q].s == "+=" || m_tok[q].s == "-=" )
                return true;
        return false;
    }
    /**  True if the token at @p i is an argument of a call another argument of which carries the taint.
     *
     * @param i      The token. (in)
     * @param other  The taint. (in)
     *
     * @return
     *   True if it sits beside it.
     **/
    bool besideIn( size_t i, const Taint &other ) const
    {
        const int dep = m_tok[i].depth;
        if ( dep == 0 )
            return false;
        const size_t o = openerOf( i, dep );
        if ( o == std::string::npos || m_tok[o].s != "(" )
            return false;
        return rangeTainted( other, o + 1, match( o ) );
    }

    /**  True if the literal at @p lit is the whole value a variable is given (x = 24.0; float x = 24.0;) and the
     * variable is given other values elsewhere: over the pixels where this assignment holds, the field is the
     * literal, the same for all of them.  A comparison or a step of that field is no moving edge there -- the rule
     * in discreteUse() for values that differ from pixel to pixel -- but a switch of the whole region: the fallback
     * count of CollatzFractalTreeAbyss' interior, iter_count = 24.0 beside iter_count = float( i ) - ..., was moved by
     * +-20 % and its interior changed colour in one frame where it crossed iter_count >= 23.5 (the catalogue bench,
     * 03.12.2026).
     *
     * @param lit  The literal's token. (in)
     *
     * @return
     *   True for a region's value.
     **/
    bool regionValue( size_t lit ) const
    {
        size_t a = lit;
        if ( a >= 1 && ( m_tok[a - 1].s == "-" || m_tok[a - 1].s == "+" ) )
            --a; // a signed literal
        if ( a < 2 || lit + 1 >= m_tok.size() || m_tok[a - 1].s != "=" || m_tok[a - 2].var < 0 )
            return false;
        if ( m_tok[lit + 1].s != ";" && m_tok[lit + 1].s != "," )
            return false;
        const int                          v = m_tok[a - 2].var;
        static const std::set<std::string> Assign = { "=", "+=", "-=", "*=", "/=" };
        for ( size_t k = 0; k + 1 < m_tok.size(); ++k )
            if ( k != a - 2 && m_tok[k].var == v && Assign.count( m_tok[k + 1].s ) )
                return true;
        return false;
    }

    /**  True if a clock is multiplied with something the literal reaches, whatever else it reaches (classify() stops at
     * the first step or comparison).
     *
     * @param lit  The literal. (in)
     *
     * @return
     *   True for a speed.
     **/
    bool clocked( size_t lit ) const
    {
        const Taint t = taintFromLiteral( lit );
        for ( size_t i = 0; i < m_tok.size(); ++i )
        {
            if ( m_tok[i].stmt < 0 )
                continue;
            const bool is_call = m_tok[i].call >= 0 && i + 1 < m_tok.size() && m_tok[i + 1].s == "(";
            if ( ( is_call ? callTainted( t, i ) : tokenTainted( t, i ) ) && inProductWith( i, m_time, t ) )
                return true;
        }
        return false;
    }
    /**  The class of a taint: the worst use of anything it reaches.
     *
     * @param t    The taint. (in)
     * @param lit  The literal it started from (-1: a name). (in)
     * @param why  Receives the deciding use, if given. (out)
     *
     * @return
     *   DISC before TIME before CONT; UNUSED if nothing is read.
     **/
    ClassE classify( const Taint &t, size_t lit, std::string *why = nullptr ) const
    {
        bool       used = false, time = false;
        const bool region = lit != size_t( -1 ) && regionValue( lit );
        auto       text = [&]( size_t i )
        {
            const Stmt &st = m_stmt[static_cast<size_t>( m_tok[i].stmt )];
            std::string s = m_func[static_cast<size_t>( st.func )].name + ": ";
            for ( size_t q = st.a; q < st.b && q < st.a + 40; ++q )
                s += ( q == i ? "[" : "" ) + m_tok[q].s + ( q == i ? "]" : "" ) + " ";
            return s;
        };
        for ( size_t i = 0; i < m_tok.size(); ++i )
        {
            if ( m_tok[i].stmt < 0 )
                continue;
            const bool isCall = m_tok[i].call >= 0 && i + 1 < m_tok.size() && m_tok[i + 1].s == "(";
            if ( isCall ? !callTainted( t, i ) : !tokenTainted( t, i ) )
                continue;
            // written, not read: an assignment's target or a declared name
            if ( i != lit && m_tok[i].var >= 0 && i + 1 < m_tok.size()
                 && ( m_tok[i + 1].s == "="
                      || ( i > 0 && m_tok[i - 1].kind == Tok::IDENT && isType( m_tok[i - 1].s ) ) ) )
                continue;
            used = true;
            if ( discreteUse( i, t, region ) )
            {
                if ( why )
                    *why = ( region ? "disc (a region's value): " : "disc: " ) + text( i );
                return ClassE::DISC;
            }
            // a factor of an angle from atan(): sin( a * 12.0 ) round the centre is whole only for a whole factor --
            // QuantumSlipstream's 12.0 moved cut a seam left of the centre, where atan() wraps (04.12.2026)
            if ( inProductWith( i, m_angle, t ) )
            {
                if ( why )
                    *why = "disc (a factor of an angle): " + text( i );
                return ClassE::DISC;
            }
            if ( !time && inProductWith( i, m_time, t ) )
            {
                time = true;
                if ( why )
                    *why = "time: " + text( i );
            }
        }
        return !used ? ClassE::UNUSED : time ? ClassE::TIME
                                             : ClassE::CONT;
    }

    /**  True for the shared helpers whose constants are not a scene's own: hashing, noise, colour conversion, the
     * photo lookups, the house finish, the rhythm clocks.
     *
     * @param f  The function's name. (in)
     *
     * @return
     *   True for a helper.
     **/
    static bool helperFunc( const std::string &f )
    {
        std::string l = f;
        for ( char &c : l )
            c = static_cast<char>( tolower( static_cast<unsigned char>( c ) ) );
        static const char *Parts[] = { "hash", "noise", "rand", "fbm", "perlin", "simplex",
                                       "worley", "voronoi", "finish", "screenp", "luma", "hsv",
                                       "rgb", "hue", "sat", "mirror", "palette", "rot2",
                                       "rhy", "grade", "srgb", "dither", "photo", "depth",
                                       "relief", "glowcolour", "neonof", "texgrad", "texedge", "texheight",
                                       "imgscroll", "tonemap", "voice", "light" };
        for ( const char *p : Parts )
            if ( l.find( p ) != std::string::npos )
                return true;
        return l.rfind( "img", 0 ) == 0;
    }

    /**  True for a hash or a random function by its name: not continuous in its argument.
     *
     * @param f  The function's name. (in)
     *
     * @return
     *   True for such a function.
     **/
    static bool hashName( const std::string &f )
    {
        std::string l = f;
        for ( char &c : l )
            c = static_cast<char>( tolower( static_cast<unsigned char>( c ) ) );
        return l.find( "hash" ) != std::string::npos || l.find( "rand" ) != std::string::npos;
    }
    /**  True for a sine or a cosine scaled by a huge factor, fract( sin( id * 12.9898 ) * 43758.5453 ): a hash written
     * out where it is used, no wave.
     *
     * @param fn  The function name's token (the bracket follows it). (in)
     *
     * @return
     *   True for such a call.
     **/
    bool inlineHash( size_t fn ) const
    {
        if ( m_tok[fn].s != "sin" && m_tok[fn].s != "cos" )
            return false;
        auto huge = [&]( size_t q )
        {
            return q < m_tok.size() && m_tok[q].kind == Tok::NUMBER && std::fabs( atof( m_tok[q].s.c_str() ) ) >= 100.0;
        };
        const size_t close = match( fn + 1 );
        if ( close != std::string::npos && close + 2 < m_tok.size() && m_tok[close + 1].s == "*" && huge( close + 2 ) )
            return true;
        return fn >= 2 && m_tok[fn - 1].s == "*" && huge( fn - 2 );
    }
    /**  True for a shared helper whose result is bounded however its argument grows (noise, hash, fbm, colour).
     *
     * @param f  The function's name. (in)
     *
     * @return
     *   True for such a helper.
     **/
    static bool boundedHelper( const std::string &f )
    {
        std::string l = f;
        for ( char &c : l )
            c = static_cast<char>( tolower( static_cast<unsigned char>( c ) ) );
        static const char *Parts[] = { "hash", "noise", "rand", "fbm", "perlin", "simplex", "worley", "voronoi",
                                       "hsv", "rgb", "luma", "palette", "img" };
        for ( const char *p : Parts )
            if ( l.find( p ) != std::string::npos )
                return true;
        return false;
    }
    /**  True for a value worth moving: not an epsilon, not huge, not structural, not a known constant, not a hash's.
     *
     * @param v     The value. (in)
     * @param text  Its spelling. (in)
     *
     * @return
     *   True if it may be a candidate.
     **/
    static bool interestingValue( double v, const std::string &text )
    {
        const double a = std::fabs( v );
        if ( a < 0.02 || a >= 100.0 )
            return false;
        static const double Fixed[] = { 0.5, 1.0, 2.0, 3.14159, 6.28318, 1.5708, 0.7854, 0.31831,
                                        0.15915, 0.299, 0.587, 0.114, 0.2126, 0.7152, 0.0722, 0.3333,
                                        1.41421, 0.70711, 2.71828, 1.0472, 0.5236, 2.0944, 4.18879 };
        for ( double f : Fixed )
            if ( std::fabs( a - f ) < 2e-4 * std::max( 1.0, f ) )
                return false;
        const size_t dot = text.find( '.' );
        if ( dot != std::string::npos )
        {
            size_t digits = 0;
            for ( size_t k = dot + 1; k < text.size() && isdigit( static_cast<unsigned char>( text[k] ) ); ++k )
                ++digits;
            if ( digits > 4 )
                return false;
        }
        return true;
    }
};

} // namespace modscan
