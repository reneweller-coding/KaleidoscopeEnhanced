#version 330 core
/*****************************************************************************\
 *                              CausticWeb.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CAUSTIC WEB: an endless net of caustics, pure light without pool or water -- several layers of slowly undulating
 *  refracting sheets stacked above the frame, each focusing the light into its own web of bright lines; where the
 *  webs cross they flare.
 *
 *  The light carries the photo's colours, the dark between the lines its shadow.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony adds a layer (two to five and round again; the new one fades in)
 *    audioBass       -> the sheets' wave height: the webs tighten into sharper lines
 *    audioPhase      -> the sheets drift (integrated)
 *    audioKick       -> the crossings flare (light)
 *
 *  Knobs: scaleP (the cells' size), sharpP (how sharp the lines are), photoP (photo share), hueP.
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
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioBass;        ///< Bass band level, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;    ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float scaleP; ///< Scale knob.
uniform float sharpP; ///< Sharp knob: how sharp the lines are, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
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

/**  One sheet's height: a few drifting waves.
 *
 * @param x  The point. (in)
 * @param i  The sheet. (in)
 *
 * @return
 *   The height.
 **/
float sheet( vec2 x, float i )
{
    float t = 0.15 * sceneTime + 0.04 * audioPhase;
    float h = 0.0;
    for ( int j = 0; j < 4; ++j )
    {
        float fj = float( j );
        float a = 6.2831853 * hash11( i * 3.7 + fj * 1.3 );
        vec2  d = vec2( cos( a ), sin( a ) );
        float k = 6.0 + 5.0 * hash11( i * 5.1 + fj * 2.9 );
        h += sin( k * dot( x, d ) + t * ( 1.0 + 0.3 * fj ) + 6.2831853 * hash11( i + fj * 7.7 ) ) / k;
    }
    return h;
}
/**  The caustic brightness of one sheet at a point: light bent by the sheet's slope gathers where the refraction map
 * folds, i.e. where the determinant of its Jacobian (1 + D * Hessian of the height) goes to zero.
 *
 * @param x  The point. (in)
 * @param i  The sheet. (in)
 * @param D  The bending strength. (in)
 *
 * @return
 *   The light's density there.
 **/
float caustic( vec2 x, float i, float D )
{
    float e = 0.01;
    float h = sheet( x, i );
    float hxx = ( sheet( x + vec2( e, 0.0 ), i ) + sheet( x - vec2( e, 0.0 ), i ) - 2.0 * h ) / ( e * e );
    float hyy = ( sheet( x + vec2( 0.0, e ), i ) + sheet( x - vec2( 0.0, e ), i ) - 2.0 * h ) / ( e * e );
    float hxy = ( sheet( x + vec2( e, e ), i ) - sheet( x + vec2( e, -e ), i ) - sheet( x + vec2( -e, e ), i )
                  + sheet( x - vec2( e, e ), i ) )
                / ( 4.0 * e * e );
    float det = ( 1.0 + D * hxx ) * ( 1.0 + D * hyy ) - D * D * hxy * hxy;
    return 1.0 / max( abs( det ), 0.04 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float sc = 1.0 + 1.5 * clamp( scaleP, 0.0, 1.0 );
    vec2  x = p * sc;
    float h = max( audioHarmAdvance, 0.0 );
    float n = 2.0 + mod( floor( h ), 4.0 ), n_next = 2.0 + mod( floor( h ) + 1.0, 4.0 );
    float g = smoothstep( 0.2, 0.8, fract( h ) );
    float D = ( 0.06 + 0.1 * clamp( audioBassSlow, 0.0, 1.0 ) ) * ( 0.7 + 0.6 * clamp( sharpP, 0.0, 1.0 ) );
    float light = 0.0, cross = 1.0;
    for ( int i = 0; i < 6; ++i )
    {
        float fi = float( i );
        float w = mix( fi < n ? 1.0 : 0.0, fi < n_next ? 1.0 : 0.0, g ); // layers fade in and out as the count changes
        if ( w <= 0.0 )
            continue;
        float c = caustic( x + vec2( fi * 0.37, fi * 0.21 ), fi, D );
        light += w * c;
        cross *= mix( 1.0, c, w * 0.5 );
    }
    light /= mix( n, n_next, g );
    float lit = 1.0 - exp( -light * 0.35 );
    vec2  uv = p * 0.7 + 0.5;
    vec3  photo = imgLod( uv, 1.0 );
    vec3  tone = imgPalette( 0.15 + 0.3 * lit + 0.03 * audioPhase );
    vec3  col = photo * 0.12 + mix( tone * 1.3, photo * 1.6, 0.35 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * lit;
    col += mix( tone, vec3( 1.0 ), 0.7 ) * smoothstep( 3.0, 12.0, cross ) * 0.3
           * ( 0.6 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
