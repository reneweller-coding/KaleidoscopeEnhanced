#version 330 core
/*****************************************************************************\
 *                              TextureNacreSheen.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE NACRE SHEEN: mother-of-pearl -- the photograph becomes the inside of a shell: its structure turns into
 *  fine growth terraces and layered platelets whose thin-film interference plays in pink, green, gold and blue, the
 *  colours sliding across the surface as if the shell were slowly tilted in the light; a soft pearly white
 *  underlies it all, a bright sheen band wanders over it.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the tilt changes (integrated, jump-free)
 *    audioSpread     -> how strongly the colours play
 *    audioHigh       -> the platelets glitter (light)
 *    audioKick       -> the sheen band brightens (light)
 *    audioMode       -> the base: silver-blue in minor, warm pink in major
 *    audioSwell      -> terrace depth (slow)
 *
 *  Knobs: terraceP (terrace density), plateP (platelet size), colourP (colour play), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).
uniform float audioHigh;      ///< High band level (above 6 kHz), 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float terraceP; ///< Terrace knob: terrace density, 0..1.
uniform float plateP;   ///< Plate knob: platelet size, 0..1.
uniform float colourP;  ///< Colour knob: colour play, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  What a pattern is drawn on: k = 0 the paper of one colour, 1 the paper's light on the photo's picture.
 *
 * @param p      The place, as screenP() gives it. (in)
 * @param paper  The paper's colour. (in)
 * @param k      How much of the picture it shows, 0..1. (in)
 *
 * @return
 *   The ground's colour.
 **/
vec3 groundOf( vec2 p, vec3 paper, float k )
{
    vec3  g = mix( richOf( p * 0.62 + 0.5, 3.6 ), richOf( p * 0.62 + 0.5, 1.5 ), 0.25 );
    float l = max( luma( g ), 0.004 );
    return mix( paper, luma( paper ) * g / l * ( 0.35 + 0.85 * l / ( 0.3 + l ) ), k );
}
/**  Height from the photo: broad masses plus a share of the detail.
 *
 * @param uv        Coordinate in the photo. (in)
 * @param lodBroad  Mip level of the broad masses. (in)
 * @param detail    Share of the detail three mip levels finer, 0..1. (in)
 *
 * @return
 *   The height (luma of the photo), 0..1.
 **/
float texHeight( vec2 uv, float lodBroad, float detail )
{
    return mix( luma( imgLod( uv, lodBroad ) ), luma( imgLod( uv, max( lodBroad - 3.0, 0.0 ) ) ), detail );
}
/**  Gradient of the photo's luma at a mip level (per UV unit).
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The luma gradient per UV unit.
 **/
vec2 texGrad( vec2 uv, float lod )
{
    float e = exp2( lod ) / 1024.0;
    return vec2( luma( imgLod( uv + vec2( e, 0.0 ), lod ) ) - luma( imgLod( uv - vec2( e, 0.0 ), lod ) ),
                 luma( imgLod( uv + vec2( 0.0, e ), lod ) ) - luma( imgLod( uv - vec2( 0.0, e ), lod ) ) )
           / ( 2.0 * e );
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

/**  Interference colour for an optical path d (in green wavelengths).
 *
 * @param d  The optical path. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 thinFilm( float d )
{
    // Interference colour for an optical path d (in wavelengths of green).
    return 0.5 + 0.5 * cos( 6.2831853 * d * vec3( 0.82, 1.0, 1.2 ) + vec3( 0.0, 0.4, 0.9 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    vec2  uv = p * 0.7 + 0.5 + vec2( 0.002, 0.0015 ) * sceneTime;
    // Height of the shell: broad photo masses plus terraces.
    float h = texHeight( uv, 4.5, 0.3 );
    float n_t = 10.0 + 25.0 * clamp( terraceP, 0.0, 1.0 );
    float ter = h * n_t + 0.3 * fbm3( p * 3.0 );
    float step_ = fract( ter );
    float terrace = smoothstep( 0.0, 0.08, step_ ) * smoothstep( 1.0, 0.85, step_ );
    // Platelets: a cell texture, each tile of nacre slightly different thickness.
    float ps = 25.0 + 40.0 * ( 1.0 - clamp( plateP, 0.0, 1.0 ) );
    vec2  g = p * ps + 0.5 * vec2( fbm3( p * 4.0 ), fbm3( p * 4.0 + 3.0 ) );
    vec2  gi = floor( g ), gf = fract( g );
    float f1 = 9.0;
    vec2  id = gi;
    for ( int y = -1; y <= 1; ++y )
        for ( int x = -1; x <= 1; ++x )
        {
            vec2  o = vec2( x, y );
            vec2  c = o + 0.15 + 0.7 * hash22( gi + o );
            float d = length( gf - c );
            if ( d < f1 )
            {
                f1 = d;
                id = gi + o;
            }
        }
    float plate = hash21( id );
    // The tilt: the view angle over the surface changes slowly.
    float tilt_t = 0.03 * sceneTime + 0.25 * audioAdvance;
    vec2  tilt = vec2( sin( tilt_t ), cos( tilt_t * 0.8 ) );
    vec2  gh = texGrad( uv, 4.0 ) * 0.02;
    float view = dot( p + gh * 3.0, tilt ) * 1.5;
    float play = ( 0.5 + 1.0 * clamp( colourP, 0.0, 1.0 ) ) * ( 0.7 + 0.6 * clamp( audioSpread, 0.0, 1.0 ) );
    float d = 1.2 + h * 2.0 * play + view + 0.25 * plate + floor( ter ) * 0.07 * ( 0.5 + swell );
    vec3  irid = mix( vec3( 1.0 ), thinFilm( d + hueP * 0.159 ), 0.45 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec3  base = mix( vec3( 0.8, 0.85, 0.95 ), vec3( 0.98, 0.86, 0.85 ), mode );
    base = groundOf( p, base, 0.7 );
    vec3 photo = imgLod( uv, 1.0 );
    vec3 col = base * ( 0.75 + 0.3 * luma( photo ) );
    col = mix( col, col * irid * 1.25, 0.3 + 0.3 * play * 0.6 );
    col *= 0.93 + 0.1 * plate;
    col *= 0.72 + 0.28 * terrace;
    col += irid * ( 1.0 - terrace ) * 0.12; // terrace steps catch colour
    // Sheen band wandering over the shell.
    float band = exp( -pow( dot( p, vec2( tilt.y, -tilt.x ) ) * 2.5 - sin( tilt_t * 1.3 ) * 1.2, 2.0 ) );
    col += vec3( 1.0, 0.97, 0.95 ) * band * ( 0.15 + 0.35 * kick );
    // Glittering platelets.
    float gl = pow( hash21( id + 7.0 ), 30.0 ) * ( 0.5 + 0.5 * sin( sceneTime * 2.0 + plate * 40.0 ) );
    col += vec3( 1.0 ) * gl * smoothstep( 0.35, 0.0, f1 ) * ( 0.3 + 1.2 * hi );
    col *= 0.95;
    finish( col );
}
