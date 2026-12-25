#version 330 core
/*****************************************************************************\
 *                              EventHorizon.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A Schwarzschild black hole with gravitational lensing and a Keplerian accretion disk, integrated per-pixel from
 *  the actual light-bending equation rather than an approximation.
 *
 *  Each pixel's photon is stepped through d2u/dphi2 = 3 M u^2 - u in its own orbit plane until it escapes, falls
 *  in, or
 *  crosses the disk; the photo becomes the background starfield, so lensed pixels visibly smear the slideshow
 *  around the
 *  shadow. audioSwell deepens the black hole's mass so the shadow breathes, audioAdvance drives the
 *  camera's orbit and the disk's turbulent banding, integrated so it stays jump-free, audioLevel pulls the camera
 *  closer, audioKick brightens the photon ring at the shadow's edge, audioHigh adds point-star sparkle from the
 *  photo's
 *  own highlights, audioMusic and audioDrop lift the sky and overall exposure, audioBeat adds a light pulse, and
 *  audioChromaHue nudges the disk's colour through a bounded hue rotation.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// BlackHole.frag — Schwarzschild lensing with an accretion disk.
// -----------------------------------------------------------------------
// Photons are integrated in the orbit plane using the standard relativistic
// equation for the inverse radius u = 1/r:
//
//     d2u/dphi2 + u = 3 M u^2
//
// The 3Mu^2 term is the whole of general relativity here: drop it and light
// travels in a straight line, keep it and you get the photon sphere, the
// shadow and the Einstein ring for free.  Each pixel steps its own photon
// forward in phi until it either falls in, escapes, or crosses the disk.
//
// The photo becomes the star field behind the hole, so the lensing visibly
// smears the slideshow around the shadow.
// -----------------------------------------------------------------------

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioSwell;     ///< slow envelope, the calm replacement for the fast one (V7d)
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform float audioMusic;     ///< Music presence, 0..1 (low when there is no music, e.g. speech in the background).

uniform float massP; ///< preset: how strongly it lenses
uniform float diskP; ///< preset: disk brightness
uniform float tiltP; ///< preset: viewing angle onto the disk

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Texture coordinate. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 *
 * (Until 03.12.2026 this scene declared tex0 alone and showed the old photo to the cross-fade's last frame and the new
 * one from the next -- EventHorizon's sky changed in one frame on the catalogue bench.)
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}
/**  The photo at a coordinate and mip level: the cross-fade of tex0 and tex1.
 *
 * @param uv   Texture coordinate. (in)
 * @param lod  Mip level. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
}

/**  Blackbody-ish ramp for the disk: inner edge white-hot, outer edge deep red.
 *
 * @param t  Position from the outer (0) to the inner edge (1). (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 diskColour( float t )
{
    vec3 hot = vec3( 1.15, 1.05, 0.95 );
    vec3 mid = vec3( 1.20, 0.62, 0.20 );
    vec3 cool = vec3( 0.55, 0.12, 0.05 );
    return ( t < 0.5 ) ? mix( cool, mid, t * 2.0 ) : mix( mid, hot, ( t - 0.5 ) * 2.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = gl_FragCoord.xy / resolution;
    vec2 q = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    // ---- camera ----
    // Slow orbit around the hole; the tilt decides how much of the disk's far
    // side is lifted over the top by the lensing (the "Interstellar" halo).
    float orbit = audioAdvance * 0.09;
    // Elevation above the disk plane.  Too shallow and the disk is edge-on and
    // fills the frame as a bar; this keeps 20-45 degrees, where the far side
    // lifts over the shadow.
    float tilt = 0.34 + 0.42 * tiltP + 0.06 * sin( audioAdvance * 0.05 );
    // Well OUTSIDE the disk's outer radius — a camera inside it sees nothing
    // but a wall of disk.
    float cam_r = 15.0 - 1.0 * audioSwell;

    // Proper spherical placement, so |ro| really is cam_r.
    vec3 ro = cam_r * vec3( cos( tilt ) * sin( orbit ), sin( tilt ), cos( tilt ) * cos( orbit ) );
    vec3 fw = normalize( -ro );
    vec3 rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), fw ) );
    vec3 up = cross( fw, rt );
    vec3 rd = normalize( fw * 1.5 + rt * q.x + up * q.y );

    // Mass: the bass literally deepens the well, so the shadow breathes.
    // the mass bends the whole frame: on the slow swell (02.12.2026: on the bass, the frame pumped with every note)
    float M = ( 0.40 + 0.45 * massP ) * ( 1.0 + 0.45 * audioSwell );

    // ---- set up the photon's orbit plane ----
    // Everything happens in the plane spanned by the camera position and the
    // ray direction, which turns the 3D problem into a 2D one.
    vec3 nrm = normalize( cross( ro, rd ) );
    vec3 e1 = normalize( ro );
    vec3 e2 = normalize( cross( nrm, e1 ) );

    float r0 = length( ro );
    float u = 1.0 / r0;
    // du/dphi from the ray's radial component at the start.
    float du = -dot( rd, e1 ) / dot( rd, e2 ) * u;

    float     phi = 0.0;
    const int Steps = 300; // adaptive dphi: near-shadow rays need the extra budget
    // Adaptive step: fine near the photon sphere (large u), coarse far out.
    // The fixed 0.055 quantised the escape direction next to the shadow and
    // broke the lensed sky into the coarse blocks the user reported.
    float dphi = 0.055;

    vec3  col = vec3( 0.0 );
    float disk_acc = 0.0;
    bool  captured = false;
    vec3  escape_dir = rd;

    float prev_y = dot( ro, vec3( 0.0, 1.0, 0.0 ) );

    for ( int i = 0; i < Steps; ++i )
    {
        // Leapfrog on d2u/dphi2 = 3 M u^2 - u
        dphi = 0.055 / ( 1.0 + 9.0 * M * u );
        float acc = 3.0 * M * u * u - u;
        du += acc * dphi;
        u += du * dphi;
        phi += dphi;

        if ( u <= 1e-4 )
        {
            escape_dir = normalize( cos( phi ) * e1 + sin( phi ) * e2 );
            break;
        }
        float r = 1.0 / u;
        if ( r < 2.0 * M )
        {
            captured = true;
            break;
        } // through the horizon

        vec3  p = ( cos( phi ) * e1 + sin( phi ) * e2 ) * r;
        float y = p.y;

        // ---- disk crossing ----
        // The disk is razor thin, so test for a SIGN CHANGE of y rather than
        // "is y small": a thickness test would miss it at grazing angles and
        // make the disk flicker as the camera moves.
        if ( prev_y * y < 0.0 )
        {
            float t = prev_y / ( prev_y - y );
            float rc = mix( 1.0 / max( u - du * dphi, 1e-4 ), r, t );
            float r_in = 3.0 * M; // innermost stable orbit
            float r_out = 9.0 * M;
            if ( rc > r_in && rc < r_out )
            {
                float s = clamp( ( rc - r_in ) / ( r_out - r_in ), 0.0, 1.0 );

                // Keplerian orbit -> Doppler beaming: the side coming toward
                // the camera is brighter and bluer.  Without this the disk
                // reads as a flat ring instead of a rotating one.
                vec3  pc = normalize( vec3( p.x, 0.0, p.z ) );
                vec3  vel = normalize( cross( vec3( 0.0, 1.0, 0.0 ), pc ) );
                float beta = 0.42 * inversesqrt( max( rc / M, 1.0 ) );
                float dop = 1.0 / ( 1.0 - beta * dot( vel, normalize( -rd ) ) );
                dop = clamp( dop, 0.35, 2.6 );

                // Turbulent banding so the disk has texture, driven by an
                // INTEGRATED phase (never time x level) to stay flicker-free.
                float band = 0.65 + 0.35 * sin( rc * 9.0 - audioAdvance * 2.2 + atan( p.z, p.x ) * 3.0 );
                band *= 0.75 + 0.5 * sin( atan( p.z, p.x ) * 7.0 + audioAdvance * 1.1 );

                float bright = ( 1.0 - s ) * ( 1.0 - s ) * band * pow( dop, 3.0 );
                col += diskColour( 1.0 - s ) * bright * ( 1.4 + 2.6 * diskP );
                disk_acc += bright;
            }
        }
        prev_y = y;
    }

    if ( !captured )
    {
        // The photo IS the sky: the lensed direction decides where we sample,
        // so the slideshow gets dragged around the shadow and forms the ring.
        // (both ways round alike: the photo's edge stood in the sky as a line, dragged round the shadow)
        vec2 sky = vec2( abs( atan( escape_dir.z, escape_dir.x ) ) / 3.14159265,
                         acos( clamp( escape_dir.y, -1.0, 1.0 ) ) / 3.14159265 );
        // textureLod(..., 0) on purpose: next to the shadow the lensed
        // direction changes enormously between adjacent pixels, so the
        // automatic derivative picks a very coarse mip and the sky breaks into
        // hard blocks.  Averaging a few taps takes the aliasing back out.
        vec3 star = imgLod( clamp( sky, 0.0, 1.0 ), 0.0 );
        star += imgLod( clamp( sky + vec2( 0.002, 0.0 ), 0.0, 1.0 ), 0.0 );
        star += imgLod( clamp( sky + vec2( -0.002, 0.0 ), 0.0, 1.0 ), 0.0 );
        star += imgLod( clamp( sky + vec2( 0.0, 0.002 ), 0.0, 1.0 ), 0.0 );
        star *= 0.25;

        // Darken the sky so the disk stays the brightest thing in frame.
        col += star * star * ( 0.30 + 0.25 * audioMusic );

        // Point stars from the photo's own highlights.  A gentle exponent here
        // turns every bright patch of the picture into a white blob that the
        // lensing then smears into arcs — keep it sharp and faint.
        float lum = dot( star, vec3( 0.299, 0.587, 0.114 ) );
        col += vec3( 0.9, 0.95, 1.1 ) * pow( lum, 16.0 ) * ( 0.25 + 0.45 * audioHigh );
    }

    // Photon ring: a thin bright rim right at the shadow's edge.
    float ring = smoothstep( 0.0, 1.2, disk_acc ) * ( 1.0 - smoothstep( 1.2, 3.0, disk_acc ) );
    col += vec3( 1.0, 0.85, 0.65 ) * ring * ( 0.25 + 0.9 * audioKick );

    // Bounded hue nudge: chromaHue can carry a full turn, so send it through a
    // sine or the disk leaves the plausible fire palette entirely.
    float hr = 0.13 * sin( audioChromaHue );
    col.rb = mat2( cos( hr ), -sin( hr ), sin( hr ), cos( hr ) ) * col.rb;

    // (03.12.2026: the drums' and the drop's gain of the whole frame at 40 % -- the recheck of the catalogue bench)
    col *= 1.0 + 0.12 * audioBeat + 0.32 * audioDrop;
    col = col / ( 1.0 + col * 0.42 );
    fragColor = vec4( col, interpolation );
}
