#version 330 core
/*****************************************************************************\
 *                              LightFieldParallaxLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIGHT FIELD PARALLAX LATTICE: a sheet of microlenses over the photo, as in integral imaging -- every little lens
 *  shows the scene from its own point of view, so the photo, cut into depth layers by its brightness, appears in
 *  every lens with a parallax: near layers shift more than far ones.
 *
 *  The viewing direction wanders, the layers slide against each other in each lens, and the whole sheet sparkles
 *  like a lenticular print.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the viewing direction wanders (integrated)
 *    audioSwell      -> the depth: loud passages pull the layers further apart
 *    audioKick       -> the lens rims flash (light)
 *
 *  Knobs: lensP (lenses on a screen height), layersP (depth layers), rimP (how strongly the rims show), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float lensP;   ///< Lens knob, 0..1.
uniform float layersP; ///< Layers knob: depth layers, 0..1.
uniform float rimP;    ///< Rim knob: how strongly the rims show, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float lens = 8.0 + 12.0 * clamp( lensP, 0.0, 1.0 );
    // a hexagonal lens array: the nearest of two offset square lattices
    vec2  g = p * lens;
    vec2  a = vec2( 1.0, 1.7320508 );
    vec2  h1 = mod( g, a ) - 0.5 * a, h2 = mod( g - 0.5 * a, a ) - 0.5 * a;
    vec2  loc = dot( h1, h1 ) < dot( h2, h2 ) ? h1 : h2;
    vec2  cen = ( g - loc ) / lens; // the lens's centre on screen
    float rr = length( loc ) / 0.5;
    // the view from this lens: the local coordinate within the lens is the viewing angle
    float t = 0.05 * audioPhase + 0.03 * sceneTime;
    vec2  view = 0.6 * vec2( sin( t ), cos( 0.7 * t ) ) + loc * 1.6;
    float depth = 0.02 + 0.04 * clamp( audioSwell, 0.0, 1.0 );
    int   nl = 3 + int( 3.0 * clamp( layersP, 0.0, 1.0 ) );
    vec2  uv = cen * 0.7 + 0.5;
    // the frontmost layer the ray meets: a layer at depth k shows where the photo's brightness reaches it
    vec3 col = imgLod( uv + view * depth * float( nl ), 2.0 ) * 0.25;
    for ( int k = 0; k < 6; ++k )
    {
        if ( k >= nl )
            break;
        float fk = float( nl - 1 - k ); // from the back to the front
        vec2  q = uv + view * depth * fk * 0.5;
        vec3  c = richOf( q, 3.4 );
        float layer_at = luma( imgLod( q, 4.5 ) ) * float( nl ) - 0.5;
        col = mix( col, c * ( 0.7 + 0.5 * fk / float( nl ) ), smoothstep( -0.5, 0.5, layer_at - fk ) ); // softly: whole
                                                                                                        // lenses
                                                                                                        // blinked
    }
    float rim = smoothstep( 0.75, 1.0, rr );
    vec3  tone = imgPalette( 0.4 + 0.03 * audioPhase );
    col *= 1.0 - 0.4 * rim;
    // (the kick at 40 %: the rims are a ring round every lens, a net over the whole frame, and the first kick after
    // a passage without drums tripled them within four frames -- the frame's light up by a seventh; the catalogue
    // bench, 03.12.2026, read in the kept video of the chunk run again)
    col += mix( tone, vec3( 1.0 ), 0.6 ) * rim * ( 1.0 - smoothstep( 1.0, 1.1, rr ) )
           * ( 0.08 + 0.3 * clamp( rimP, 0.0, 1.0 ) ) * ( 0.5 + 0.4 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
