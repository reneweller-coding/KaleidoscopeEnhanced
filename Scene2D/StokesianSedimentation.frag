#version 330 core
/*****************************************************************************\
 *                              StokesianSedimentation.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STOKESIAN SEDIMENTATION: clouds of small spheres sinking through a thick liquid -- a cloud falls faster than any
 *  one sphere would, because it drags its liquid with it, and inside it the spheres circulate: down through the
 *  middle, up round the sides, a pair of eddies in every slice.
 *
 *  As it falls the cloud flattens and widens into a torus, its two eddies drift apart and it trails a fan of
 *  spheres leaking from its rear, until it splits in two. Clouds fall one after another across the frame; every
 *  sphere is a round bead coloured by the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioLevel      -> how many spheres fill the clouds
 *    audioAdvance    -> the clouds sink (integrated: the music's drive)
 *    audioKick       -> the beads flash (light)
 *
 *  Knobs: cloudsP (how many clouds side by side), sizeP (the clouds' size), photoP (photo share), hueP.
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

uniform float cloudsP; ///< Clouds knob: how many clouds side by side, 0..1.
uniform float sizeP;   ///< Size knob, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The circulation inside a sinking cloud, in the cloud's own frame (radius 1): a pair of eddies centred at +-b.
 *
 * @param q  The point in the cloud's frame. (in)
 * @param b  The eddies' half spacing. (in)
 *
 * @return
 *   The velocity.
 **/
vec2 cloudFlow( vec2 q, float b )
{
    vec2 u = vec2( 0.0 );
    for ( int s = 0; s < 2; ++s )
    {
        float sg = s == 0 ? 1.0 : -1.0;
        vec2  d = q - vec2( sg * b, 0.0 );
        float r2 = dot( d, d ) + 0.08;
        u += sg * vec2( d.y, -d.x ) / r2 * 0.35; // down through the middle, up round the sides
    }
    return u;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float n_cols = floor( 3.0 + 1.99 * clamp( cloudsP, 0.0, 1.0 ) );
    float a0 = 0.12 + 0.05 * clamp( sizeP, 0.0, 1.0 );
    float fill = 0.35 + 0.65 * clamp( audioLevel, 0.0, 1.0 );
    float sink = 0.05 * sceneTime + 0.12 * audioAdvance;
    float col_w = 1.7777778 / n_cols;
    float sp = 0.012;
    vec3  tone = imgPalette( 0.45 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.3 + 0.5, 5.0 ) * 0.12;
    for ( int c = 0; c < 5; ++c )
    {
        if ( float( c ) >= n_cols )
            break;
        float hc = hash11( float( c ) * 7.3 + 1.1 );
        float prog = fract( sink * ( 0.8 + 0.4 * hc ) + hc ); // the cloud's fall from top to bottom, then the next
        vec2  ctr = vec2( -0.8888889 + ( float( c ) + 0.5 ) * col_w + 0.04 * sin( 6.0 * prog + hc * 6.0 ),
                          0.75 - 1.5 * prog );
        float a = a0 * ( 1.0 + 0.7 * prog ); // flattening and widening
        float b = 0.25 + 0.55 * prog;        // the eddies drift apart
        vec2  q = ( p - ctr ) / vec2( a * ( 1.0 + 0.5 * prog ), a * ( 1.0 - 0.35 * prog ) );
        // the envelope: the cloud, and a fan leaking upward behind it
        float env = smoothstep( 1.25, 0.7, length( q ) )
                    + smoothstep( 0.6, 0.0, abs( q.x ) - 0.2 * max( q.y, 0.0 ) ) * smoothstep( 3.5, 0.8, q.y )
                          * smoothstep( -0.1, 0.1, q.y ) * 0.5;
        if ( env < 0.01 )
            continue;
        float fade = smoothstep( 0.0, 0.08, prog ) * ( 1.0 - smoothstep( 0.9, 1.0, prog ) );
        for ( int ph = 0; ph < 2; ++ph )
        {
            float f = fract( sceneTime / 2.5 + 0.5 * float( ph ) );
            float w = 1.0 - abs( 2.0 * f - 1.0 );
            vec2  x0 = q;
            for ( int s = 0; s < 5; ++s )
                x0 -= cloudFlow( x0, b ) * f * 0.5;
            vec2  g = x0 * a / sp + float( ph ) * 0.39 + float( c ) * 3.7;
            vec2  cell = floor( g );
            float best = 1e9;
            vec2  best_c = cell;
            for ( int jj = -1; jj <= 1; ++jj )
                for ( int ii = -1; ii <= 1; ++ii )
                {
                    vec2  cc = cell + vec2( float( ii ), float( jj ) );
                    vec2  cp = cc + 0.5 + 0.35 * ( hash22( cc ) - 0.5 );
                    float d = length( g - cp ) * sp;
                    if ( d < best )
                    {
                        best = d;
                        best_c = cc;
                    }
                }
            float exist = smoothstep( hash21( best_c ) - 0.08, hash21( best_c ) + 0.08, fill * env );
            float bead = smoothstep( sp * 0.42, sp * 0.18, best ) * exist * w * fade;
            if ( bead > 0.001 )
            {
                vec3 photo = imgLod( ( best_c * sp ) * 0.7 + 0.5, 1.0 );
                vec3 cb = mix( tone * 1.3, photo * 1.6, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) )
                          * ( 1.0 + 0.4 * clamp( audioKick, 0.0, 1.0 ) );
                col = mix( col, cb, bead );
            }
        }
    }
    finish( col * 1.4 );
}
