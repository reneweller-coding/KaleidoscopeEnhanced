#version 330 core
/*****************************************************************************\
 *                              GlassMarbleCascade.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GLASS MARBLE CASCADE: a stream of glass marbles pouring through the frame without a floor -- a close-packed
 *  river of spheres sliding down and across, each one a little lens that turns the photo behind it upside down and
 *  shrinks it, with a bright highlight and a darker rim where the glass bends the light away.
 *
 *  The marbles jostle and roll as they pour; the stream keeps flowing with the music's drive.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the stream pours (integrated: the music's drive)
 *    audioPhase      -> the marbles roll (integrated)
 *    audioKick       -> the highlights flash (light)
 *
 *  Knobs: sizeP (the marbles' size), refractP (how strongly they bend the photo), photoP (photo share), hueP.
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

uniform float sizeP;    ///< Size knob, 0..1.
uniform float refractP; ///< Refract knob: how strongly they bend the photo, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float R = 0.04 + 0.03 * clamp( sizeP, 0.0, 1.0 );
    float flow = 0.15 * sceneTime + 0.5 * audioAdvance;
    vec2  dir = normalize( vec2( 0.35, -1.0 ) );
    vec2  q = p - dir * flow;
    // a hexagonal packing, loosened so the marbles jostle
    vec2  a = vec2( 2.0, 3.4641016 ) * R;
    vec3  col = imgLod( p * 0.4 + 0.5, 4.0 ) * 0.2;
    float best_z = 0.0;
    for ( int k = 0; k < 2; ++k )
    {
        vec2 off = k == 0 ? vec2( 0.0 ) : 0.5 * a;
        vec2 cell_id = floor( ( q - off ) / a );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2  cc = cell_id + vec2( float( i ), float( j ) );
                vec2  h = hash22( cc + float( k ) * 5.3 );
                vec2  c = off + ( cc + 0.5 ) * a
                          + R * 0.12
                                * vec2( sin( sceneTime * ( 0.8 + h.x ) + 6.28 * h.y ),
                                        cos( sceneTime * ( 0.7 + h.y ) + 6.28 * h.x ) );
                vec2  d = ( q - c ) / ( R * 0.97 );
                float r2 = dot( d, d );
                if ( r2 >= 1.0 )
                    continue;
                float z = sqrt( 1.0 - r2 );
                if ( z < best_z )
                    continue;
                best_z = z;
                // the lens: the photo behind, seen through the sphere -- turned over and shrunk, bent more toward the
                // rim
                float k2 = 0.4 + 0.5 * clamp( refractP, 0.0, 1.0 );
                vec2  world = c + dir * flow;
                vec2  inside = -d * k2 * ( 0.6 + 0.4 * z ) * 0.25;
                vec3  photo = imgLod( world * 0.5 + 0.5 + inside, 0.6 );
                vec3  tone = imgPalette( h.x * 0.3 + 0.03 * audioPhase );
                vec3  g = mix( photo * tone * 1.6, photo * 1.3, 0.55 + 0.4 * clamp( photoP, 0.0, 1.0 ) );
                g *= 0.45 + 0.55 * z; // the rim bends the light away
                float spin = 0.02 * audioPhase + h.y * 6.28;
                vec2  hl = d - 0.45 * vec2( cos( 2.3 + 0.1 * spin ), sin( 2.3 + 0.1 * spin ) );
                g += pow( max( 1.0 - length( hl ) * 2.4, 0.0 ), 3.0 ) * ( 0.6 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
                g += pow( 1.0 - z, 4.0 ) * 0.25 * mix( tone, vec3( 1.0 ), 0.5 ); // the rim's sheen
                col = g;
            }
    }
    finish( col );
}
