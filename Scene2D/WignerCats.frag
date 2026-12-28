#version 330 core
/*****************************************************************************\
 *                              WignerCats.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WIGNER CATS: the phase space of a quantum particle that is in many places at once.
 *
 *  Every place is a round hill; and between any two hills, exactly in the middle, there lies a field of ripples
 *  that no hill has made alone, heights and hollows below zero, their crests along the line between the two, the
 *  finer the further the hills are apart (Schroedinger's cat, drawn by Wigner's function).  The hills circle, each
 *  at its own pace, so every ripple field turns with its pair, runs across itself and swells or thins.  The
 *  landscape is cut into terraces like layers of paper: above zero one world, below zero the other.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance     -> the hills' circling (integrated)
 *    audioHarmAdvance -> the ripples run across themselves (integrated)
 *    audioMidSlow     -> how high the ripples go against the hills
 *    audioSwell       -> the depth of the terraces' shadows
 *
 *  Knobs: grainP (the quantum: how broad the hills and the ripples are), roamP (how far the hills circle), stepP
 *  (how many terraces), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioMidSlow;     ///< The middle band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float grainP; ///< Grain knob: the quantum: how broad the hills and the ripples are.
uniform float roamP;  ///< Roam knob: how far the hills circle.
uniform float stepP;  ///< Step knob: how many terraces.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
}
/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
}
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
}
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
}
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}
/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  Which way a photo's mean colour lies from grey: its direction is the hue, its length the saturation.
 *
 * @param m  The mean colour. (in)
 *
 * @return
 *   The way, at most 1 long.
 *
 * Smooth in the colour everywhere, grey and black included, where a hue is noise.
 **/
vec2 famWay( vec3 m )
{
    return vec2( m.r - 0.5 * ( m.g + m.b ), 0.8660254 * ( m.g - m.b ) ) / max( max( m.r, max( m.g, m.b ) ), 0.1 );
}

/**  The hue the scene is built on, steady beside a running picture: the hue knob's, drawn toward the hue of the
 * picture's mean by at most a tenth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull grows with the part of the mean's colour that stands square to the knob's hue, so it is nothing at grey,
 * nothing where the two are opposite, and never changes sides in one frame.
 **/
float famHue()
{
    vec2  w = mix( famWay( textureLod( tex1, vec2( 0.5 ), 12.0 ).rgb ),
                   famWay( textureLod( tex0, vec2( 0.5 ), 12.0 ).rgb ), interpolation );
    float away = w.y * cos( hueP ) - w.x * sin( hueP );
    return fract( ( hueP + 0.9 * away / ( 0.45 + abs( away ) ) ) / 6.2831853 + 2.0 );
}

/**  A colour of the family: t walks the neighbouring hues (a tenth of the circle around the base), at a fixed
 * saturation and full value.
 *
 * @param h  The family's hue (famHue()). (in)
 * @param t  Where in the family, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famCol( float h, float t )
{
    return hsv2rgb( vec3( fract( h + 0.1 * ( t - 0.5 ) ), 0.7 * gFamSat, 1.0 ) );
}

/**  A family colour lifted toward warm white light: the highlights and cores of glowing things.
 *
 * @param h  The family's hue. (in)
 * @param t  Where in the family, 0..1. (in)
 * @param w  How far toward warm white, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famLight( float h, float t, float w )
{
    return mix( famCol( h, t ), vec3( 1.0, 0.93, 0.82 ), clamp( w, 0.0, 1.0 ) );
}

uniform vec3 startSeed; ///< Three random numbers of this appearance.
/**  A hill's middle: one in every cell of a wide grid, on a circle of its own.
 *
 * @param c  The cell. (in)
 *
 * @return
 *   The place, in cells.
 **/
vec2 hillAt( vec2 c )
{
    vec2  h = hash22( c + 7.5 );
    float an = ( 0.5 + 0.5 * h.x ) * ( 0.15 * sceneTime + 0.3 * audioAdvance ) * ( h.y < 0.5 ? 1.0 : -1.0 )
               + 6.2831853 * fract( h.x * 13.7 + h.y );
    return c + 0.5 + ( 0.2 + 0.22 * clamp( roamP, 0.0, 1.0 ) ) * ( 0.7 + 0.3 * h.y ) * vec2( cos( an ), sin( an ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    const float Cells = 1.75; // cells over the picture's height
    vec2        p = rot2( 0.015 * sceneTime + 6.2831853 * startSeed.x ) * screenP() * Cells
                    + 0.03 * vec2( sceneTime, -0.7 * sceneTime ) + 40.0 * startSeed.yz;
    vec2        g = floor( p + 0.5 ), at[16];
    float       quant = 0.044 + 0.024 * clamp( grainP, 0.0, 1.0 ); // Planck's constant in this landscape
    float       ripples = 0.95 + 0.4 * clamp( audioMidSlow, 0.0, 1.0 );
    float       high = 0.0, own1[16];
    vec2        rise = vec2( 0.0 );
    for ( int i = 0; i < 16; ++i )
    {
        at[i] = hillAt( g + vec2( float( i % 4 ) - 2.0, float( i / 4 ) - 2.0 ) );
        own1[i] = hash21( g + vec2( float( i % 4 ), float( i / 4 ) ) + 3.3 );
        vec2  d = p - at[i];
        float e = exp( -dot( d, d ) / quant );
        high += e;
        rise -= 2.0 * d / quant * e;
    }
    for ( int i = 0; i < 15; ++i )
    {
        for ( int j = i + 1; j < 16; ++j )
        {
            vec2  d = p - 0.5 * ( at[i] + at[j] );
            float e = dot( d, d ) / quant;
            if ( e > 5.0 )
                continue;
            vec2  apart = at[i] - at[j];
            float far1 = length( apart ), wave = 1.0 / quant;
            if ( far1 > 1.62 )
                continue;
            // pairs too far apart would ripple finer than the eye likes: they fade out
            float amp = ripples * smoothstep( 1.62, 1.15, far1 ) * ( exp( -e ) - 0.0067 );
            float turn = wave * ( d.x * apart.y - d.y * apart.x ) + 1.7 * audioHarmAdvance + 0.5 * sceneTime
                         + 6.2831853 * ( own1[i] + own1[j] );
            float c = cos( turn ), s = sin( turn );
            high += amp * c;
            rise += amp * ( -2.0 * d / quant * c - s * wave * vec2( apart.y, -apart.x ) );
        }
    }
    // terraces
    float steps = 2.6 + 1.6 * clamp( stepP, 0.0, 1.0 );
    float h = steps * high / ( 1.0 + 0.35 * abs( high ) ) + 0.5, k = floor( h ), f = h - k;
    float slope = steps * length( rise ) / pow( 1.0 + 0.35 * abs( high ), 2.0 );
    float px = max( slope * Cells / resolution.y, 1e-4 ); // a pixel's share of a terrace
    float fh = famHue();
    vec3  col = vec3( 0.0 );
    for ( int i = 0; i < 2; ++i )
    {
        float n = i == 0 ? k : k - 1.0; // the terrace, and the one below it for the edge's pixel
        float edge = i == 0 ? 1.0 : 1.0 - smoothstep( 0.0, 1.5 * px, f );
        if ( edge <= 0.0 )
            break;
        float who = hash11( n * 1.3 + 11.7 );
        vec3  photo = richOf(
            0.5
                + rot2( 2.4 * n )
                      * ( 0.34 * p + 0.03 * n * vec2( cos( 0.05 * sceneTime + n ), sin( 0.05 * sceneTime + n ) ) )
                + who,
            1.9 );
        vec3 tint = n > 0.5    ? mix( famCol( fract( fh + 0.03 ), 0.4 ), famLight( fh, 0.6, 0.85 ),
                                      clamp( ( n - 1.0 ) / 2.5, 0.0, 1.0 ) )
                    : n > -0.5 ? famCol( fract( fh + 0.5 ), 0.5 ) * 0.45
                               : famCol( fract( fh + 0.42 ), 0.5 - 0.3 * n );
        vec3 c = mix( photo, tint * ( 0.22 + 1.15 * luma( photo ) ), 0.58 );
        c *= n > 0.5 ? 0.85 + 0.1 * n : n > -0.5 ? 0.7
                                                 : 0.8 - 0.1 * ( n + 1.0 );
        // the terrace above throws a shadow, the terrace's own edge catches the light
        float wide = 1.0 / max( slope, 0.5 ); // the plane's way over one terrace here
        vec2  up = rise / max( length( rise ), 1e-4 );
        float sun = dot( up, rot2( 0.015 * sceneTime + 6.2831853 * startSeed.x ) * vec2( 0.6, -0.8 ) );
        float over = i == 0 ? ( 1.0 - f ) * wide : 0.0, own = i == 0 ? f * wide : wide;
        c *= 1.0 - ( 0.3 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) ) * exp( -over / 0.05 ) * ( 0.75 - 0.25 * sun );
        c *= 1.0 + 0.3 * exp( -own / 0.02 ) * ( 0.7 + 0.5 * sun );
        col = i == 0 ? c : mix( col, c, edge );
    }
    finish( col );
}
