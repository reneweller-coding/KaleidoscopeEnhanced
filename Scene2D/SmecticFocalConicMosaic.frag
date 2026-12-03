#version 330 core
/*****************************************************************************\
 *                              SmecticFocalConicMosaic.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SMECTIC FOCAL-CONIC MOSAIC: the focal-conic texture of a smectic liquid crystal -- a mosaic of domains, each
 *  filled with a family of nested ellipses crossed by hyperbolas (the shadows of Dupin cyclides), seen between
 *  crossed polarisers: interference colours banded along the ellipses, and dark Maltese-cross brushes wherever the
 *  layers stand parallel to a polariser.
 *
 *  The polarisers turn, so the brushes sweep round every domain; the photo shines through in its own colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioChromaHue  -> the domain size breathes with the key's hue (continuous)
 *    audioPhase      -> the polarisers turn (integrated): the dark brushes sweep
 *    audioSwell      -> the layer count in each domain (thicker film, more colour bands)
 *    audioKick       -> the domain walls flash (light)
 *
 *  Knobs: domainP (domain size), bandsP (colour bands per domain), photoP (how much of the photo shines through),
 *  hueP.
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

uniform float domainP; ///< Domain knob: domain size, 0..1.
uniform float bandsP;  ///< Bands knob: colour bands per domain, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = ( 0.2 + 0.2 * clamp( domainP, 0.0, 1.0 ) ) * ( 1.0 + 0.2 * sin( audioChromaHue ) );
    vec2  g = p / S;
    vec2  cell = floor( g );
    // the domain: the nearest of the jittered, slowly drifting centres; the second nearest gives the wall
    float d1 = 1e9, d2 = 1e9;
    vec2  c_id = vec2( 0.0 ), c_pos = vec2( 0.0 );
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  c = cell + vec2( i, j );
            vec2  h = hash22( c );
            vec2  o = c + 0.5 + 0.38 * sin( 6.2831853 * h + 0.05 * sceneTime * ( 0.5 + h.yx ) );
            float d = length( g - o );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
                c_id = c;
                c_pos = o;
            }
            else if ( d < d2 )
                d2 = d;
        }
    vec2  h = hash22( c_id + 7.3 );
    float phi = 6.2831853 * h.x + 0.02 * sceneTime;
    float f = 0.15 + 0.3 * h.y; // the focal distance (eccentricity)
    vec2  q = rot2( phi ) * ( g - c_pos );
    float r1 = length( q - vec2( f, 0.0 ) ), r2 = length( q + vec2( f, 0.0 ) );
    float mu = log( ( r1 + r2 ) / ( 2.0 * f ) + sqrt( max( ( r1 + r2 ) * ( r1 + r2 ) / ( 4.0 * f * f ) - 1.0, 0.0 ) ) );
    // the layers' normal: the gradient of mu (normal to the ellipses)
    float e = 0.01;
    vec2  qx = q + vec2( e, 0.0 ), qy = q + vec2( 0.0, e );
    float mux = log( ( length( qx - vec2( f, 0.0 ) ) + length( qx + vec2( f, 0.0 ) ) ) / ( 2.0 * f ) + 1.0 );
    float muy = log( ( length( qy - vec2( f, 0.0 ) ) + length( qy + vec2( f, 0.0 ) ) ) / ( 2.0 * f ) + 1.0 );
    float mu0 = log( ( r1 + r2 ) / ( 2.0 * f ) + 1.0 );
    vec2  nrm = rot2( -phi ) * vec2( mux - mu0, muy - mu0 );
    float theta = atan( nrm.y, nrm.x );
    float pol = 0.25 * audioPhase + 0.03 * sceneTime;
    float brush = pow( sin( 2.0 * ( theta - pol ) ), 2.0 ); // dark where the layers stand along a polariser
    float bands = ( 3.0 + 5.0 * clamp( bandsP, 0.0, 1.0 ) ) * ( 1.0 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) );
    float ret = mu * bands + h.x * 3.0;
    vec3  film = 0.5 + 0.5 * cos( 6.2831853 * ( ret * vec3( 1.0, 1.15, 1.32 ) * 0.25 + vec3( 0.0, 0.1, 0.2 ) ) );
    vec3  photo = imgLod( p * 0.7 + 0.5, 0.8 );
    // the photo carries the picture; the film only tints it, the brushes darken it
    float tint_amt = 0.25 + 0.3 * ( 1.0 - clamp( photoP, 0.0, 1.0 ) );
    vec3  col = photo * ( 0.2 + 1.1 * brush ) * mix( vec3( 1.0 ), film * 1.6, tint_amt );
    float wall = 1.0 - smoothstep( 0.0, 0.06, d2 - d1 );
    vec3  tone = imgPalette( 0.5 + 0.03 * audioPhase );
    col = mix( col, mix( tone, vec3( 1.0 ), 0.4 ) * ( 0.3 + 0.6 * clamp( audioKick, 0.0, 1.0 ) ), wall * 0.7 );
    finish( col );
}
