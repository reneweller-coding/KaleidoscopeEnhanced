//---------------------------------------------------------------------------
//                              PhotoQuilt
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  A photo that goes on beyond its edge (25.12.2026): with patches of itself instead of its mirror image.
 *
 *  The chain labs look the photo up far outside of it.  Until this file the coordinate was mirrored back at the edge,
 *  so the edge became an axis of symmetry that no transformation had asked for, and it moved through the picture with
 *  every map.  Here the photo gets a tile of 2 x 2 photos that repeats without a seam.  Its period, two photos, is the
 *  mirror's, so whatever was continuous under the mirror (a spiral's turn is a step of two) is continuous on the tile.
 *
 *  The tile is image quilting (Efros and Freeman 2001) on a torus.  The photo itself lies in the first quarter; twelve
 *  patches of it, two thirds of its size, fill the other three.  Every patch
 *
 *  1. comes from the place of the photo that fits best what lies there already (the squared difference over the bands
 *     where they overlap, on a grid of eight texels, then on every second texel);
 *  2. is joined along the path through each band where the two differ least (dynamic programming);
 *  3. passes into it scale by scale (Burt and Adelson 1983): the detail along the path, its forms over a few cells, the
 *     broad light over the whole band.
 *
 *  A photo with one subject would turn into wallpaper: patches that hold it are avoided, so it stands once in the four
 *  quarters among its own surroundings.  Where the subject leaves too little of them, or the patches fit badly, the
 * whole photo repeats, and only its edges are joined: a strip of patches over each of the two seams, one over their
 * crossing.
 *
 *  The alpha channel (the depth, PhotoDepth.h) goes with the colours.  Free of Qt and GL, so a test can call it on
 * plain memory.  It takes a few tenths of a second on one thread (EndlessPhotos.h runs it in the background).
 *
 *  @author René Weller
 */

#pragma once

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <vector>

namespace PhotoQuilt
{

static const int   Cell = 8;           ///< Texels a side of the coarse grid the search works on.
static const int   Band = 144;         ///< The overlap of two patches at a photo of 1024 texels.
static const float SubjectCost = 0.6f; ///< What a patch full of the subject costs, in squared colour (0..1 a channel).
static const float SubjectMost = 0.1f; ///< The largest mean share of the subject in the patches before the whole
                                       ///< photo repeats instead.
static const float RoughJoint = 22.f;  ///< Joints that differ more than this (0..255) are weighed against those of the
                                       ///< whole photo repeated,
static const float RoughMore = 1.4f;   ///< which repeats if they differ this many times less.

/** What is known about the photo's subject. */
struct Subject
{
    bool  outline = false; ///< The subject is where the alpha channel is at least `thr`.
    float thr = 1.f;       ///< Its depth, 0..1.
    bool  middle = false;  ///< Only its middle is known: a disc round it.
    float u = 0.5f;        ///< The middle, texture coordinates.
    float v = 0.5f;        ///< The middle, texture coordinates (up, as the rows of the photo).
};

/** The tile. */
struct Tile
{
    int                  w = 0;         ///< Width in texels, two photos (0: no tile).
    int                  h = 0;         ///< Height in texels, two photos.
    bool                 whole = false; ///< The whole photo repeats.
    float                joint = 0.f;   ///< How far two patches differ along their joints, 0..255.
    float                share = 0.f;   ///< The mean share of the subject in the patches.
    std::vector<uint8_t> px;            ///< Four bytes a texel, channels and row order as the photo's.
};

/** The four sides of a patch. */
enum SideE
{
    LEFT,
    RIGHT,
    LOW,
    HIGH,
    SIDES
};

/** How far a path may run into its band at one place.  A patch that lay down before ends there in the open, on a
 * straight line; the new one has to begin where that end is hidden under it. */
struct Limit
{
    int side; ///< The band.
    int at;   ///< The place along it, texels from the patch's left or lower edge.
    int most; ///< The most texels from the patch's edge.
};

/** Where a patch goes, and how far it lies over what is there already. */
struct Place
{
    int                x = 0;            ///< Left edge on the canvas, texels (it wraps round).
    int                y = 0;            ///< Lower edge on the canvas, texels (it wraps round).
    int                w = 0;            ///< Width, texels.
    int                h = 0;            ///< Height, texels.
    int                band[SIDES] = {}; ///< The overlap at each side, texels; 0: nothing lies there.
    std::vector<Limit> limits = {};      ///< What its paths have to keep to.
};

/** Where the paths of a patch begin and end: texels from its edge, by side. */
struct Ends
{
    int first[SIDES] = {}; ///< At the left or lower end of the band.
    int last[SIDES] = {};  ///< At its right or upper end.
};

/** The photo and the canvas the tile grows on. */
class Quilt
{
public:
    /**  Takes a photo.
     *
     * @param bgra    Four bytes a texel; the fourth is the depth. (in)
     * @param w       Width in texels, a multiple of Cell. (in)
     * @param h       Height in texels, a multiple of Cell. (in)
     * @param stride  Bytes from one row to the next. (in)
     * @param s       Its subject. (in)
     **/
    Quilt( const uint8_t *bgra, int w, int h, size_t stride, const Subject &s )
        : m_w( w ),
          m_h( h ),
          m_cw( w / Cell ),
          m_ch( h / Cell ),
          m_photo( static_cast<size_t>( w ) * static_cast<size_t>( h ) * 4 )
    {
        for ( int y = 0; y < h; ++y )
            std::memcpy( photoAt( 0, y ), bgra + static_cast<size_t>( y ) * stride, static_cast<size_t>( w ) * 4 );
        m_small.resize( static_cast<size_t>( m_cw ) * static_cast<size_t>( m_ch ) * 4 );
        for ( int y = 0; y < m_ch; ++y )
            for ( int x = 0; x < m_cw; ++x )
                meanOf( m_photo.data(), w, h, x * Cell, y * Cell, &m_small[cellAt( x, y ) * 4] );
        findSubject( s );
    }

    /**  Makes the tile.
     *
     * @return
     *   The tile.
     **/
    Tile make()
    {
        Tile t;
        around();
        t.share = m_patches > 0 ? m_subjectSum / static_cast<float>( m_patches ) : 0.f;
        t.joint = meanJoint();
        t.whole = t.share > SubjectMost;
        if ( t.whole || t.joint > RoughJoint )
        {
            const int            w = m_tw, h = m_th;
            std::vector<uint8_t> beside = std::move( m_out );
            repeated();
            if ( const float joint = meanJoint(); t.whole || t.joint > RoughMore * joint )
            {
                t.whole = true;
                t.joint = joint;
            }
            else
            {
                m_out = std::move( beside );
                m_tw = w;
                m_th = h;
            }
        }
        t.w = 2 * m_w;
        t.h = 2 * m_h;
        if ( m_tw == t.w )
            t.px = std::move( m_out );
        else
        {
            t.px.resize( static_cast<size_t>( t.w ) * static_cast<size_t>( t.h ) * 4 );
            const size_t row = static_cast<size_t>( m_w ) * 4;
            for ( int y = 0; y < t.h; ++y )
                for ( int k = 0; k < 2; ++k )
                    std::memcpy( &t.px[( static_cast<size_t>( y ) * 2 + static_cast<size_t>( k ) ) * row],
                                 outAt( 0, y % m_h ), row );
        }
        return t;
    }

private:
    /**  A texel of the photo.
     *
     * @param x  Column. (in)
     * @param y  Row. (in)
     *
     * @return
     *   Its four bytes.
     **/
    uint8_t *photoAt( int x, int y )
    {
        return &m_photo[( static_cast<size_t>( y ) * static_cast<size_t>( m_w ) + static_cast<size_t>( x ) ) * 4];
    }

    /**  A texel of the canvas.
     *
     * @param x  Column. (in)
     * @param y  Row. (in)
     *
     * @return
     *   Its four bytes.
     **/
    uint8_t *outAt( int x, int y )
    {
        return &m_out[( static_cast<size_t>( y ) * static_cast<size_t>( m_tw ) + static_cast<size_t>( x ) ) * 4];
    }

    /**  The number of a cell of the coarse grid.
     *
     * @param x  Column. (in)
     * @param y  Row. (in)
     *
     * @return
     *   Its index.
     **/
    size_t cellAt( int x, int y ) const
    {
        return static_cast<size_t>( y ) * static_cast<size_t>( m_cw ) + static_cast<size_t>( x );
    }

    /**  A place on a ring.
     *
     * @param a  The place, one round outside at most. (in)
     * @param n  The ring's length. (in)
     *
     * @return
     *   The place, 0..n-1.
     **/
    static int onRing( int a, int n )
    {
        return a < 0 ? a + n : ( a >= n ? a - n : a );
    }

    /**  The mean of a cell.
     *
     * @param px   Four bytes a texel. (in)
     * @param w    Width of the picture they are. (in)
     * @param h    Height of that picture. (in)
     * @param x0   Left edge of the cell (it wraps round). (in)
     * @param y0   Lower edge of the cell (it wraps round). (in)
     * @param out  The four means, 0..1. (out)
     **/
    static void meanOf( const uint8_t *px, int w, int h, int x0, int y0, float *out )
    {
        unsigned sum[4] = {};
        for ( int y = 0; y < Cell; ++y )
        {
            const uint8_t *row = px + static_cast<size_t>( onRing( y0 + y, h ) ) * static_cast<size_t>( w ) * 4;
            for ( int x = 0; x < Cell; ++x )
            {
                const uint8_t *p = row + static_cast<size_t>( onRing( x0 + x, w ) ) * 4;
                for ( int c = 0; c < 4; ++c )
                    sum[c] += p[c];
            }
        }
        for ( int c = 0; c < 4; ++c )
            out[c] = static_cast<float>( sum[c] ) / ( 255.f * Cell * Cell );
    }

    /**  Where the subject is, as a table of sums over the coarse grid (m_sums).
     *
     * @param s  What is known about it. (in)
     **/
    void findSubject( const Subject &s )
    {
        const int w = m_cw + 1;
        m_sums.assign( static_cast<size_t>( w ) * static_cast<size_t>( m_ch + 1 ), 0.f );
        m_hasSubject = s.outline || s.middle;
        for ( int y = 0; y < m_ch; ++y )
        {
            float row = 0.f;
            for ( int x = 0; x < m_cw; ++x )
            {
                if ( s.outline )
                    row += m_small[cellAt( x, y ) * 4 + 3] >= s.thr ? 1.f : 0.f;
                else if ( s.middle )
                {
                    const float du = ( static_cast<float>( x ) + 0.5f ) / static_cast<float>( m_cw ) - s.u,
                                dv = ( static_cast<float>( y ) + 0.5f ) / static_cast<float>( m_ch ) - s.v;
                    row += du * du + dv * dv < 0.2f * 0.2f ? 1.f : 0.f;
                }
                const size_t at = static_cast<size_t>( y + 1 ) * static_cast<size_t>( w )
                                  + static_cast<size_t>( x + 1 );
                m_sums[at] = m_sums[at - static_cast<size_t>( w )] + row;
            }
        }
    }

    /**  The subject's share of a rectangle of the photo.
     *
     * @param x0  Left edge, cells. (in)
     * @param y0  Lower edge, cells. (in)
     * @param x1  Right edge, cells. (in)
     * @param y1  Upper edge, cells. (in)
     *
     * @return
     *   0..1.
     **/
    float subjectIn( int x0, int y0, int x1, int y1 ) const
    {
        if ( !m_hasSubject || x1 <= x0 || y1 <= y0 )
            return 0.f;
        const auto at = [&]( int x, int y )
        { return m_sums[static_cast<size_t>( y ) * static_cast<size_t>( m_cw + 1 ) + static_cast<size_t>( x )]; };
        return ( at( x1, y1 ) - at( x0, y1 ) - at( x1, y0 ) + at( x0, y0 ) )
               / static_cast<float>( ( x1 - x0 ) * ( y1 - y0 ) );
    }

    /**  Starts a canvas with the photo in its lower left corner.
     *
     * @param w  Width, texels. (in)
     * @param h  Height, texels. (in)
     **/
    void canvas( int w, int h )
    {
        m_tw = w;
        m_th = h;
        m_out.assign( static_cast<size_t>( w ) * static_cast<size_t>( h ) * 4, 0 );
        for ( int y = 0; y < m_h; ++y )
            std::memcpy( outAt( 0, y ), photoAt( 0, y ), static_cast<size_t>( m_w ) * 4 );
        m_used.clear();
        m_subjectSum = 0.f;
        m_jointSum = m_jointLen = 0.0;
        m_patches = 0;
    }

    /** Fills the three other quarters: beside the photo, above it, and last the quarter between them, whose patches
     * cover the photo's corners. */
    void around()
    {
        canvas( 2 * m_w, 2 * m_h );
        // The overlap, a multiple of two cells; the photo's side a multiple of two patches.
        const int o = std::max( Band * std::min( m_w, m_h ) / 1024 / ( 2 * Cell ), 1 ) * 2 * Cell, half = o / 2;
        const int mw = m_w / 2 / Cell * Cell, mh = m_h / 2 / Cell * Cell;
        // The two columns (rows) of a gap between two photos, and of a stretch as long as the photo.
        const int gx[2] = { m_w - o, m_w + mw - half }, gw[2] = { mw + half + o, m_w - mw + half + o };
        const int gy[2] = { m_h - o, m_h + mh - half }, gh[2] = { mh + half + o, m_h - mh + half + o };
        const int px[2] = { 0, mw - half }, pw[2] = { mw + half, m_w - mw + half };
        const int py[2] = { 0, mh - half }, ph[2] = { mh + half, m_h - mh + half };
        const int e = o - 1;                                // the last texel of a band
        Ends      beside[2][2], above[2][2], between[2][2]; // [column][row]
        for ( int j = 0; j < 2; ++j )
            for ( int i = 0; i < 2; ++i )
            {
                Place p = { gx[i], py[j], gw[i], ph[j], { o, i == 1 ? o : 0, j == 1 ? o : 0, 0 } };
                if ( j == 1 )
                    p.limits.push_back( { i == 0 ? LEFT : RIGHT, e, beside[i][0].last[i == 0 ? LEFT : RIGHT] } );
                if ( i == 1 && j == 1 )
                    p.limits.push_back( { LOW, e, beside[0][1].last[LOW] } );
                beside[i][j] = patch( p );
            }
        for ( int j = 0; j < 2; ++j )
            for ( int i = 0; i < 2; ++i )
            {
                Place p = { px[i], gy[j], pw[i], gh[j], { i == 1 ? o : 0, 0, o, j == 1 ? o : 0 } };
                if ( i == 1 )
                    p.limits.push_back( { LOW, e, above[0][j].last[LOW] } );
                if ( i == 1 && j == 1 )
                    p.limits.push_back( { HIGH, e, above[0][1].last[HIGH] } );
                above[i][j] = patch( p );
            }
        for ( int j = 0; j < 2; ++j )
            for ( int i = 0; i < 2; ++i )
            {
                Place     p = { gx[i], gy[j], gw[i], gh[j], { o, i == 1 ? o : 0, o, j == 1 ? o : 0 } };
                const int side = i == 0 ? LEFT : RIGHT, right = gw[i] - o, high = gh[j] - o;
                p.limits.push_back( { side, e, ( j == 0 ? beside[i][1] : between[i][0] ).last[side] } );
                p.limits.push_back( { LOW, e, ( i == 0 ? above[1][0] : between[0][j] ).last[LOW] } );
                if ( i == 1 && j == 0 )
                    p.limits.push_back( { LOW, right, above[0][0].first[LOW] } );
                if ( j == 1 )
                {
                    p.limits.push_back( { side, high, beside[i][0].first[side] } );
                    p.limits.push_back( { HIGH, e, ( i == 0 ? above[1][1] : between[0][1] ).last[HIGH] } );
                }
                if ( i == 1 && j == 1 )
                    p.limits.push_back( { HIGH, right, above[0][1].first[HIGH] } );
                between[i][j] = patch( p );
            }
    }

    /** The photo as a tile of its own: patches over the seam between its left and right edge, over the one between its
     * lower and upper edge, and over their crossing. */
    void repeated()
    {
        canvas( m_w, m_h );
        // Narrower patches than those above: they have to find a place beside the subject.
        const int o = std::max( Band * std::min( m_w, m_h ) / 1536 / ( 2 * Cell ), 1 ) * 2 * Cell, half = o / 2;
        const int a = o + half; // half a strip's width: the bands and a little of the patch alone between them
        const int c = a + half; // half the size of the last patch, over the crossing
        const int n = 4;
        Place     cross = { -c, -c, 2 * c, 2 * c, { o, o, o, o } };
        for ( const bool upright : { true, false } )
        {
            const int   len = upright ? m_h : m_w, step = ( len - 2 * half ) / n / Cell * Cell;
            const SideE before = upright ? LEFT : LOW, behind = upright ? RIGHT : HIGH;
            Ends        ends;
            for ( int k = 0; k < n; ++k )
            {
                const int at = half + k * step, to = k == n - 1 ? len - half : at + step + o;
                const int low = k > 0 ? o : 0;
                Place     p;
                if ( upright )
                    p = { -a, at, 2 * a, to - at, { o, o, low, 0 } };
                else
                    p = { at, -a, to - at, 2 * a, { low, 0, o, o } };
                if ( k > 0 )
                    p.limits = { { before, o - 1, ends.last[before] }, { behind, o - 1, ends.last[behind] } };
                ends = patch( p );
                // The first and the last patch end under the one over the crossing.
                if ( k == 0 )
                    for ( const SideE s : { before, behind } )
                        cross.limits.push_back( { s, c + half, ends.first[s] + half } );
                if ( k == n - 1 )
                    for ( const SideE s : { before, behind } )
                        cross.limits.push_back( { s, c - half - 1, ends.last[s] + half } );
            }
        }
        patch( cross );
    }

    /**  Puts one patch of the photo on the canvas.
     *
     * @param p  Where it goes; its place, size and bands multiples of Cell. (in)
     *
     * @return
     *   Where its paths begin and end.
     **/
    Ends patch( const Place &p )
    {
        int sx = 0, sy = 0;
        search( p, sx, sy );
        refine( p, sx, sy );
        m_used.push_back( sx );
        m_used.push_back( sy );
        m_subjectSum += newSubject( p, sx / Cell, sy / Cell );
        ++m_patches;
        return join( p, sx, sy );
    }

    /**  How well the patches so far are joined.
     *
     * @return
     *   How far they differ from what lay there along their paths, the mean over texels and colours, 0..255.
     **/
    float meanJoint() const
    {
        return m_jointLen > 0.0 ? static_cast<float>( m_jointSum / m_jointLen ) : 0.f;
    }

    /**  The subject's share of what a patch adds to the canvas.
     *
     * @param p   The patch. (in)
     * @param cx  Its place in the photo, cells. (in)
     * @param cy  Its place in the photo, cells. (in)
     *
     * @return
     *   0..1.
     **/
    float newSubject( const Place &p, int cx, int cy ) const
    {
        const auto half = []( int texels )
        { return texels / Cell / 2; };
        return subjectIn( cx + half( p.band[LEFT] ), cy + half( p.band[LOW] ),
                          cx + p.w / Cell - half( p.band[RIGHT] ), cy + p.h / Cell - half( p.band[HIGH] ) );
    }

    /**  The place of the photo that fits best, on the coarse grid.
     *
     * @param p   The patch. (in)
     * @param sx  Left edge of the place, texels. (out)
     * @param sy  Lower edge of the place, texels. (out)
     **/
    void search( const Place &p, int &sx, int &sy )
    {
        // What lies in the bands, row by row, in runs of cells.
        const int w = p.w / Cell, h = p.h / Cell;
        int       band[SIDES];
        for ( int s = 0; s < SIDES; ++s )
            band[s] = p.band[s] / Cell;
        /** Cells of the bands that lie side by side. */
        struct RunS
        {
            int    x, y, n; ///< Where they begin in the patch, and how many there are.
            size_t at;      ///< Where their colours begin in m_ref.
        };
        std::vector<RunS> runs;
        m_ref.clear();
        int  cells = 0;
        auto run = [&]( int x, int y, int n )
        {
            if ( n <= 0 )
                return;
            runs.push_back( { x, y, n, m_ref.size() } );
            m_ref.resize( m_ref.size() + static_cast<size_t>( n ) * 4 );
            for ( int i = 0; i < n; ++i )
                meanOf( m_out.data(), m_tw, m_th, onRing( p.x + ( x + i ) * Cell, m_tw ),
                        onRing( p.y + y * Cell, m_th ), &m_ref[runs.back().at + static_cast<size_t>( i ) * 4] );
            cells += n;
        };
        for ( int y = 0; y < h; ++y )
            if ( y < band[LOW] || y >= h - band[HIGH] )
                run( 0, y, w );
            else
            {
                run( 0, y, band[LEFT] );
                run( w - band[RIGHT], y, band[RIGHT] );
            }
        float best = 1e30f;
        for ( int cy = 0; cy + h <= m_ch; ++cy )
            for ( int cx = 0; cx + w <= m_cw; ++cx )
            {
                float again = 1.f; // not the same place twice, if another one is nearly as good
                for ( size_t i = 0; i + 1 < m_used.size(); i += 2 )
                    if ( std::abs( m_used[i] - cx * Cell ) < 80 && std::abs( m_used[i + 1] - cy * Cell ) < 80 )
                        again += 0.25f;
                float       sum = SubjectCost * newSubject( p, cx, cy ) * static_cast<float>( cells );
                const float limit = best / again;
                for ( const RunS &r : runs )
                {
                    const float *a = &m_small[cellAt( cx + r.x, cy + r.y ) * 4], *b = &m_ref[r.at];
                    float        e = 0.f;
                    for ( int i = 0; i < r.n * 4; ++i )
                        e += ( a[i] - b[i] ) * ( a[i] - b[i] );
                    sum += e;
                    if ( sum >= limit )
                        break;
                }
                if ( sum < limit )
                {
                    best = sum * again;
                    sx = cx * Cell;
                    sy = cy * Cell;
                }
            }
    }

    /**  The same around the place found, to the second texel.
     *
     * @param p   The patch. (in)
     * @param sx  Left edge of the place in the photo, texels. (in,out)
     * @param sy  Lower edge of the place in the photo, texels. (in,out)
     **/
    void refine( const Place &p, int &sx, int &sy )
    {
        const int cx = sx, cy = sy, step = 4;
        int64_t   best = INT64_MAX;
        for ( int dy = -Cell + 2; dy < Cell; dy += 2 )
            for ( int dx = -Cell + 2; dx < Cell; dx += 2 )
            {
                const int x0 = cx + dx, y0 = cy + dy;
                if ( x0 < 0 || y0 < 0 || x0 + p.w > m_w || y0 + p.h > m_h )
                    continue;
                int64_t sum = 0;
                for ( int y = 0; y < p.h && sum < best; y += step )
                {
                    const uint8_t *a = photoAt( x0, y0 + y ), *b = outAt( 0, onRing( p.y + y, m_th ) );
                    const bool     all = y < p.band[LOW] || y >= p.h - p.band[HIGH];
                    int            e = 0;
                    for ( int x = 0; x < p.w; x += step )
                    {
                        if ( !all && x >= p.band[LEFT] && x < p.w - p.band[RIGHT] )
                            continue;
                        const uint8_t *q = b + static_cast<size_t>( onRing( p.x + x, m_tw ) ) * 4;
                        for ( int c = 0; c < 3; ++c )
                        {
                            const int d = a[x * 4 + c] - q[c];
                            e += d * d;
                        }
                    }
                    sum += e;
                }
                if ( sum < best )
                {
                    best = sum;
                    sx = x0;
                    sy = y0;
                }
            }
    }

    /**  The path through a band along which the patch and what lies there differ least.
     *
     * @param p     The patch. (in)
     * @param sx    Its place in the photo. (in)
     * @param sy    Its place in the photo. (in)
     * @param side  The band's side. (in)
     *
     * @return
     *   For every row (column) of the patch how far from its edge the path runs, texels; empty without a band.
     **/
    std::vector<int> cut( const Place &p, int sx, int sy, int side )
    {
        const int  w = p.band[side];
        const bool upright = side == LEFT || side == RIGHT;
        const int  n = upright ? p.h : p.w;
        if ( w <= 0 )
            return {};
        const size_t       wide = static_cast<size_t>( w );
        std::vector<float> cost( wide * static_cast<size_t>( n ) );
        for ( int i = 0; i < n; ++i )
        {
            float *row = &cost[static_cast<size_t>( i ) * wide];
            for ( int k = 0; k < w; ++k )
            {
                const int      in = side == RIGHT ? p.w - 1 - k : ( side == HIGH ? p.h - 1 - k : k );
                const int      x = upright ? in : i, y = upright ? i : in;
                const uint8_t *a = photoAt( sx + x, sy + y ),
                              *b = outAt( onRing( p.x + x, m_tw ), onRing( p.y + y, m_th ) );
                int e = 6;
                for ( int c = 0; c < 3; ++c )
                    e += ( a[c] - b[c] ) * ( a[c] - b[c] );
                row[k] = static_cast<float>( e );
            }
            for ( const Limit &l : p.limits )
                if ( l.side == side && l.at == i )
                    for ( int k = std::max( l.most, 0 ) + 1; k < w; ++k )
                        row[k] += 1e12f;
            const float *up = row - wide;
            for ( int k = 0; k < w && i > 0; ++k )
            {
                float m = up[k];
                if ( k > 0 )
                    m = std::min( m, up[k - 1] );
                if ( k < w - 1 )
                    m = std::min( m, up[k + 1] );
                row[k] += m;
            }
        }
        std::vector<int> path( static_cast<size_t>( n ) );
        const float     *last = &cost[static_cast<size_t>( n - 1 ) * wide];
        int              k = static_cast<int>( std::min_element( last, last + w ) - last );
        for ( int i = n - 1; i >= 0; --i )
        {
            const float *row = &cost[static_cast<size_t>( i ) * wide];
            int          to = k;
            if ( i < n - 1 )
                for ( const int j : { k - 1, k + 1 } )
                    if ( j >= 0 && j < w && row[j] < row[to] )
                        to = j;
            k = to;
            path[static_cast<size_t>( i )] = k;
            const int      in = side == RIGHT ? p.w - 1 - k : ( side == HIGH ? p.h - 1 - k : k );
            const int      x = upright ? in : i, y = upright ? i : in;
            const uint8_t *a = photoAt( sx + x, sy + y ),
                          *b = outAt( onRing( p.x + x, m_tw ), onRing( p.y + y, m_th ) );
            m_jointSum += std::abs( a[0] - b[0] ) + std::abs( a[1] - b[1] ) + std::abs( a[2] - b[2] );
            m_jointLen += 3.0;
        }
        return path;
    }

    /**  A picture without its detail (its cells' means), and its broad light (those means, blurred).
     *
     * @param px   Four floats a texel. (in)
     * @param w    Width, a multiple of Cell. (in)
     * @param h    Height, a multiple of Cell. (in)
     * @param cells  The means, four floats a cell. (out)
     * @param out    The broad light, four floats a cell. (out)
     **/
    void light( const std::vector<float> &px, int w, int h, std::vector<float> &cells, std::vector<float> &out )
    {
        const int cw = w / Cell, ch = h / Cell;
        out.assign( static_cast<size_t>( cw ) * static_cast<size_t>( ch ) * 4, 0.f );
        for ( int y = 0; y < h; ++y )
        {
            const float *p = &px[static_cast<size_t>( y ) * static_cast<size_t>( w ) * 4];
            float       *o = &out[static_cast<size_t>( y / Cell ) * static_cast<size_t>( cw ) * 4];
            for ( int x = 0; x < cw; ++x )
                for ( int i = 0; i < Cell; ++i )
                    for ( int c = 0; c < 4; ++c )
                        o[x * 4 + c] += p[( x * Cell + i ) * 4 + c] / ( Cell * Cell );
        }
        cells = out;
        // Three passes of a box of five cells each way: a bell of about three cells.
        std::vector<float> line( static_cast<size_t>( std::max( cw, ch ) ) * 4 );
        const auto         blur = [&]( float *at, int n, int step )
        {
            for ( int pass = 0; pass < 3; ++pass )
            {
                for ( int i = 0; i < n; ++i )
                    for ( int c = 0; c < 4; ++c )
                    {
                        float s = 0.f;
                        for ( int k = -2; k <= 2; ++k )
                            s += at[std::clamp( i + k, 0, n - 1 ) * step + c];
                        line[static_cast<size_t>( i * 4 + c )] = 0.2f * s;
                    }
                for ( int i = 0; i < n; ++i )
                    for ( int c = 0; c < 4; ++c )
                        at[i * step + c] = line[static_cast<size_t>( i * 4 + c )];
            }
        };
        for ( int y = 0; y < ch; ++y )
            blur( &out[static_cast<size_t>( y ) * static_cast<size_t>( cw ) * 4], cw, 4 );
        for ( int x = 0; x < cw; ++x )
            blur( &out[static_cast<size_t>( x ) * 4], ch, cw * 4 );
    }

    /**  Puts a patch down: its detail up to the paths, its broad light spread over the bands.
     *
     * @param p   The patch. (in)
     * @param sx  Its place in the photo. (in)
     * @param sy  Its place in the photo. (in)
     *
     * @return
     *   Where the paths begin and end.
     **/
    Ends join( const Place &p, int sx, int sy )
    {
        std::vector<int> path[SIDES];
        for ( int s = 0; s < SIDES; ++s )
            path[s] = cut( p, sx, sy, s );
        Ends ends;
        for ( int s = 0; s < SIDES; ++s )
            if ( !path[s].empty() )
            {
                ends.first[s] = path[s].front();
                ends.last[s] = path[s].back();
            }
        const size_t n = static_cast<size_t>( p.w ) * static_cast<size_t>( p.h ) * 4;
        m_new.resize( n );
        m_old.resize( n );
        for ( int y = 0; y < p.h; ++y )
        {
            const uint8_t *a = photoAt( sx, sy + y ), *b = outAt( 0, onRing( p.y + y, m_th ) );
            float         *to = &m_new[static_cast<size_t>( y ) * static_cast<size_t>( p.w ) * 4],
                  *was = &m_old[static_cast<size_t>( y ) * static_cast<size_t>( p.w ) * 4];
            const bool all = y < p.band[LOW] || y >= p.h - p.band[HIGH];
            for ( int x = 0; x < p.w; ++x )
            {
                const bool     have = all || x < p.band[LEFT] || x >= p.w - p.band[RIGHT];
                const uint8_t *q = b + static_cast<size_t>( onRing( p.x + x, m_tw ) ) * 4;
                for ( int c = 0; c < 4; ++c )
                {
                    to[x * 4 + c] = a[x * 4 + c];
                    was[x * 4 + c] = have ? q[c] : a[x * 4 + c];
                }
            }
        }
        light( m_new, p.w, p.h, m_formNew, m_lightNew );
        light( m_old, p.w, p.h, m_formOld, m_lightOld );
        // How far the patch has come at a place this far from an edge: around the path, wide texels in all, never
        // beyond the band; and evenly over the whole band.
        const auto ramp = [&]( int side, int in, int along, float wide )
        {
            if ( path[side].empty() )
                return 1.f;
            const float at = static_cast<float>( path[side][static_cast<size_t>( along )] );
            const float lo = std::max( at - 0.5f * wide, 0.f ),
                        hi = std::min( at + 0.5f * wide, static_cast<float>( p.band[side] ) );
            const float t = std::clamp( ( static_cast<float>( in ) + 0.5f - lo ) / std::max( hi - lo, 1.f ), 0.f, 1.f );
            return t * t * ( 3.f - 2.f * t );
        };
        const auto soft = [&]( int side, int in )
        {
            const float t = p.band[side] > 0
                                ? std::min( ( static_cast<float>( in ) + 0.5f ) / static_cast<float>( p.band[side] ),
                                            1.f )
                                : 1.f;
            return t * t * ( 3.f - 2.f * t );
        };
        const int cw = p.w / Cell, ch = p.h / Cell;
        for ( int y = 0; y < p.h; ++y )
        {
            uint8_t     *out = outAt( 0, onRing( p.y + y, m_th ) );
            const float *a = &m_new[static_cast<size_t>( y ) * static_cast<size_t>( p.w ) * 4],
                        *b = &m_old[static_cast<size_t>( y ) * static_cast<size_t>( p.w ) * 4];
            const float fy = std::clamp( ( static_cast<float>( y ) + 0.5f ) / Cell - 0.5f, 0.f,
                                         static_cast<float>( ch - 1 ) );
            const int   y0 = std::min( static_cast<int>( fy ), std::max( ch - 2, 0 ) ), y1 = std::min( y0 + 1, ch - 1 );
            const float ty = fy - static_cast<float>( y0 );
            const float soft_y = soft( LOW, y ) * soft( HIGH, p.h - 1 - y );
            for ( int x = 0; x < p.w; ++x )
            {
                const int   xr = p.w - 1 - x, yh = p.h - 1 - y;
                const float l = soft_y * soft( LEFT, x ) * soft( RIGHT, xr );
                uint8_t    *to = out + static_cast<size_t>( onRing( p.x + x, m_tw ) ) * 4;
                if ( l >= 1.f )
                {
                    std::memcpy( to, photoAt( sx + x, sy + y ), 4 );
                    continue;
                }
                const auto all = [&]( float wide )
                {
                    return ramp( LEFT, x, y, wide ) * ramp( RIGHT, xr, y, wide ) * ramp( LOW, y, x, wide )
                           * ramp( HIGH, yh, x, wide );
                };
                const float d = all( 4.f ), f = all( 28.f );
                const float fx = std::clamp( ( static_cast<float>( x ) + 0.5f ) / Cell - 0.5f, 0.f,
                                             static_cast<float>( cw - 1 ) );
                const int   x0 = std::min( static_cast<int>( fx ), std::max( cw - 2, 0 ) ),
                            x1 = std::min( x0 + 1, cw - 1 );
                const float tx = fx - static_cast<float>( x0 );
                const float w00 = ( 1.f - tx ) * ( 1.f - ty ), w10 = tx * ( 1.f - ty ), w01 = ( 1.f - tx ) * ty,
                            w11 = tx * ty;
                const int   i00 = ( y0 * cw + x0 ) * 4, i10 = ( y0 * cw + x1 ) * 4, i01 = ( y1 * cw + x0 ) * 4,
                            i11 = ( y1 * cw + x1 ) * 4;
                for ( int c = 0; c < 4; ++c )
                {
                    const auto at = [&]( const std::vector<float> &g )
                    {
                        return w00 * g[static_cast<size_t>( i00 + c )] + w10 * g[static_cast<size_t>( i10 + c )]
                               + w01 * g[static_cast<size_t>( i01 + c )] + w11 * g[static_cast<size_t>( i11 + c )];
                    };
                    const float fa = at( m_formNew ), fb = at( m_formOld ), la = at( m_lightNew ),
                                lb = at( m_lightOld );
                    const float v = ( a[x * 4 + c] - fa ) * d + ( b[x * 4 + c] - fb ) * ( 1.f - d ) // the detail
                                    + ( fa - la ) * f + ( fb - lb ) * ( 1.f - f )                   // the forms
                                    + la * l + lb * ( 1.f - l );                                    // the light
                    to[c] = static_cast<uint8_t>( std::clamp( v + 0.5f, 0.f, 255.f ) );
                }
            }
        }
        return ends;
    }

    int                  m_w;                  ///< Width of the photo, texels.
    int                  m_h;                  ///< Height of the photo, texels.
    int                  m_cw;                 ///< Width of the coarse grid, cells.
    int                  m_ch;                 ///< Height of the coarse grid, cells.
    std::vector<uint8_t> m_photo;              ///< The photo, four bytes a texel, no gaps between the rows.
    std::vector<float>   m_small;              ///< The means of its cells, four floats each, 0..1.
    std::vector<float>   m_sums;               ///< The subject's cells, summed up from the lower left corner.
    bool                 m_hasSubject = false; ///< Whether anything is known about a subject.
    int                  m_tw = 0;             ///< Width of the canvas, texels.
    int                  m_th = 0;             ///< Height of the canvas, texels.
    std::vector<uint8_t> m_out;                ///< The canvas, four bytes a texel.
    std::vector<int>     m_used;               ///< The places taken so far, x and y in turn, texels.
    float                m_subjectSum = 0.f;   ///< The subject's shares of the patches so far, summed up.
    double m_jointSum = 0.0; ///< How far the patches and what lay there differ along the paths, summed up.
    double               m_jointLen = 0.0;     ///< Over how many texels, times three colours.
    int                  m_patches = 0;        ///< How many patches lie on the canvas.
    std::vector<float>   m_ref;                ///< search(): what lies in the bands.
    std::vector<float>   m_new;                ///< join(): the patch.
    std::vector<float>   m_old;                ///< join(): what lies there, the patch where nothing does.
    std::vector<float>   m_formNew;            ///< join(): the patch without its detail.
    std::vector<float>   m_formOld;            ///< join(): what lies there, without its detail.
    std::vector<float>   m_lightNew;           ///< join(): the patch's broad light.
    std::vector<float>   m_lightOld;           ///< join(): that of what lies there.
};

/**  The tile a photo goes on with beyond its edge.
 *
 * @param bgra    The photo, four bytes a texel (any order of the colours); the fourth is its depth. (in)
 * @param w       Width in texels. (in)
 * @param h       Height in texels. (in)
 * @param stride  Bytes from one row to the next. (in)
 * @param s       What is known about its subject. (in)
 *
 * @return
 *   The tile; empty for a photo whose sides are no multiples of 64 or shorter than 256.
 **/
inline Tile build( const uint8_t *bgra, int w, int h, size_t stride, const Subject &s )
{
    if ( !bgra || w < 256 || h < 256 || w % 64 != 0 || h % 64 != 0 )
        return {};
    return Quilt( bgra, w, h, stride, s ).make();
}

} // namespace PhotoQuilt
