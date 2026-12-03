#version 330 core
/*****************************************************************************\
 *                              MandelbrotCardioidUnwrap.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MANDELBROT CARDIOID UNWRAP: the edge of the Mandelbrot set unrolled along its main cardioid -- the cardioid's
 *  boundary becomes a straight line across the frame, the bulbs that sprout from it (one at every rational angle,
 *  the big ones at 1/2, 1/3, 2/5 ...) stand on it like a frieze of domes, each crowned with its own smaller bulbs
 *  and antennae.
 *
 *  The frieze scrolls endlessly (the angle is periodic) and is mirrored about the line; the bulbs' interiors hold
 *  the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the frieze scrolls along the cardioid (integrated)
 *    audioSpread     -> how far out from the cardioid the frame reaches (wide music: the antennae too)
 *    audioKick       -> the filaments flash (light)
 *
 *  Knobs: reachP (the base reach), itersP (detail), photoP (photo share), hueP.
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
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSpread;    ///< Spectral spread, 0..1.

uniform float reachP; ///< Reach knob: the base reach, 0..1.
uniform float itersP; ///< Iters knob: detail, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float th = 6.2831853 * fract( ( p.x / 1.7777778 ) * 0.35 + 0.004 * sceneTime + 0.0015 * audioAdvance );
    vec2  e1 = vec2( cos( th ), sin( th ) ), e2 = vec2( cos( 2.0 * th ), sin( 2.0 * th ) );
    vec2  cb = 0.5 * e1 - 0.25 * e2;                                  // the cardioid's boundary
    vec2  dc = 0.5 * vec2( -e1.y, e1.x ) - 0.5 * vec2( -e2.y, e2.x ); // its derivative
    vec2  nrm = length( dc ) > 1e-5 ? normalize( vec2( dc.y, -dc.x ) ) : -e1;
    // the distance from the boundary: logarithmic, outward above the line, inward below (mirrored as |y|)
    float reach = ( 0.15 + 0.35 * clamp( reachP, 0.0, 1.0 ) ) * ( 0.8 + 0.4 * clamp( audioSpread, 0.0, 1.0 ) );
    float yy = abs( p.y ) * 2.0;
    float s = reach * ( exp( 3.0 * yy ) - 1.0 ) / ( exp( 3.0 ) - 1.0 );
    vec2  c = cb + nrm * s * ( p.y >= 0.0 ? 1.0 : -0.4 );
    int   n = 80 + int( 120.0 * clamp( itersP, 0.0, 1.0 ) );
    vec2  z = vec2( 0.0 ), dz = vec2( 0.0 );
    float esc = -1.0;
    for ( int i = 0; i < 200; ++i )
    {
        if ( i >= n )
            break;
        dz = 2.0 * vec2( z.x * dz.x - z.y * dz.y, z.x * dz.y + z.y * dz.x ) + vec2( 1.0, 0.0 );
        z = vec2( z.x * z.x - z.y * z.y, 2.0 * z.x * z.y ) + c;
        if ( dot( z, z ) > 1024.0 )
        {
            esc = float( i );
            break;
        }
    }
    vec3 col;
    vec2 uv = p * 0.6 + 0.5 + 0.02 * vec2( sin( th ), cos( th ) );
    if ( esc < 0.0 )
    {
        // inside: the photo, tinted by where on the cardioid the bulb stands
        vec3 photo = imgLod( uv, 0.5 );
        vec3 tone = imgPalette( th / 6.2831853 + 0.03 * audioPhase );
        col = mix( tone, photo * 1.2, 0.45 + 0.5 * clamp( photoP, 0.0, 1.0 ) );
    }
    else
    {
        // outside: the distance estimate draws the filaments and antennae
        float r = length( z );
        float de = 0.5 * r * log( r ) / max( length( dz ), 1e-6 );
        float px = reach * 3.0 / resolution.y;
        float fil = 1.0 - smoothstep( 0.0, px * 3.0, de );
        vec3  tone = imgPalette( 0.5 + 0.02 * esc + 0.03 * audioPhase );
        col = imgLod( uv, 2.5 ) * 0.12
              + mix( tone, vec3( 1.0 ), 0.4 ) * fil * ( 0.6 + 0.8 * clamp( audioKick, 0.0, 1.0 ) );
    }
    finish( col );
}
