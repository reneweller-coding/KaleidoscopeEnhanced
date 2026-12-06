#version 330 core
/*****************************************************************************\
 *                              TextureOpalFire.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE OPAL FIRE: the play-of-colour of a black opal -- the photograph becomes the dark body of the stone, and
 *  within it a harlequin mosaic of patches flashes in pure spectral colours, each patch lighting up in its own
 *  colour as the stone slowly turns in the light, then dimming while its neighbours flare; fine striations run
 *  through the patches, a milky sheen floats over them.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the stone turns (integrated, jump-free)
 *    audioSpread     -> how many patches flash at once
 *    audioKick       -> the flashes flare (light)
 *    audioHigh       -> fine pinfire sparkle (light)
 *    audioMode       -> the body: blue-black in minor, crystal-milky in major
 *    audioSwell      -> the milky sheen (slow)
 *
 *  Knobs: patchP (patch size), fireP (colour intensity), bodyP (photo in the body), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float patchP; ///< Patch knob: patch size, 0..1.
uniform float fireP;  ///< Fire knob: colour intensity, 0..1.
uniform float bodyP;  ///< Body class knob of the 3D chain, 0..1.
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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise of three octaves, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, 0..1.
 **/
float fbm3( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 3; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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

/**  Spectral colour for a dispersion angle (the fire is the spectrum itself, a documented rainbow identity, V8b).
 *
 * @param x  Position in the spectrum, 0..1. (in)
 *
 * @return
 *   The spectral colour (RGB).
 **/
vec3 spectral( float x )
{
    x = fract( x );
    return clamp( vec3( abs( x * 6.0 - 3.0 ) - 1.0, 2.0 - abs( x * 6.0 - 2.0 ), 2.0 - abs( x * 6.0 - 4.0 ) ), 0.0,
                  1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    vec2  uv = p * 0.7 + 0.5 + vec2( 0.002, 0.001 ) * sceneTime;
    float ps = 5.0 + 9.0 * ( 1.0 - clamp( patchP, 0.0, 1.0 ) );
    vec2  w = p * ps + 2.5 * vec2( fbm3( p * 1.6 ), fbm3( p * 1.6 + 5.0 ) );
    // Harlequin patches: Voronoi cells with their own grating direction.
    vec2  gi = floor( w ), gf = fract( w );
    float f1 = 9.0, f2 = 9.0;
    vec2  id = gi;
    for ( int y = -1; y <= 1; ++y )
        for ( int x = -1; x <= 1; ++x )
        {
            vec2  o = vec2( x, y );
            vec2  c = o + 0.1 + 0.8 * hash22( gi + o );
            float d = length( gf - c );
            if ( d < f1 )
            {
                f2 = f1;
                f1 = d;
                id = gi + o;
            }
            else if ( d < f2 )
                f2 = d;
        }
    float edge = 0.55 + 0.45 * smoothstep( 0.0, 0.3, f2 - f1 ); // soft seams, no leading
    float h = hash21( id );
    float gdir = h * 6.2831853;
    vec2  gv = vec2( cos( gdir ), sin( gdir ) );
    // The turning stone: a tilt direction; a patch flashes when its grating faces it.
    float t_t = 0.05 * sceneTime + 0.35 * audioAdvance;
    vec2  tilt = vec2( cos( t_t ), sin( t_t * 0.77 ) );
    float align = dot( gv, normalize( tilt + 1e-4 ) ) * 0.5 + 0.5;
    float width = 0.12 + 0.25 * clamp( audioSpread, 0.0, 1.0 );
    float flash = smoothstep( 1.0 - width, 1.0, align ) + 0.25 * smoothstep( 1.0 - width * 2.5, 1.0, align );
    float hue_shift = hash21( id + 3.0 ) + 0.35 * dot( p, tilt ) + 0.35 * fbm3( w * 0.8 + t_t ) + hueP * 0.159;
    vec3  fire = spectral( hue_shift + 0.3 * align );
    // Striations across each patch along its grating.
    float stri = 0.88 + 0.12 * sin( dot( w, gv.yx * vec2( 1.0, -1.0 ) ) * 45.0 + h * 10.0 );
    stri *= 0.5 + 0.7 * smoothstep( 0.25, 0.75, fbm3( w * 1.3 + h * 9.0 ) ); // patchy inside
    // The body: dark, with the photo as potch.
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec3  photo = imgLod( uv, 1.0 );
    vec3  body = mix( vec3( 0.01, 0.015, 0.04 ), vec3( 0.2, 0.22, 0.25 ), mode );
    body = mix( body, body + photo * ( 0.08 + 0.12 * mode ), clamp( bodyP, 0.0, 1.0 ) );
    float fi = 0.6 + 1.2 * clamp( fireP, 0.0, 1.0 );
    vec3  col = body
                + fire * flash * stri * edge * fi * ( 0.8 + 0.8 * kick ) * ( 0.5 + 0.8 * luma( imgLod( uv, 3.0 ) ) );
    // A faint glow of every patch, even the dim ones.
    col += fire * 0.025 * edge * fi;
    // Milky sheen.
    float sheen = fbm3( p * 1.5 + tilt * 0.5 );
    col += vec3( 0.6, 0.7, 0.8 ) * smoothstep( 0.5, 0.9, sheen ) * ( 0.03 + 0.12 * swell + 0.1 * mode );
    // Pinfire: tiny round sparks.
    vec2  sg = p * 90.0;
    vec2  si = floor( sg ), sf = fract( sg );
    vec2  sc = 0.25 + 0.5 * hash22( si );
    float sp = smoothstep( 0.25, 0.0, length( sf - sc ) ) * step( 0.97, hash21( si + 1.0 ) );
    float stw = pow( max( 0.0, sin( sceneTime * ( 1.0 + hash21( si + 2.0 ) ) + hash21( si ) * 30.0 ) ), 6.0 );
    col += spectral( hash21( si + 5.0 ) ) * sp * stw * ( 0.2 + 1.2 * hi );
    finish( col );
}
