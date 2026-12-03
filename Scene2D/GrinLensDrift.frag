#version 330 core
/*****************************************************************************\
 *                              GrinLensDrift.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GRIN LENS DRIFT: gradient-index lenses drifting over the photo -- discs of glass whose refractive index falls
 *  from the centre to the rim.
 *
 *  A Maxwell fish-eye images every point on its antipode, so inside it the photo is turned inside out and upside
 *  down; a Luneburg lens gathers the picture toward its far rim.  Several of them float across the frame,
 *  overlapping; their rims glint.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the lenses' strength (how far they bend the picture)
 *    audioPhase      -> their drift (integrated)
 *    audioKick       -> the rims glint (light)
 *
 *  Knobs: lensesP (how many lenses), sizeP (their size), kindP (fish-eye or Luneburg), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float lensesP; ///< Lenses knob: how many lenses, 0..1.
uniform float sizeP;   ///< Size knob, 0..1.
uniform float kindP;   ///< Kind knob: fish-eye or Luneburg, 0..1.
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
    vec2  q = p;
    int   n = 2 + int( 4.0 * clamp( lensesP, 0.0, 1.0 ) );
    float R = 0.18 + 0.2 * clamp( sizeP, 0.0, 1.0 );
    float str = 0.5 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float rim_light = 0.0;
    for ( int i = 0; i < 6; ++i )
    {
        if ( i >= n )
            break;
        float fi = float( i );
        vec2  c = vec2( 0.8 * sin( 0.02 * sceneTime + 0.01 * audioPhase + fi * 2.1 ),
                        0.45 * cos( 0.017 * sceneTime + fi * 1.3 ) );
        vec2  d = q - c;
        float r = length( d ) / R;
        if ( r < 1.0 )
        {
            vec2 u = d / R;
            // the fish-eye: a point maps toward its antipode (an inversion through the rim); the Luneburg lens
            // gathers toward the far rim along the view direction
            vec2 fish = -u / max( dot( u, u ), 0.05 ) * 0.5 + u * 0.5;
            vec2 lune = u + vec2( 0.0, 1.0 - sqrt( max( 1.0 - dot( u, u ), 0.0 ) ) ) * sign( u.y + 1e-4 );
            vec2 m = mix( fish, lune, clamp( kindP, 0.0, 1.0 ) );
            q = c + mix( u, m, str * smoothstep( 1.0, 0.85, r ) ) * R;
        }
        rim_light = max( rim_light, exp( -pow( ( r - 1.0 ) * 40.0, 2.0 ) ) );
    }
    vec3 col = imgLod( q * 0.7 + 0.5, 0.4 );
    vec3 tone = imgPalette( 0.4 + 0.03 * audioPhase );
    col += mix( tone, vec3( 1.0 ), 0.6 ) * rim_light * 0.4 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
