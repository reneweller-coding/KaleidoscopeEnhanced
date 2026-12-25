#version 330 core
/*****************************************************************************\
 *                              FxOilPaintFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FX OIL PAINT FLOW: FxOilPaint's Kuwahara smoothing plus a flowing fBm warp field and Photoshop-style blend-mode
 *  compositing (overlay/screen), giving the brushstrokes a slow marbled drift.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioBeat;     ///< beats flatten the flow toward the pure painting
uniform float     audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                 ///< backwards).

#ifdef GL_ES
precision highp float;
#endif

const int Radius = 10; ///< Radius of the filter (pixels).

/**  Pseudo-random value of a 2D point.
 *
 * @param co  The point. (in)
 *
 * @return
 *   The pseudo-random value.
 **/
float rand( vec2 co )
{
    // implementation found at: lumina.sourceforge.net/Tutorials/Noise.html
    return fract( sin( dot( co.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
}

/**  Smooth 2D value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value.
 **/
float noise2f( in vec2 p )
{
    vec2 ip = vec2( floor( p ) );
    vec2 u = fract( p );
    // http://www.iquilezles.org/www/articles/morenoise/morenoise.htm
    u = u * u * ( 3.0 - 2.0 * u );
    // u = u*u*u*((6.0*u-15.0)*u+10.0);

    float res = mix(
        mix( rand( ip ), rand( ip + vec2( 1.0, 0.0 ) ), u.x ),
        mix( rand( ip + vec2( 0.0, 1.0 ) ), rand( ip + vec2( 1.0, 1.0 ) ), u.x ),
        u.y );
    return res * res;
    // return 2.0* (res-10.7);
}

/**  Fractal noise: octaves of value noise.
 *
 * @param c  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 c )
{
    float f = 0.0;
    float w = 1.0;
    for ( int i = 0; i < 8; ++i )
    {
        f += w * noise2f( c );
        c *= 2.0;
        w *= 0.5;
    }
    return f;
}



/**  Complex arithmetic helpers
 *
 * @param a  One complex number. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product a b.
 **/
vec2 cMul( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}

/**  Domain-warped fractal noise (the flow of the paint).
 *
 * @param p  The point. (in)
 * @param q  Receives the first warp. (out)
 * @param r  Receives the second warp. (out)
 *
 * @return
 *   The pattern value.
 **/
float pattern( vec2 p, out vec2 q, out vec2 r )
{
    float tw = time + 0.5 * audioAdvance;
    q.x = fbm( p + 0.00 * tw * 2. ); // @SLIDER: 5. could represent velocity of water
    q.y = fbm( p + vec2( 1.0 ) );

    r.x = fbm( p + 1.0 * q + vec2( 1.7, 9.2 ) + 0.15 * tw * 2. );
    r.y = fbm( p + 1.0 * q + vec2( 8.3, 2.8 ) + 0.126 * tw * 2. );
    // r = cMul(q,q+0.1*time);
    return fbm( p + 1.0 * r + 0.0 * time );
}

const vec3 Color1 = vec3( 0.101961, 0.619608, 0.666667 ); ///< First colour of the paint flow.
const vec3 Color2 = vec3( 0.666667, 0.666667, 0.498039 ); ///< Second colour of the paint flow.
const vec3 Color3 = vec3( 0, 0, 0.164706 );               ///< Third colour of the paint flow (the deep shade).
const vec3 Color4 = vec3( 0.666667, 1, 1 );               ///< Fourth colour of the paint flow (the highlight).

/**  Blend mode darken: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 darken( vec3 s, vec3 d )
{
    return min( s, d );
}

/**  Blend mode multiply: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 multiply( vec3 s, vec3 d )
{
    return s * d;
}

/**  Blend mode colour burn: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 colorBurn( vec3 s, vec3 d )
{
    return 1.0 - ( 1.0 - d ) / s;
}

/**  Blend mode linear burn: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 linearBurn( vec3 s, vec3 d )
{
    return s + d - 1.0;
}

/**  Blend mode darker colour: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 darkerColor( vec3 s, vec3 d )
{
    return ( s.x + s.y + s.z < d.x + d.y + d.z ) ? s : d;
}

/**  Blend mode lighten: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 lighten( vec3 s, vec3 d )
{
    return max( s, d );
}

/**  Blend mode screen: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 screen( vec3 s, vec3 d )
{
    return s + d - s * d;
}

/**  Blend mode colour dodge: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 colorDodge( vec3 s, vec3 d )
{
    return d / ( 1.0 - s );
}

/**  Blend mode linear dodge (add): s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 linearDodge( vec3 s, vec3 d )
{
    return s + d;
}

/**  Blend mode lighter colour: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 lighterColor( vec3 s, vec3 d )
{
    return ( s.x + s.y + s.z > d.x + d.y + d.z ) ? s : d;
}

/**  Blend mode overlay: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
float overlay( float s, float d )
{
    return ( d < 0.5 ) ? 2.0 * s * d : 1.0 - 2.0 * ( 1.0 - s ) * ( 1.0 - d );
}

/**  Blend mode overlay: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 overlay( vec3 s, vec3 d )
{
    vec3 c;
    c.x = overlay( s.x, d.x );
    c.y = overlay( s.y, d.y );
    c.z = overlay( s.z, d.z );
    return c;
}

/**  Blend mode soft light: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
float softLight( float s, float d )
{
    return ( s < 0.5 )    ? d - ( 1.0 - 2.0 * s ) * d * ( 1.0 - d )
           : ( d < 0.25 ) ? d + ( 2.0 * s - 1.0 ) * d * ( ( 16.0 * d - 12.0 ) * d + 3.0 )
                          : d + ( 2.0 * s - 1.0 ) * ( sqrt( d ) - d );
}

/**  Blend mode soft light: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 softLight( vec3 s, vec3 d )
{
    vec3 c;
    c.x = softLight( s.x, d.x );
    c.y = softLight( s.y, d.y );
    c.z = softLight( s.z, d.z );
    return c;
}

/**  Blend mode hard light: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
float hardLight( float s, float d )
{
    return ( s < 0.5 ) ? 2.0 * s * d : 1.0 - 2.0 * ( 1.0 - s ) * ( 1.0 - d );
}

/**  Blend mode hard light: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 hardLight( vec3 s, vec3 d )
{
    vec3 c;
    c.x = hardLight( s.x, d.x );
    c.y = hardLight( s.y, d.y );
    c.z = hardLight( s.z, d.z );
    return c;
}

/**  Blend mode vivid light: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
float vividLight( float s, float d )
{
    return ( s < 0.5 ) ? 1.0 - ( 1.0 - d ) / ( 2.0 * s ) : d / ( 2.0 * ( 1.0 - s ) );
}

/**  Blend mode vivid light: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 vividLight( vec3 s, vec3 d )
{
    vec3 c;
    c.x = vividLight( s.x, d.x );
    c.y = vividLight( s.y, d.y );
    c.z = vividLight( s.z, d.z );
    return c;
}

/**  Blend mode linear light: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 linearLight( vec3 s, vec3 d )
{
    return 2.0 * s + d - 1.0;
}

/**  Blend mode pin light: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
float pinLight( float s, float d )
{
    return ( 2.0 * s - 1.0 > d ) ? 2.0 * s - 1.0 : ( s < 0.5 * d ) ? 2.0 * s
                                                                   : d;
}

/**  Blend mode pin light: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 pinLight( vec3 s, vec3 d )
{
    vec3 c;
    c.x = pinLight( s.x, d.x );
    c.y = pinLight( s.y, d.y );
    c.z = pinLight( s.z, d.z );
    return c;
}

/**  Blend mode hard mix: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 hardMix( vec3 s, vec3 d )
{
    return floor( s + d );
}

/**  Blend mode difference: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 difference( vec3 s, vec3 d )
{
    return abs( d - s );
}

/**  Blend mode exclusion: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 exclusion( vec3 s, vec3 d )
{
    return s + d - 2.0 * s * d;
}

/**  Blend mode subtract: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 subtract( vec3 s, vec3 d )
{
    return s - d;
}

/**  Blend mode divide: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 divide( vec3 s, vec3 d )
{
    return s / d;
}

/**  rgb<-->hsv functions by Sam Hocevar http://lolengine.net/blog/2013/07/27/rgb-to-hsv-in-glsl
 *
 * @param c  The colour (RGB). (in)
 *
 * @return
 *   The colour (HSV).
 **/
vec3 rgb2hsv( vec3 c )
{
    vec4 K = vec4( 0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0 );
    vec4 p = mix( vec4( c.bg, K.wz ), vec4( c.gb, K.xy ), step( c.b, c.g ) );
    vec4 q = mix( vec4( p.xyw, c.r ), vec4( c.r, p.yzx ), step( p.x, c.r ) );

    float d = q.x - min( q.w, q.y );
    float e = 1.0e-10;
    return vec3( abs( q.z + ( q.w - q.y ) / ( 6.0 * d + e ) ), d / ( q.x + e ), q.x );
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
    vec4 K = vec4( 1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0 );
    vec3 p = abs( fract( c.xxx + K.xyz ) * 6.0 - K.www );
    return c.z * mix( K.xxx, clamp( p - K.xxx, 0.0, 1.0 ), c.y );
}

/**  Blend mode hue: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 hue( vec3 s, vec3 d )
{
    d = rgb2hsv( d );
    d.x = rgb2hsv( s ).x;
    return hsv2rgb( d );
}

/**  Blend mode colour: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 color( vec3 s, vec3 d )
{
    s = rgb2hsv( s );
    s.z = rgb2hsv( d ).z;
    return hsv2rgb( s );
}

/**  Blend mode saturation: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 saturation( vec3 s, vec3 d )
{
    d = rgb2hsv( d );
    d.y = rgb2hsv( s ).y;
    return hsv2rgb( d );
}

/**  Blend mode luminosity: s over d.
 *
 * @param s  The blend colour. (in)
 * @param d  The base colour. (in)
 *
 * @return
 *   The blended colour.
 **/
vec3 luminosity( vec3 s, vec3 d )
{
    float d_lum = dot( d, vec3( 0.3, 0.59, 0.11 ) );
    float s_lum = dot( s, vec3( 0.3, 0.59, 0.11 ) );
    float lum = s_lum - d_lum;
    vec3  c = d + lum;
    float min_c = min( min( c.x, c.y ), c.z );
    float max_c = max( max( c.x, c.y ), c.z );
    if ( min_c < 0.0 )
        return s_lum + ( ( c - s_lum ) * s_lum ) / ( s_lum - min_c );
    else if ( max_c > 1.0 )
        return s_lum + ( ( c - s_lum ) * ( 1.0 - s_lum ) ) / ( max_c - s_lum );
    else
        return c;
}
/**  The frame at a pixel offset.
 *
 * @param x      Offset in x (pixels). (in)
 * @param y      Offset in y (pixels). (in)
 * @param delta  Extra offset (UV). (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 sample( const int x, const int y, vec2 delta )
{
    vec2 uv = ( gl_FragCoord.xy + vec2( x, y ) ) / resolution.xy;
    uv = uv + delta;
    // uv.y = 1.0 - uv.y;

    // return texture(iChannel0, uv).xyz;

    return interpolation * texture( tex0, uv ).xyz + ( 1.0 - interpolation ) * texture( tex1, uv ).xyz;
}



/** Entry point of this shader stage (the file description says what it draws). */
void main( void )
{
    vec2  src_size = vec2( 1.0 / resolution.x, 1.0 / resolution.y );
    vec2  uv = gl_FragCoord.xy / resolution.xy;
    float n = float( ( Radius + 1 ) * ( Radius + 1 ) );
    int   i;
    int   j;
    vec3  m0 = vec3( 0.0 );
    vec3  m1 = vec3( 0.0 );
    vec3  m2 = vec3( 0.0 );
    vec3  m3 = vec3( 0.0 );
    vec3  s0 = vec3( 0.0 );
    vec3  s1 = vec3( 0.0 );
    vec3  s2 = vec3( 0.0 );
    vec3  s3 = vec3( 0.0 );
    vec3  c;

    vec2  q;
    vec2  r;
    vec2  c3 = 1000.0 * gl_FragCoord.xy / resolution.xy;
    float f = pattern( c3 * 0.01, q, r );
    vec3  col = mix( Color1, Color2, clamp( ( f * f ) * 4.0, 0.0, 1.0 ) );
    col = Color2;
    col = mix( col, Color3, clamp( length( q ), 0.0, 1.0 ) );
    col = mix( col, Color4, clamp( length( r.x ), 0.0, 1.0 ) );

    vec3 col2 = ( 0.2 * f * f * f + 0.6 * f * f + 0.5 * f ) * col;
    vec2 delta = col2.xy * 0.025;

    const vec3 lumi = vec3( 0.2126, 0.7152, 0.0722 );

    vec3 hc = sample( -1, -1, delta ) * 1.0 + sample( 0, -1, delta ) * 2.0
              + sample( 1, -1, delta ) * 1.0 + sample( -1, 1, delta ) * -1.0
              + sample( 0, 1, delta ) * -2.0 + sample( 1, 1, delta ) * -1.0;

    vec3 vc = sample( -1, -1, delta ) * 1.0 + sample( -1, 0, delta ) * 2.0
              + sample( -1, 1, delta ) * 1.0 + sample( 1, -1, delta ) * -1.0
              + sample( 1, 0, delta ) * -2.0 + sample( 1, 1, delta ) * -1.0;

    vec3 c2 = sample( 0, 0, delta );

    c2 -= pow( max( c2, 0.0 ), vec3( 0.2126, 0.7152, 0.0722 ) ) * pow( dot( lumi, vc * vc + hc * hc ), 0.5 );


    uv = uv + delta;

    for ( int j = -Radius; j <= 0; ++j )
    {
        for ( int i = -Radius; i <= 0; ++i )
        {
            // c = texture(iChannel0, uv + vec2(i,j) * src_size).rgb;
            c = interpolation * texture( tex0, uv + vec2( i, j ) * src_size ).rgb
                + ( 1.0 - interpolation ) * texture( tex1, uv + vec2( i, j ) * src_size ).rgb;
            m0 += c;
            s0 += c * c;
        }
    }

    for ( int j = -Radius; j <= 0; ++j )
    {
        for ( int i = 0; i <= Radius; ++i )
        {
            // c = texture(iChannel0, uv + vec2(i,j) * src_size).rgb;
            c = interpolation * texture( tex0, uv + vec2( i, j ) * src_size ).rgb
                + ( 1.0 - interpolation ) * texture( tex1, uv + vec2( i, j ) * src_size ).rgb;
            m1 += c;
            s1 += c * c;
        }
    }

    for ( int j = 0; j <= Radius; ++j )
    {
        for ( int i = 0; i <= Radius; ++i )
        {
            // c = texture(iChannel0, uv + vec2(i,j) * src_size).rgb;
            c = interpolation * texture( tex0, uv + vec2( i, j ) * src_size ).rgb
                + ( 1.0 - interpolation ) * texture( tex1, uv + vec2( i, j ) * src_size ).rgb;
            m2 += c;
            s2 += c * c;
        }
    }

    for ( int j = 0; j <= Radius; ++j )
    {
        for ( int i = -Radius; i <= 0; ++i )
        {
            // c = texture(iChannel0, uv + vec2(i,j) * src_size).rgb;
            c = interpolation * texture( tex0, uv + vec2( i, j ) * src_size ).rgb
                + ( 1.0 - interpolation ) * texture( tex1, uv + vec2( i, j ) * src_size ).rgb;
            m3 += c;
            s3 += c * c;
        }
    }


    vec4  result = vec4( 0.0 );
    float min_sigma2 = 1e+2;
    m0 /= n;
    s0 = abs( s0 / n - m0 * m0 );

    float sigma2 = s0.r + s0.g + s0.b;
    if ( sigma2 < min_sigma2 )
    {
        min_sigma2 = sigma2;
        result = vec4( m0, 1.0 );
    }

    m1 /= n;
    s1 = abs( s1 / n - m1 * m1 );

    sigma2 = s1.r + s1.g + s1.b;
    if ( sigma2 < min_sigma2 )
    {
        min_sigma2 = sigma2;
        result = vec4( m1, 1.0 );
    }

    m2 /= n;
    s2 = abs( s2 / n - m2 * m2 );

    sigma2 = s2.r + s2.g + s2.b;
    if ( sigma2 < min_sigma2 )
    {
        min_sigma2 = sigma2;
        result = vec4( m2, 1.0 );
    }

    m3 /= n;
    s3 = abs( s3 / n - m3 * m3 );

    sigma2 = s3.r + s3.g + s3.b;
    if ( sigma2 < min_sigma2 )
    {
        min_sigma2 = sigma2;
        result = vec4( m3, 1.0 );
    }


    vec4 res2 = vec4( overlay( screen( result.rgb, c2.rgb ), result.rgb ), 1.0 );

    // vec3 col3 = texture(iChannel0, gl_FragCoord.xy / iResolution.xy + col2.xy * 0.05 ).xyz;
    vec3 col3 = interpolation * texture( tex0, gl_FragCoord.xy / resolution.xy + col2.xy * 0.05 ).xyz
                + ( 1.0 - interpolation ) * texture( tex1, gl_FragCoord.xy / resolution.xy + col2.xy * 0.05 ).xyz;


    fragColor = vec4( saturation( col3, res2.rgb ), 1.0 );
    fragColor.rgb = mix( fragColor.rgb, result.rgb, 0.30 * audioBeat );

    // fragColor = res2;
}
