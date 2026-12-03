#version 330 core
/*****************************************************************************\
 *                              SilkMothScales.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SILK MOTH SCALES: the scales of a moth's wing in macro, an endless shimmering field -- row on row of overlapping
 *  scales like roof tiles, each a rounded blade with fine ridges along it, and on the ridges the thin-film shimmer
 *  that makes wings iridescent, its colour turning with the angle of the light.
 *
 *  The wing flexes slowly, so waves of shimmer roll across the rows; the photo gives the scales their pigment.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioRolloff    -> the shimmer's strength (bright sound, bright sheen)
 *    audioAdvance    -> the wing flexes (integrated)
 *    audioKick       -> the ridges glint (light)
 *
 *  Knobs: scaleP (the scales' size), ridgeP (the ridges' fineness), photoP (photo share), hueP.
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
uniform float audioRolloff;   ///< Spectral rolloff: how far the energy reaches into the highs, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float scaleP; ///< Scale knob.
uniform float ridgeP; ///< Ridge knob: the ridges' fineness, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float S = 0.07 + 0.04 * clamp( scaleP, 0.0, 1.0 );
    float flex = 0.3 * sceneTime + 1.0 * audioAdvance;
    vec2  q = p + vec2( 0.0, 0.02 * sin( 2.0 * p.x + 0.5 * flex ) ); // the wing's slow flex
    vec3  tone = imgPalette( 0.5 + 0.03 * audioPhase );
    vec3  col = vec3( 0.02 );
    float row0 = floor( q.y / ( S * 0.55 ) );
    // rows overlap like tiles: draw the rows from the far (upper) one down, the nearer covering the farther
    for ( int r = 2; r >= -1; --r )
    {
        float row = row0 + float( r );
        float off = mod( row, 2.0 ) * 0.5;
        float cx = floor( q.x / S - off + 0.5 );
        for ( int k = -1; k <= 1; ++k )
        {
            float c = cx + float( k );
            vec2  base = vec2( ( c + off ) * S, row * S * 0.55 ); // the scale's root
            vec2  d = q - base;
            // a rounded blade hanging down from its root
            vec2  b = d / vec2( S * 0.5, S * 0.85 );
            float shape = length( vec2( b.x, max( -b.y, 0.0 ) * 0.9 + max( b.y, 0.0 ) * 3.0 ) );
            if ( b.y > 0.15 || shape > 1.0 )
                continue;
            float edge = smoothstep( 1.0, 0.85, shape );
            float h = hash21( vec2( c, row ) );
            float ridges = 0.5 + 0.5 * cos( b.x * ( 30.0 + 40.0 * clamp( ridgeP, 0.0, 1.0 ) ) + 2.0 * h );
            // thin-film colour: the path difference with the tilt of the scale against the light
            float tilt = 0.5 + 0.5 * sin( 1.7 * row + 0.8 * c + flex + 3.0 * h ) + 0.3 * b.y;
            vec3  film = 0.5 + 0.5 * cos( 6.2831853 * ( tilt * 1.6 + vec3( 0.0, 0.33, 0.67 ) ) );
            vec3  pig = imgLod( base * 0.5 + 0.5 + d * 0.5, 1.2 );
            vec3  cs = mix( tone * 1.1, pig * 1.4, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * ( 0.55 + 0.25 * ridges );
            float sheen = ( 0.15 + 0.7 * clamp( audioRolloff, 0.0, 1.0 ) ) * ridges * smoothstep( 0.3, 0.9, tilt );
            cs += film * sheen * 0.55 + vec3( 1.0 ) * pow( ridges, 8.0 ) * 0.15 * clamp( audioKick, 0.0, 1.0 );
            cs *= ( 0.5 + 0.5 * smoothstep( -1.0, -0.2, b.y ) ) * ( 0.75 + 0.5 * h ); // shade toward the tip, each
                                                                                      // scale its own
            cs *= 1.0 - 0.6 * smoothstep( 0.75, 1.0, shape );                         // the scale's dark rim
            col = mix( col, cs, edge );
        }
    }
    finish( col * 1.1 );
}
