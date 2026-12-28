#version 330 core
/*****************************************************************************\
 *                              TextureSunThroughAmber.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE SUN THROUGH AMBER: the photo becomes a great disc of amber held against the sun: light shines through it
 *  from behind, glowing where the sun stands and scattering through the whole slab, with bubbles and flecks caught
 *  inside; the sun wanders behind the disc with the music's phase and the scattering deepens as it swells.
 *
 *  The disc is the photo, warmed and calmed toward one colour family; its brightness is the light reaching each
 *  place -- a bright core where the sun stands and a broad glow that widens with the scattering (the photo read
 *  softer the more it scatters); the bubbles are round bright and dark spots that drift slowly.  A halo surrounds
 *  the disc.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase -> the sun wanders behind the disc (integrated)
 *    audioSwell -> the scattering deepens and the glow widens
 *
 *  Knobs: sizeP (the disc's size), bubbleP (how many bubbles), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP;   ///< Size knob, 0..1.
uniform float bubbleP; ///< Bubble knob: how many bubbles, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The photo's colour calmed toward the colour family.
 *
 * @param photo  The photo's colour. (in)
 * @param fh     The family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tone( vec3 photo, float fh )
{
    float l = luma( photo );
    return mix( photo * 1.1, famCol( fh, 0.15 + 0.7 * l ) * ( 0.25 + 1.2 * l ), 0.45 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float R = 0.62 + 0.25 * clamp( sizeP, 0.0, 1.0 );
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float sa = 0.03 * sceneTime + 0.35 * audioPhase;
    vec2  sun = 0.45 * R * vec2( cos( sa ), sin( 0.8 * sa ) );
    float r = length( p );
    vec3  amber = famLight( fh, 0.8, 0.25 );
    float scatter = 1.5 + 2.0 * sw;
    vec3  body = tone( imgLod( vec2( 0.5 ) + p / ( 2.0 * R ) * vec2( 1.0, 1.0 ), scatter ), fh );
    body = mix( body, amber * ( 0.3 + 0.9 * luma( body ) ), 0.4 );
    float ds = length( p - sun );
    float core = exp( -ds * ds / 0.01 ) * 1.6;
    float glow_w = 0.25 + 0.3 * sw;
    float light = 0.25 + core + 0.9 * exp( -ds / glow_w );
    // bubbles and flecks drifting slowly in the slab
    float nb = 30.0 + 50.0 * clamp( bubbleP, 0.0, 1.0 );
    vec2  g = ( p + vec2( 0.01 * sceneTime, 0.006 * sceneTime ) ) * 9.0;
    vec2  cell = floor( g ), l = fract( g ) - 0.5;
    vec2  h = hash22( cell );
    float bub = 0.0;
    if ( h.x < nb / 100.0 )
    {
        float rb = 0.08 + 0.15 * h.y;
        float d = length( l - ( h - 0.5 ) * 0.5 );
        bub = ( 1.0 - smoothstep( rb * 0.8, rb, d ) ) * ( h.y > 0.5 ? 0.6 : -0.4 )
              + exp( -pow( ( d - rb ) / 0.02, 2.0 ) ) * 0.5;
    }
    vec3  disc = body * light * ( 1.0 + bub * 0.8 );
    float inside = 1.0 - smoothstep( R - 0.004, R + 0.004, r );
    float rim_l = exp( -pow( ( r - R ) / 0.01, 2.0 ) ) * 0.6;
    vec3  col = mix( amber * 0.25 * exp( -max( r - R, 0.0 ) * 4.0 ) * ( 0.5 + 0.7 * sw ), disc, inside );
    col += amber * rim_l * ( 0.4 + 0.6 * exp( -length( p / r * R - sun ) * 3.0 ) );
    finish( col );
}
