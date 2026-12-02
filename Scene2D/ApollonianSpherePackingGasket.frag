#version 330 core
/*****************************************************************************\
 *                              ApollonianSpherePackingGasket.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  APOLLONIAN SPHERE PACKING GASKET: Raymarched infinite 3D Apollonian sphere packing gasket formed by recursive
 *  sphere inversions.
 *
 *  Mutually tangent "kissing" spheres create an infinite fractal foam with jewel refractions, specular mirror
 *  reflections, and audio-reactive metric scaling.
 *
 *    sceneAdvance -> navigates camera through the Apollonian sphere foam: the music carries most of the flight
 *                    (integrated; without music it creeps on time)
 *    audioPhase   -> the gems' colours wander with the music (integrated)
 *    audioKick    -> flashes sphere facet contact points, jewel glints and rims (light only)
 *    audioChromaHue-> shifts jewel dispersion reflection colors
 *
 *  Per-activation variety:
 *    gasketP  float Apollonian sphere packing density      (0.5..2.2)
 *    fractalP float sphere inversion recursion scale       (0.5..2.0)
 *    speedP   float camera navigation velocity             (0.5..2.0)
 *    hueP     float jewel reflection hue offset            (0..6.28)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float gasketP;  ///< Gasket knob: Apollonian sphere packing density, 0.5..2.2.
uniform float fractalP; ///< Fractal knob: sphere inversion recursion scale, 0.5..2.
uniform float speedP;   ///< Speed knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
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
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2D( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}

/**  3D Apollonian sphere packing distance estimator Soft-max, used to carve a smooth clearance bubble around the
 * camera out of the distance field: the flight can never clip through geometry -- a would-be collision becomes a
 * soft bulge sliding past the lens.
 *
 * @param a  One distance. (in)
 * @param b  The other distance. (in)
 * @param k  Blend width. (in)
 *
 * @return
 *   The smooth maximum.
 **/
float smax( float a, float b, float k )
{
    float h = clamp( 0.5 - 0.5 * ( a - b ) / k, 0.0, 1.0 );
    return mix( a, b, h ) + k * h * ( 1.0 - h );
}

/**  Apollonian sphere-packing distance estimator.
 *
 * @param p     The point. (in)
 * @param gsk   Gasket knob (inversion constant). (in)
 * @param frc   Fractal knob (fold size). (in)
 * @param trap  Receives the orbit trap. (out)
 *
 * @return
 *   The distance estimate.
 **/
float apollonianSDF( vec3 p, float gsk, float frc, out float trap )
{
    float scale = 1.0;
    trap = 1e5;

    for ( int i = 0; i < 7; ++i )
    {
        p = -1.0 + 2.0 * fract( 0.5 * p + 0.5 );

        float r2 = dot( p, p );
        trap = min( trap, r2 );

        // Sphere inversion: r2_min / r2
        float k = max( ( 1.2 * frc ) / r2, 1.0 );
        p *= k;
        scale *= k;
    }

    // Sphere-foam cut: the tangent-sphere reading needs the classic
    // plane cut |p.y|/scale; the old cylinder cut length(p.xy) rendered as
    // tube spaghetti that averaged into featureless gravel on screen.
    return 0.25 * abs( p.y ) / scale;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float gsk = ( gasketP > 0.0 ) ? gasketP : 1.0;
    float frc = ( fractalP > 0.0 ) ? fractalP : 1.0;
    // The inversion radius is 1.2*frc (squared). The cell edges of the fold
    // sit at r2 >= 2, so up to frc = 1.67 they are never inverted and stay
    // open foam-free corridors -- which is where the camera flies (below).
    // The preset's top of range (2.0) inverts the edges too and closes the
    // last corridor; measured min clearance along the edge drops from 0.25
    // (the estimator's ceiling) to 0.000. Remap the preset range 0.5..2.0
    // onto 0.5..1.5 instead of clamping, so the full range still varies
    // the density.
    frc = 0.5 + ( frc - 0.5 ) * ( 1.0 / 1.5 );
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    // The flight: the music carries most of it (sceneAdvance runs about 0.05 a second under music and stands in
    // silence), the clock keeps a creep (B2, 20.11.2026: the scene measured among the 5 % least reactive).
    float t = time * 0.12 * spd + sceneAdvance * 2.2 * spd;

    // Glide along a CELL EDGE of the fold (x = y = 1 in fold space, i.e.
    // divided by gsk in world space, because the march evaluates the field
    // at p*gsk). The previous "corridor" at y = 0.62 was anything but: that
    // point lies inside the inversion sphere (r2 < 1.2*frc) for every
    // preset value, i.e. in the densest part of the foam, and a NumPy port
    // of apollonianSDF measured the camera within 0.05 of a surface 26-98 %
    // of the time (fractalP 1.0..2.0) and inside the 0.38 clearance bubble
    // 100 % of the time. The picture was the bubble's inner wall, not a
    // corridor. The edge line has the estimator's maximum clearance (0.25,
    // a real distance of ~1) for the whole remapped fractalP range; the
    // weave is kept small because clearance falls linearly with the y
    // excursion (the cut plane is y = 0 in fold space). Worst case along
    // this course: 0.15 at the top of the range, never inside the bubble's
    // reach of the foam.
    vec3 ro = vec3( 1.0 + 0.25 * sin( t * 0.5 ), 1.0 + 0.12 * sin( t * 0.33 ), t * 0.55 * gsk ) / gsk;
    vec3 rd = normalize( vec3( uv, 1.35 ) ); // was 1.35 - 0.20*audioKick: FOV jumped on every kick
    rd.yz = rot2D( 0.22 * sin( t * 0.27 ) ) * rd.yz;
    rd.xz = rot2D( t * 0.15 ) * rd.xz;

    // (The old discrete "walk free" loop teleported the camera in 0.3-unit
    // jumps whenever the corridor closed -- replaced by the smax clearance
    // bubble in the march below, which is continuous by construction.)
    float d_o = 0.0;
    float hit_dist = -1.0;
    float trap_min = 1e5;
    int   steps = 0;
    vec3  hit_p = vec3( 0.0 ); // guarded by hit_dist, but the compiler cannot see that

    for ( int i = 0; i < 90; ++i )
    {
        vec3  p = ro + rd * d_o;
        float cur_trap;
        float d_s = apollonianSDF( p * gsk, gsk, frc, cur_trap );
        d_s = smax( d_s, 0.38 - length( p - ro ), 0.12 ); // camera clearance bubble
        trap_min = min( trap_min, cur_trap );
        steps = i;

        if ( d_s < 0.0008 + 0.0012 * d_o )
        {
            hit_dist = d_o;
            hit_p = p;
            break;
        }
        if ( d_o > 9.0 )
            break;
        d_o += d_s * 0.85;
    }

    vec3 deep = imgPalette( 0.62 ) * 0.06 + vec3( 0.01, 0.012, 0.03 );
    vec3 col = deep;

    if ( hit_dist > 0.0 )
    {
        vec2  e = vec2( 0.0015, 0.0 );
        float t_u;
        vec3  n = normalize( vec3( apollonianSDF( ( hit_p + e.xyy ) * gsk, gsk, frc, t_u )
                                       - apollonianSDF( ( hit_p - e.xyy ) * gsk, gsk, frc, t_u ),
                                   apollonianSDF( ( hit_p + e.yxy ) * gsk, gsk, frc, t_u )
                                       - apollonianSDF( ( hit_p - e.yxy ) * gsk, gsk, frc, t_u ),
                                   apollonianSDF( ( hit_p + e.yyx ) * gsk, gsk, frc, t_u )
                                       - apollonianSDF( ( hit_p - e.yyx ) * gsk, gsk, frc, t_u ) ) );

        vec3  light_dir = normalize( vec3( 0.4, 0.85, -0.45 ) );
        float diff = max( dot( n, light_dir ), 0.0 );
        float spec = pow( max( dot( reflect( -light_dir, n ), -rd ), 0.0 ), 48.0 );

        // Jewel colour from the ORBIT TRAP (constant per sphere, so each
        // sphere reads as one gem) -- no per-pixel photo hash, which is what
        // shredded the old picture into salt-and-pepper.
        // QUANTISED trap: the raw trap value sweeps continuously across a
        // large sphere, so feeding it to the palette painted hue STRIPES over
        // every big sphere. floor() gives one gem tone per trap class -- flat
        // colour per sphere, stripes gone; the tiny advance drift shifts all
        // gems together, never spatially.
        float gem_class = floor( trap_min * 5.0 ) * 0.2;
        vec3  jewel = imgPalette( fract( gem_class * 0.83 + 0.02 * audioAdvance + 0.04 * audioPhase ) );
        jewel = mix( jewel, img( n.xy * 0.25 + 0.5 ), 0.22 );

        // Iteration-count occlusion: crevices between kissing spheres darken.
        float ao = clamp( 1.0 - float( steps ) * 0.011, 0.25, 1.0 );
        float rim = pow( 1.0 - max( dot( n, -rd ), 0.0 ), 3.0 );

        col = jewel * ( 0.38 + 1.25 * diff ) * ao;
        col += spec * vec3( 1.0, 0.96, 0.88 ) * ( 0.8 + 1.6 * audioKick );
        col += jewel * rim * ( 0.55 + 0.45 * clamp( audioKick, 0.0, 1.0 ) );

        col = mix( col, deep, 1.0 - exp( -hit_dist * 0.30 ) );
    }

    if ( audioChromaHue != 0.0 )
        if ( hue > 0.001 )
            col = hueRot( col, hue );

    fragColor = vec4( col, 1.0 );
}
