#version 330 core
/*****************************************************************************\
 *                              LiquidLightShow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIQUID LIGHT SHOW: the 1960s overhead-projector light show -- two clock glasses with coloured water, oil and
 *  dyes pressed together on a projector, the light artist rocking and squeezing them, so on the wall the colours
 *  bloom, burst and chase each other: dye blossoms swelling outward in rings, oil cells pushing through them, drops
 *  of one colour blooming inside another, everything magnified, glowing, with dark outlines where the liquids meet.
 *
 *  The colours come from the photograph where it has colour.  The projected disc fills the wall edge to edge and
 *  the pressing never stops.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the pressing and rocking (integrated, jump-free)
 *    audioHarmAdvance -> the blooms' life cycle steps on with every chord change (never a cut)
 *    audioSpread     -> bloom size (wide spectrum = many small blossoms)
 *    audioRoughness  -> the outlines wobble
 *    audioBass       -> the lamp's brightness (light)
 *    audioSwell      -> saturation of the dyes (slow)
 *
 *  Knobs: bloomsP (how many blossoms), oilP (share of oil cells), ringP
 *  (ring structure inside the blooms), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSpread;      ///< Spectral spread, 0..1.
uniform float audioRoughness;   ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioBass;        ///< Bass band level, 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float bloomsP; ///< Blooms knob: how many blossoms, 0..1.
uniform float oilP;    ///< Oil knob: share of oil cells, 0..1.
uniform float ringP;   ///< Ring knob, 0..1.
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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float noise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * noise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
        v += a * noise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
}

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
}
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
}
/**  A glowing colour for a place: the photo's own hue where it has one, a slowly wandering hue field (anchored on
 * hue0) where the photo is grey.
 *
 * @param photo  The photo's colour at the place. (in)
 * @param q      The place; drives the wandering hue field. (in)
 * @param hue0   Anchor hue, 0..1. (in)
 *
 * @return
 *   The glow colour (RGB, bright).
 **/
vec3 glowColour( vec3 photo, vec2 q, float hue0 )
{
    vec3 field = hsv2rgb( vec3( fract( hue0 + 0.55 * fbm3( q * 0.8 ) + 0.03 * audioAdvance ), 0.85, 1.0 ) );
    vec3 own = photo / max( max( photo.r, max( photo.g, photo.b ) ), 1e-3 );
    own = own * own * own;
    return mix( field, own, smoothstep( 0.12, 0.35, satOf( photo ) ) );
}
/**  Push a colour toward full saturation, keeping its hue (neon from a photo).
 *
 * @param c  The colour. (in)
 * @param k  Exponent: the higher, the purer (and darker) the neon. (in)
 *
 * @return
 *   The saturated colour.
 **/
vec3 neonOf( vec3 c, float k )
{
    vec3 n = c / max( max( c.r, max( c.g, c.b ) ), 1e-3 );
    return pow( n, vec3( k ) );
}
/**  The photo along an endless scroll in y without mirror seams: the photo repeats mirrored, so a scroll crosses a
 * visible fold every unit; two reads half a period apart are cross-faded so each fold is hidden by the other.
 *
 * @param uv   Coordinate in the photo; y may run on endlessly. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The photo colour (RGB).
 **/
vec3 imgScroll( vec2 uv, float lod )
{
    float w = abs( fract( uv.y ) - 0.5 ) * 2.0; // 1 at the fold, 0 between
    w = smoothstep( 0.55, 1.0, w );
    return mix( imgLod( uv, lod ), imgLod( uv + vec2( 0.37, 0.5 ), lod ), w );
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
/**  Edge strength of the photo (0..1-ish) at a mip level.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The edge strength, about 0..1.
 **/
float texEdge( vec2 uv, float lod )
{
    return length( texGrad( uv, lod ) ) * exp2( lod ) / 1024.0 * 6.0;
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
/**  Smooth minimum of two distances (blend width k).
 *
 * @param a  One distance. (in)
 * @param b  The other distance. (in)
 * @param k  Blend width. (in)
 *
 * @return
 *   The smooth minimum.
 **/
float smin( float a, float b, float k )
{
    float h = clamp( 0.5 + 0.5 * ( b - a ) / k, 0.0, 1.0 );
    return mix( b, a, h ) - k * h * ( 1.0 - h );
}
/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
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

float gT; ///< The chain's (or scene's) time this frame.

/**  A hue from the photo where the photo has colour and from a given hue where it is grey, blended on the circle.
 *
 * @param h   The hue to take where the photo is grey, in turns. (in)
 * @param ph  The photo's colour. (in)
 *
 * @return
 *   The hue in turns (-0.5..0.5; take fract() of it).
 *
 * Chosen by `satOf( ph ) > 0.2` the hue of the whole picture flipped in one frame when a photo's cross-fade carried
 * the sample over the threshold (LiquidLightShow on the calm bench over Cinematic and Downtempo: from green and blue
 * to red and orange between two frames, 25 times its neighbourhood; 03.12.2026).  Mixed as two directions on the
 * circle it turns over the band of saturation 0.12 .. 0.28.
 **/
float hueBlend( float h, vec3 ph )
{
    float w = smoothstep( 0.12, 0.28, satOf( ph ) );
    vec2  v = mix( vec2( cos( 6.2831853 * h ), sin( 6.2831853 * h ) ),
                   vec2( cos( 6.2831853 * hueOf( ph ) ), sin( 6.2831853 * hueOf( ph ) ) ), w );
    return atan( v.y, v.x ) / 6.2831853;
}

/**  The photo's hue at a place, taken from each of the two photos of the cross-fade and turned from the one to the
 * other along the shorter way as the fade goes.
 *
 * @param h    The hue to take where a photo is grey, in turns. (in)
 * @param uv   Where in the photo. (in)
 * @param lod  The mip level. (in)
 *
 * @return
 *   The hue in turns (take fract() of it).
 *
 * hueBlend() of the faded colour swept through half the circle in 0.4 s where the two photos' colours met near grey
 * (LiquidLightShow on the calm recheck of the catalogue bench, 03.12.2026).
 **/
float photoHue( float h, vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    float ha = hueBlend( h, textureLod( tex0, uv, lod ).rgb );
    float hb = hueBlend( h, textureLod( tex1, uv, lod ).rgb );
    float d = ha - hb;
    d -= floor( d + 0.5 );
    return hb + d * clamp( interpolation, 0.0, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float bass = clamp( audioBass, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    gT = 0.12 * sceneTime + 1.0 * audioAdvance;

    // The rocking of the glasses: a slow swirl of the whole liquid.
    vec2  q = p * 1.4;
    float sw = 0.35 * sin( gT * 0.7 ) + 0.2 * sin( gT * 0.43 + 1.0 );
    q = rot2( sw * exp( -dot( q, q ) * 0.3 ) ) * q;
    q += 0.08 * vec2( fbm3( q * 1.2 + gT * 0.3 ), fbm3( q * 1.2 + 5.0 - gT * 0.3 ) );

    // Blossoms: dye drops expanding from seeds that wander; each blossom is a
    // set of rings; later (inner) rings overlay earlier ones.
    int   n_b = 6 + int( clamp( bloomsP, 0.0, 1.0 ) * 3.99 );
    float scale = 0.9 - 0.4 * clamp( audioSpread, 0.0, 1.0 );
    float h0 = photoHue( hueP * 0.159, vec2( 0.5 ) + 0.25 * vec2( sin( gT * 0.2 ), cos( gT * 0.17 ) ), 6.0 );
    // The background liquid: itself a mix of dyes, swirling slowly.
    float bg_n = fbm( q * 0.9 + vec2( gT * 0.2, -gT * 0.15 ) );
    vec3  col = hsv2rgb( vec3( fract( h0 + 0.5 + 0.35 * bg_n ), 0.85, 0.55 + 0.35 * bg_n ) );
    float outline = 0.0;
    for ( int k = 0; k < 9; ++k )
    {
        if ( k >= n_b )
            break;
        float fk = float( k );
        // Each blossom has a life cycle (grows, then is pushed aside); staggered.
        float life = fract( gT * 0.08 + fk / float( n_b ) + 0.065 * audioHarmAdvance );
        vec2  c = vec2( sin( fk * 2.4 + gT * 0.1 ), cos( fk * 1.7 - gT * 0.13 ) ) * 0.9;
        float R = scale * ( 0.2 + 1.2 * life ) * ( 0.7 + 0.5 * hash11( fk ) );
        vec2  d = q - c;
        float ang = atan( d.y, d.x );
        float r0 = length( d ) / R;
        float wob = 0.06 * ( noise2( vec2( cos( ang ), sin( ang ) ) * 2.0 + fk + gT ) - 0.5 ) * ( 1.0 + 2.0 * rough )
                    * smoothstep( 0.2, 0.8, r0 );
        float r = r0 + wob;
        float inside = smoothstep( 1.02, 0.98, r );
        // Rings: the dye thins toward the rim and bands into rings.
        float rings = 0.6 + 0.4 * cos( r * ( 6.0 + 10.0 * clamp( ringP, 0.0, 1.0 ) ) - gT * 2.0 );
        vec3  dye = hsv2rgb( vec3( fract( h0 + fk * 0.19 + 0.07 * r ), 0.9, 1.0 ) );
        vec3  bc = dye * ( 0.35 + 0.75 * rings ) * ( 1.2 - 0.5 * r );
        // Fading in at birth and out at the end of life (never a pop).
        float a = inside * smoothstep( 0.0, 0.08, life ) * smoothstep( 1.0, 0.85, life );
        col = mix( col, mix( col, bc, 0.7 ) * ( 1.0 + 0.3 * rings ), a );
        outline = max( outline, exp( -pow( ( r - 1.0 ) / 0.035, 2.0 ) ) * a );
    }
    // Oil cells: clear round bubbles pushing through, bright with dark rims.
    vec2  oq = q * 2.2 + vec2( gT * 0.3, -gT * 0.2 );
    vec2  oi = floor( oq ), of = fract( oq );
    float best = 9.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2 o = vec2( i, j );
            vec2 cc = o + 0.5 + 0.22 * sin( gT * 0.5 + 6.28 * hash22( oi + o ) );
            best = min( best, length( of - cc ) / ( 0.16 + 0.12 * hash21( oi + o ) ) );
        }
    // Oil only in drifting patches (where the oil sheet lies), not everywhere.
    float sheet = smoothstep( 0.62 - 0.2 * clamp( oilP, 0.0, 1.0 ), 0.72 - 0.2 * clamp( oilP, 0.0, 1.0 ),
                              fbm3( q * 0.7 + vec2( -gT * 0.15, gT * 0.1 ) ) );
    float oil = smoothstep( 1.02, 0.95, best ) * sheet;
    col = mix( col, col * 1.6 + 0.08, oil * 0.6 );
    outline = max( outline, exp( -pow( ( best - 1.0 ) / 0.05, 2.0 ) ) * 0.8 * sheet );
    col *= 1.0 - 0.8 * outline;
    // The projector's lamp: bright, a little warm, vignetted at the corners.
    col = mix( vec3( luma( col ) ), col, 0.8 + 0.6 * swell );
    col *= ( 0.8 + 0.5 * bass ) * ( 1.0 - 0.3 * dot( p, p ) );
    finish( col * 1.2 );
}
