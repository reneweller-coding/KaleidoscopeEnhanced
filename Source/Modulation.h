//---------------------------------------------------------------------------
//                              Modulation
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Modulators that move a scene's knobs and constants while it runs (02.12.2026, docs/engine-internals.md (74)).
 *
 *  A scene rolls its knobs once per appearance and then holds them -- in a calm preset for minutes.  The modulators
 *  here move them, the way a synthesiser's LFOs and envelopes move a sound, and beyond: next to the slow sine and a
 *  drift of incommensurate sines run systems of more dimensions whose channels move together -- a Lorenz and a Thomas
 *  attractor (chaotic, never repeating, never jumping), a point running along a torus knot, four coupled Kuramoto
 *  oscillators that fall into step when the music grows intense and drift apart when it calms, a driven Duffing
 *  oscillator rocking between two wells, a point wandering over a sphere, the music itself (its swell, its energy,
 *  its brightness, the circle of its key), and the piece's form: a new pose for every section, glided into.
 *
 *  Every output is continuous by construction: the systems integrate (the music changes their speed and their
 *  parameters, never their state), the music's own channels are smoothed and slew-limited.  Outputs lie in -1..1.
 *
 *  ModPatch wires one activation: which targets (knobs, constant slots) follow which channels, how deep, with which
 *  sign; its depth fades in over the first seconds of the activation, so a patch never pops in.
 *
 *  Kept Qt- and GL-free so `Kaleidoscope.exe -q` tests the continuity with made-up music.
 *
 *  @author René Weller
 */

#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <string>
#include <vector>

namespace modulation
{

/** The music as the modulators hear it (all 0..1 except the hue, radians, unwrapped). */
struct MusicIn
{
    float arousal = 0.5f;  ///< energy
    float swell = 0.f;     ///< slow loudness build
    float level = 0.f;     ///< loudness
    float centroid = 0.5f; ///< brightness of the sound
    float chromaHue = 0.f; ///< the key's hue (radians, continuous)
    float presence = 1.f;  ///< music playing (the gate)
    int   section = 0;     ///< the section counter (a new section of the piece: a new pose for SECTION)
};

/** The modulator families. */
enum FamilyE
{
    LFO = 0,  ///< three slow sines (28..80 s)
    DRIFT,    ///< three drifts, each three incommensurate sines (never repeating within hours)
    LORENZ,   ///< the Lorenz attractor (x, y, z); the music's energy sets rho
    THOMAS,   ///< Thomas' cyclically symmetric attractor (x, y, z)
    KNOT,     ///< a point on a (p, q) torus knot (x, y, z)
    KURAMOTO, ///< four coupled phase oscillators; coupling grows with the energy
    DUFFING,  ///< a driven double-well oscillator (position, velocity)
    SPHERE,   ///< a point wandering over the unit sphere (x, y, z)
    MUSIC,    ///< swell, energy, brightness, smoothed
    CHROMA,   ///< the key's hue as a point on a circle (cos, sin)
    SECTION,  ///< a pose per section of the piece, reached over ~10 s by a critically damped spring (x, y, z)
    FAMILY_COUNT
};

/**  The channels of a family.
 *
 * @param f  The family. (in)
 *
 * @return
 *   How many outputs it has.
 **/
inline int channelsOf( int f )
{
    static const int N[FAMILY_COUNT] = { 3, 3, 3, 3, 3, 4, 2, 3, 3, 2, 3 };
    return f >= 0 && f < FAMILY_COUNT ? N[f] : 0;
}
/**  A family's name (logs, the table).
 *
 * @param f  The family. (in)
 *
 * @return
 *   Its name.
 **/
inline const char *familyName( int f )
{
    static const char *N[FAMILY_COUNT] = { "lfo", "drift", "lorenz", "thomas", "knot", "kuramoto",
                                           "duffing", "sphere", "music", "chroma", "section" };
    return f >= 0 && f < FAMILY_COUNT ? N[f] : "?";
}

/** A small deterministic random stream (the modulators never touch the scene's rand()). */
struct Rng
{
    uint32_t s = 1u; ///< State.
    /**  The next number.
     *
     * @return
     *   Uniform in 0..1.
     **/
    float next()
    {
        s ^= s << 13;
        s ^= s >> 17;
        s ^= s << 5;
        return static_cast<float>( s & 0xffffffu ) / 16777215.f;
    }
    /**  A number in a range.
     *
     * @param a  Lower end. (in)
     * @param b  Upper end. (in)
     *
     * @return
     *   Uniform in a..b.
     **/
    float in( float a, float b ) { return a + ( b - a ) * next(); }
};

/**  A soft clip into -1..1 (tanh; near 0 the identity).
 *
 * @param x  The value. (in)
 *
 * @return
 *   tanh(x).
 **/
inline float soft( float x )
{
    return std::tanh( x );
}

/** The bank: every family running at once for one scene activation. */
class Bank
{
public:
    /**  Sets every system to a fresh state from a seed (no rand(): the scene's own stream stays untouched).
     *
     * @param seed  The activation's seed. (in)
     * @param rate  The preset's speed of all modulators (1 normal, 0.5 half as fast). (in)
     **/
    void reset( uint32_t seed, float rate )
    {
        m_rng.s = seed ? seed : 0x9e3779b9u;
        m_rate = std::clamp( rate, 0.1f, 3.f );
        for ( int k = 0; k < 3; ++k )
        {
            m_lfoPh[k] = m_rng.next();
            m_lfoPer[k] = m_rng.in( 28.f, 80.f );
            for ( int j = 0; j < 3; ++j )
            {
                m_drPh[k][j] = m_rng.next();
                m_drPer[k][j] = m_rng.in( 0.8f, 1.25f ) * ( j == 0 ? 41.f : j == 1 ? 67.f
                                                                                   : 109.f );
                m_drAmp[k][j] = m_rng.in( 0.6f, 1.f );
            }
        }
        // the attractors start on their attractor: a short run from a random point
        m_lx = m_rng.in( -10.f, 10.f );
        m_ly = m_rng.in( -10.f, 10.f );
        m_lz = m_rng.in( 15.f, 35.f );
        m_tx = m_rng.in( -2.f, 2.f );
        m_ty = m_rng.in( -2.f, 2.f );
        m_tz = m_rng.in( -2.f, 2.f );
        for ( int i = 0; i < 600; ++i )
        {
            lorenzStep( 0.01f, 28.f );
            thomasStep( 0.05f, 0.19f );
        }
        m_knotP = m_rng.next() < 0.5f ? 2.f : 3.f;
        m_knotQ = m_knotP == 2.f ? 3.f : ( m_rng.next() < 0.5f ? 4.f : 5.f );
        m_knotTh = m_rng.in( 0.f, 6.2831853f );
        m_knotPer = m_rng.in( 90.f, 160.f );
        for ( int k = 0; k < 4; ++k )
        {
            m_kuPh[k] = m_rng.in( 0.f, 6.2831853f );
            m_kuW[k] = 6.2831853f / m_rng.in( 30.f, 75.f );
        }
        m_dx = m_rng.in( -1.2f, 1.2f );
        m_dv = 0.f;
        m_dPh = m_rng.in( 0.f, 6.2831853f );
        const float a = m_rng.in( 0.f, 6.2831853f ), z = m_rng.in( -1.f, 1.f ), r = std::sqrt( 1.f - z * z );
        m_sx = r * std::cos( a );
        m_sy = r * std::sin( a );
        m_sz = z;
        for ( int k = 0; k < 3; ++k )
        {
            m_spPh[k] = m_rng.next();
            m_secX[k] = m_secT[k] = m_rng.in( -0.8f, 0.8f );
            m_secV[k] = 0.f;
        }
        m_secLast = -1;
        m_first = true;
    }

    /**  Advances every system by @p dt seconds of the scene's clock.
     *
     * @param dt  Seconds (0 stands; clamped to 0.1 so a stall is no leap). (in)
     * @param m   The music. (in)
     **/
    void step( float dt, const MusicIn &m )
    {
        dt = std::clamp( dt, 0.f, 0.1f );
        // the music, smoothed (seconds), on the first step taken as it is
        auto follow = [&]( float &s, float x, float tau )
        {
            if ( m_first )
                s = x;
            else
                s += ( x - s ) * ( 1.f - std::exp( -dt / tau ) );
        };
        follow( m_ar, std::clamp( m.arousal, 0.f, 1.f ), 4.f );
        follow( m_sw, std::clamp( m.swell * m.presence, 0.f, 1.f ), 2.f );
        follow( m_lv, std::clamp( m.level * m.presence, 0.f, 1.f ), 3.f );
        follow( m_ce, std::clamp( m.centroid, 0.f, 1.f ), 3.f );
        follow( m_cc, std::cos( m.chromaHue ), 3.f );
        follow( m_cs, std::sin( m.chromaHue ), 3.f );
        m_first = false;
        // the music sets the pace of everything: calm music slows the modulators, intense music hurries them
        const float pace = m_rate * ( 0.55f + 0.9f * m_ar ) * ( 0.35f + 0.65f * std::clamp( m.presence, 0.f, 1.f ) );
        const float h = dt * pace; // seconds of modulator time
        for ( int k = 0; k < 3; ++k )
        {
            m_lfoPh[k] = wrap( m_lfoPh[k] + h / m_lfoPer[k] );
            for ( int j = 0; j < 3; ++j )
                m_drPh[k][j] = wrap( m_drPh[k][j] + h / m_drPer[k][j] );
            m_spPh[k] = wrap( m_spPh[k] + h / ( 47.f + 19.f * static_cast<float>( k ) ) );
        }
        // Lorenz: about one loop in 30 s, a wing change every few minutes; rho 24..32 with the energy
        {
            const float rho = 24.f + 8.f * m_ar;
            float       t = h * 0.022f;
            while ( t > 0.f )
            {
                const float s = std::min( t, 0.005f );
                lorenzStep( s, rho );
                t -= s;
            }
        }
        // Thomas: b near 0.19 is chaotic; a calmer piece pulls it towards 0.21 (slower, smaller loops)
        {
            const float b = 0.21f - 0.03f * m_ar;
            float       t = h * 0.6f;
            while ( t > 0.f )
            {
                const float s = std::min( t, 0.05f );
                thomasStep( s, b );
                t -= s;
            }
        }
        m_knotTh += h * 6.2831853f / m_knotPer;
        if ( m_knotTh > 6283.1853f )
            m_knotTh -= 6283.1853f; // a thousand turns: the same point (p and q are whole)
        // Kuramoto: coupling from well below the critical (about 0.08 for these rates: each its own way) to four
        // times above it (one step)
        {
            const float K = 0.01f + 0.33f * m_ar * m_ar;
            float       dph[4];
            for ( int i = 0; i < 4; ++i )
            {
                float c = 0.f;
                for ( int j = 0; j < 4; ++j )
                    c += std::sin( m_kuPh[j] - m_kuPh[i] );
                dph[i] = m_kuW[i] + K * c * 0.25f;
            }
            for ( int i = 0; i < 4; ++i )
                m_kuPh[i] = std::fmod( m_kuPh[i] + h * dph[i], 6283.1853f );
        }
        // Duffing: x'' = -delta x' + x - x^3 + gamma cos(phi) + kick; the swell pushes it over the hill
        {
            const float gamma = 0.28f + 0.14f * m_ar;
            float       t = h * 0.18f;
            while ( t > 0.f )
            {
                const float s = std::min( t, 0.02f );
                m_dPh += s * 1.2f;
                const float acc = -0.25f * m_dv + m_dx - m_dx * m_dx * m_dx + gamma * std::cos( m_dPh ) + 0.25f * m_sw;
                m_dv += s * acc;
                m_dx += s * m_dv;
                t -= s;
            }
            if ( m_dPh > 6283.1853f )
                m_dPh -= 6283.1853f;
        }
        // the sphere: turned about an axis that drifts itself (three slow sines), never off the sphere
        {
            const float wx = std::sin( 6.2831853f * m_spPh[0] ), wy = std::sin( 6.2831853f * m_spPh[1] ),
                        wz = std::sin( 6.2831853f * m_spPh[2] );
            const float wl = std::sqrt( wx * wx + wy * wy + wz * wz ) + 1e-6f;
            const float ang = h * 0.12f; // radians per second of modulator time: a quarter turn in ~13 s
            rotate( m_sx, m_sy, m_sz, wx / wl, wy / wl, wz / wl, ang );
            const float l = std::sqrt( m_sx * m_sx + m_sy * m_sy + m_sz * m_sz ) + 1e-9f;
            m_sx /= l;
            m_sy /= l;
            m_sz /= l;
        }
        // the piece's sections: each new one a new pose, reached by a critically damped spring (no overshoot, no
        // jump; about 10 s at the normal pace, never a step in the velocity either)
        {
            if ( m_secLast < 0 )
                m_secLast = m.section;
            if ( m.section != m_secLast )
            {
                m_secLast = m.section;
                for ( int k = 0; k < 3; ++k )
                    m_secT[k] = m_rng.in( -0.9f, 0.9f );
            }
            const float w = 6.2831853f / 10.f;
            float       t = h;
            while ( t > 0.f )
            {
                const float s = std::min( t, 0.02f );
                for ( int k = 0; k < 3; ++k )
                {
                    m_secV[k] += s * ( w * w * ( m_secT[k] - m_secX[k] ) - 2.f * w * m_secV[k] );
                    m_secX[k] += s * m_secV[k];
                }
                t -= s;
            }
        }
        // the music's own channels: centred, then slew-limited (at most a third of the range a second)
        {
            const float target[3] = { soft( ( m_sw - 0.2f ) * 4.f ), 2.f * m_ar - 1.f, 2.f * m_ce - 1.f };
            for ( int k = 0; k < 3; ++k )
            {
                const float cap = 0.35f * dt;
                m_mu[k] += std::clamp( target[k] - m_mu[k], -cap, cap );
            }
        }
    }

    /**  One output.
     *
     * @param f  The family. (in)
     * @param c  The channel (0 .. channelsOf(f) - 1). (in)
     *
     * @return
     *   The value, -1..1.
     **/
    float out( int f, int c ) const
    {
        const float Tau = 6.2831853f;
        switch ( f )
        {
            case LFO:
                return std::sin( Tau * m_lfoPh[c % 3] );
            case DRIFT:
            {
                const int k = c % 3;
                float     s = 0.f, a = 0.f;
                for ( int j = 0; j < 3; ++j )
                {
                    s += m_drAmp[k][j] * std::sin( Tau * m_drPh[k][j] );
                    a += m_drAmp[k][j];
                }
                return soft( 1.6f * s / a ) / soft( 1.6f );
            }
            case LORENZ:
                return c == 0 ? soft( m_lx / 15.f ) : c == 1 ? soft( m_ly / 20.f )
                                                             : soft( ( m_lz - 24.f ) / 11.f );
            case THOMAS:
                return soft( ( c == 0 ? m_tx : c == 1 ? m_ty
                                                      : m_tz )
                             / 2.6f );
            case KNOT:
            {
                const float r = 0.62f + 0.38f * std::cos( m_knotQ * m_knotTh );
                return c == 0   ? r * std::cos( m_knotP * m_knotTh )
                       : c == 1 ? r * std::sin( m_knotP * m_knotTh )
                                : std::sin( m_knotQ * m_knotTh );
            }
            case KURAMOTO:
                return std::sin( m_kuPh[c % 4] );
            case DUFFING:
                return c == 0 ? soft( m_dx / 1.3f ) : soft( m_dv / 0.9f );
            case SPHERE:
                return c == 0 ? m_sx : c == 1 ? m_sy
                                              : m_sz;
            case MUSIC:
                return m_mu[c % 3];
            case SECTION:
                return std::clamp( m_secX[c % 3], -1.f, 1.f );
            case CHROMA:
            {
                const float l = std::sqrt( m_cc * m_cc + m_cs * m_cs );
                const float g = std::min( 1.f, l * 3.f ); // a key that wanders: the circle shrinks to its centre
                return ( c == 0 ? m_cc : m_cs ) / std::max( l, 1e-3f ) * g;
            }
            default:
                return 0.f;
        }
    }

    /**  The coupled oscillators' order parameter (tests: how much they are in step).
     *
     * @return
     *   |mean of exp(i phase)|, 0 scattered .. 1 locked.
     **/
    float kuramotoOrder() const
    {
        float c = 0.f, s = 0.f;
        for ( float p : m_kuPh )
        {
            c += std::cos( p );
            s += std::sin( p );
        }
        return std::sqrt( c * c + s * s ) * 0.25f;
    }

private:
    /**  Wraps a phase into 0..1.
     *
     * @param x  The phase. (in)
     *
     * @return
     *   x - floor(x).
     **/
    static float wrap( float x ) { return x - std::floor( x ); }
    /**  One Runge-Kutta step of the Lorenz system.
     *
     * @param s    Step (Lorenz time). (in)
     * @param rho  Its rho. (in)
     **/
    void lorenzStep( float s, float rho )
    {
        auto f = [rho]( float x, float y, float z, float &dx, float &dy, float &dz )
        {
            dx = 10.f * ( y - x );
            dy = x * ( rho - z ) - y;
            dz = x * y - 2.6666667f * z;
        };
        float k1x, k1y, k1z, k2x, k2y, k2z, k3x, k3y, k3z, k4x, k4y, k4z;
        f( m_lx, m_ly, m_lz, k1x, k1y, k1z );
        f( m_lx + 0.5f * s * k1x, m_ly + 0.5f * s * k1y, m_lz + 0.5f * s * k1z, k2x, k2y, k2z );
        f( m_lx + 0.5f * s * k2x, m_ly + 0.5f * s * k2y, m_lz + 0.5f * s * k2z, k3x, k3y, k3z );
        f( m_lx + s * k3x, m_ly + s * k3y, m_lz + s * k3z, k4x, k4y, k4z );
        m_lx += s / 6.f * ( k1x + 2.f * k2x + 2.f * k3x + k4x );
        m_ly += s / 6.f * ( k1y + 2.f * k2y + 2.f * k3y + k4y );
        m_lz += s / 6.f * ( k1z + 2.f * k2z + 2.f * k3z + k4z );
    }
    /**  One Runge-Kutta step of Thomas' attractor.
     *
     * @param s  Step. (in)
     * @param b  Its damping. (in)
     **/
    void thomasStep( float s, float b )
    {
        auto f = [b]( float x, float y, float z, float &dx, float &dy, float &dz )
        {
            dx = std::sin( y ) - b * x;
            dy = std::sin( z ) - b * y;
            dz = std::sin( x ) - b * z;
        };
        float k1x, k1y, k1z, k2x, k2y, k2z, k3x, k3y, k3z, k4x, k4y, k4z;
        f( m_tx, m_ty, m_tz, k1x, k1y, k1z );
        f( m_tx + 0.5f * s * k1x, m_ty + 0.5f * s * k1y, m_tz + 0.5f * s * k1z, k2x, k2y, k2z );
        f( m_tx + 0.5f * s * k2x, m_ty + 0.5f * s * k2y, m_tz + 0.5f * s * k2z, k3x, k3y, k3z );
        f( m_tx + s * k3x, m_ty + s * k3y, m_tz + s * k3z, k4x, k4y, k4z );
        m_tx += s / 6.f * ( k1x + 2.f * k2x + 2.f * k3x + k4x );
        m_ty += s / 6.f * ( k1y + 2.f * k2y + 2.f * k3y + k4y );
        m_tz += s / 6.f * ( k1z + 2.f * k2z + 2.f * k3z + k4z );
    }
    /**  Rotates a vector about a unit axis (Rodrigues).
     *
     * @param x   Vector x. (in,out)
     * @param y   Vector y. (in,out)
     * @param z   Vector z. (in,out)
     * @param ax  Axis x. (in)
     * @param ay  Axis y. (in)
     * @param az  Axis z. (in)
     * @param a   Angle (radians). (in)
     **/
    static void rotate( float &x, float &y, float &z, float ax, float ay, float az, float a )
    {
        const float c = std::cos( a ), s = std::sin( a ), d = ax * x + ay * y + az * z;
        const float cx = ay * z - az * y, cy = az * x - ax * z, cz = ax * y - ay * x;
        x = x * c + cx * s + ax * d * ( 1.f - c );
        y = y * c + cy * s + ay * d * ( 1.f - c );
        z = z * c + cz * s + az * d * ( 1.f - c );
    }

    Rng   m_rng;                              ///< The bank's own random stream.
    float m_rate = 1.f;                       ///< The preset's speed.
    bool  m_first = true;                     ///< The first step takes the music as it is.
    float m_ar = 0.5f;                        ///< The smoothed music.
    float m_sw = 0.f;                         ///< The smoothed music.
    float m_lv = 0.f;                         ///< The smoothed music.
    float m_ce = 0.5f;                        ///< The smoothed music.
    float m_cc = 1.f;                         ///< The smoothed music.
    float m_cs = 0.f;                         ///< The smoothed music.
    float m_lfoPh[3] = {};                    ///< LFO phases, periods.
    float m_lfoPer[3] = { 40.f, 50.f, 60.f }; ///< LFO phases, periods.
    float m_drPh[3][3] = {};                  ///< Drift partials.
    float m_drPer[3][3] = {};                 ///< Drift partials.
    float m_drAmp[3][3] = {};                 ///< Drift partials.
    float m_lx = 1.f;                         ///< Lorenz state.
    float m_ly = 1.f;                         ///< Lorenz state.
    float m_lz = 20.f;                        ///< Lorenz state.
    float m_tx = 0.1f;                        ///< Thomas state.
    float m_ty = 0.f;                         ///< Thomas state.
    float m_tz = 0.f;                         ///< Thomas state.
    float m_knotP = 2.f;                      ///< The knot.
    float m_knotQ = 3.f;                      ///< The knot.
    float m_knotTh = 0.f;                     ///< The knot.
    float m_knotPer = 120.f;                  ///< The knot.
    float m_kuPh[4] = {};                     ///< Kuramoto phases, rates.
    float m_kuW[4] = {};                      ///< Kuramoto phases, rates.
    float m_dx = 1.f;                         ///< Duffing state.
    float m_dv = 0.f;                         ///< Duffing state.
    float m_dPh = 0.f;                        ///< Duffing state.
    float m_sx = 0.f;                         ///< The sphere walker.
    float m_sy = 0.f;                         ///< The sphere walker.
    float m_sz = 1.f;                         ///< The sphere walker.
    float m_spPh[3] = {};                     ///< The sphere walker.
    float m_mu[3] = {};                       ///< The music's channels.
    float m_secX[3] = {};                     ///< The section pose: position, velocity, target.
    float m_secV[3] = {};                     ///< The section pose: position, velocity, target.
    float m_secT[3] = {};                     ///< The section pose: position, velocity, target.
    int   m_secLast = -1;                     ///< The section counter at the last step.
};

/** One modulated target. */
struct Route
{
    int   target = -1;     ///< The knob (index into the scene's knob list) or the constant slot.
    bool  isConst = false; ///< A constant slot (kmodC_) instead of a knob.
    int   family = LFO;    ///< The source family.
    int   channel = 0;     ///< Its channel.
    float depth = 0.f;     ///< Knob: fraction of half its range; constant: relative change (0.15 = +-15 %).
    float sign = 1.f;      ///< +1 or -1.
};

/** The wiring of one activation. */
struct Patch
{
    std::vector<Route> routes;        ///< The routes.
    float              fadeIn = 10.f; ///< Seconds until the routes reach their depth.

    /**  Wires an activation: which knobs and constant slots follow which channels.
     *
     * @param rng      The activation's random stream. (in,out)
     * @param knobs    How many free knobs the scene has (indices 0..knobs-1). (in)
     * @param consts   How many constant slots its program has. (in)
     * @param amount   How much: 0 nothing, 1 normal, up to 2 (the preset's and the user's amount). (in)
     **/
    void wire( Rng &rng, int knobs, int consts, float amount )
    {
        routes.clear();
        if ( amount <= 0.f || knobs + consts == 0 )
            return;
        int n = static_cast<int>( std::lround( ( 1.2f + 2.3f * rng.next() ) * std::min( amount, 1.6f ) ) );
        n = std::clamp( n, 1, std::min( 5, knobs + consts ) );
        // one family drives most targets, channel by channel (a coherent motion: an attractor moves three knobs as
        // one point in space); a second may take the rest
        static const float W[FAMILY_COUNT] = { 1.f, 1.4f, 1.3f, 1.1f, 1.1f, 1.f, 0.8f, 1.2f, 0.7f, 0.4f, 1.1f };
        auto               pick = [&]()
        {
            float sum = 0.f;
            for ( float w : W )
                sum += w;
            float x = rng.next() * sum;
            for ( int f = 0; f < FAMILY_COUNT; ++f )
            {
                x -= W[f];
                if ( x <= 0.f )
                    return f;
            }
            return static_cast<int>( DRIFT );
        };
        const int first = pick();
        const int second = rng.next() < 0.35f ? pick() : first;
        // the targets: knobs and constants mixed, none twice
        std::vector<int> pool;
        for ( int k = 0; k < knobs; ++k )
            pool.push_back( k );
        for ( int c = 0; c < consts; ++c )
            pool.push_back( 1000 + c );
        for ( size_t i = pool.size(); i > 1; --i )
            std::swap( pool[i - 1], pool[static_cast<size_t>( rng.next() * static_cast<float>( i ) ) % i] );
        for ( int r = 0; r < n; ++r )
        {
            Route ro;
            ro.isConst = pool[static_cast<size_t>( r )] >= 1000;
            ro.target = ro.isConst ? pool[static_cast<size_t>( r )] - 1000 : pool[static_cast<size_t>( r )];
            ro.family = ( r < ( n + 1 ) / 2 + 1 || second == first ) ? first : second;
            ro.channel = r % channelsOf( ro.family );
            const float a = std::min( amount, 1.6f );
            ro.depth = ro.isConst ? std::min( 0.4f, ( 0.10f + 0.18f * rng.next() ) * a )
                                  : std::min( 0.9f, ( 0.28f + 0.37f * rng.next() ) * a );
            ro.sign = rng.next() < 0.5f ? -1.f : 1.f;
            routes.push_back( ro );
        }
        fadeIn = 8.f + 6.f * rng.next();
    }

    /**  How far the routes are in, at a moment of the activation.
     *
     * @param sceneTime  Seconds since the activation. (in)
     *
     * @return
     *   0 at the start, 1 after fadeIn, smooth (C1) in between.
     **/
    float ramp( float sceneTime ) const
    {
        const float x = std::clamp( ( sceneTime - 1.f ) / std::max( fadeIn, 0.1f ), 0.f, 1.f );
        return x * x * ( 3.f - 2.f * x );
    }
};

} // namespace modulation
