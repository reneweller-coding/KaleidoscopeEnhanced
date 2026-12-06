#version 330 core
/*****************************************************************************\
 *                              MeshSeismograph.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MESH SEISMOGRAPH: a real drum seismograph -- the cast-iron base with its pen arm (model=) and the paper drum
 *  (model2=) turning under the pen on time.
 *
 *  The trace on the paper is REAL: the last revolution of the drum carries the bass energy of the last eighteen
 *  seconds, read from the engine's spectrogram ring (texSpectro) at the age each point on the paper passed under
 *  the pen, drawn as a wandering ink line; older revolutions are the faint helix of earlier traces. A desk lamp
 *  with the swell; the kick makes the pen's ink bloom. The mesh counterpart of the procedural SeismographDrum.
 *
 *  Audio Reactivity:
 *    texSpectro (bass band history) -> the trace (light: ink on paper)
 *    audioKick  -> ink bloom at the pen (light)
 *    audioSwell -> lamp (slow)
 *    time       -> the drum turns (continuous, vertex stage)
 *
 *  Per-instance: sizeP, drumP, drumXP/YP/ZP. Per-activation variety: hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform sampler2DArray texMeshMaterial;        ///< the base
uniform int            texMeshMaterialLayers;  ///< Number of layers in texMeshMaterial.
uniform sampler2DArray texMeshMaterial2;       ///< the drum
uniform int            texMeshMaterialLayers2; ///< Number of layers in the second mesh's material textures.

uniform sampler2D texSpectro;  ///< 32 log-spaced bands across, ~20 s of history down (ring)
uniform float     spectroHead; ///< T coordinate of "now"
uniform float     spectroFill; ///< How full the spectrogram ring texSpectro is, 0..1 (after a scene start).

uniform float time;       ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioKick;  ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell; ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel; ///< Overall loudness, 0..1.

uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vPos;    ///< Position (from the vertex stage).
in vec3  vLocal;  ///< Object-space position (from the vertex stage).
in float vBg;     ///< Background flag (from the vertex stage).
in float vDrum;   ///< Drum (from the vertex stage).
in float vTurn;   ///< Turn (from the vertex stage).

const float Dist = 46.0;       ///< Distance of the main object from the camera (world units).
const float Ground = -16.0;    ///< Height of the ground (world units).
const float Rate = 0.35;       ///< Turning speed of the drum (radians per second).
const float PenAngle = 1.5708; ///< the pen touches the top of the drum (+Y in the drum's frame at turn 0)

// ---- shadow map of the scene's lamp (Tools/scenegen/patch_shadow3d.py) ----
uniform float           shadowPass;                           ///< 1 during the shadow map's depth-only pass.
uniform sampler2DShadow texShadow;                            ///< The lamp's shadow map (depth comparison).
uniform float           shadowTexel;                          ///< Size of a shadow-map texel (texture coordinates).
uniform float           shadowMapP; ///< Lamp shadow: 0 = none (the old look, no depth pass) .. 1 = full.
const vec3              SmLamp = vec3( 0.3, 0.7, -0.5 );      ///< Toward the lamp main() shades with.
const vec3              SmCentre = vec3( 0.0, Ground, Dist ); ///< Centre of the shadow box (world units).
const float             SmBox = 30.0;                         ///< Half size of the shadow box (world units).

/**  A point in the clip space of the lamp's shadow map: an orthographic view along the lamp onto the box around
 * SmCentre.
 *
 * @param p  The point (world units). (in)
 *
 * @return
 *   Its clip coordinates (w = 1).
 *
 * The construction of RenderPipeline::updateLightMatrixGeneric() -- eye 2 SmBox out along the lamp, looking at the
 * box centre, near 0.1, far 4 SmBox -- but along the scene's own lamp, so the shadows fall where its light says.
 **/
vec4 smClip( vec3 p )
{
    vec3  l = normalize( SmLamp );
    vec3  f = -l;
    vec3  up = ( abs( f.y ) > 0.98 ) ? vec3( 1.0, 0.0, 0.0 ) : vec3( 0.0, 1.0, 0.0 );
    vec3  s = normalize( cross( f, up ) );
    vec3  u = cross( s, f );
    vec3  q = p - SmCentre - l * ( 2.0 * SmBox );
    float zn = 0.1, zf = 4.0 * SmBox;
    return vec4( dot( q, s ) / SmBox, dot( q, u ) / SmBox, ( 2.0 * dot( q, f ) - zf - zn ) / ( zf - zn ), 1.0 );
}

/**  How much of the lamp's light reaches a point: the shadow map, 3 x 3 taps on top of the hardware's own 2 x 2
 * comparison filter, the lookup lifted off the surface along its normal (no self-shadowing stripes).
 *
 * @param p  The point (world units). (in)
 * @param n  Its normal (unit length). (in)
 *
 * @return
 *   1 lit .. 0 in shadow; 1 outside the box.
 **/
float smShadow( vec3 p, vec3 n )
{
    vec3  l = normalize( SmLamp );
    float ndl = max( dot( n, l ), 0.0 );
    vec4  c = smClip( p + n * ( 2.0 * SmBox * shadowTexel * 2.2 / max( ndl, 0.15 ) ) );
    vec3  t = c.xyz * 0.5 + 0.5;
    if ( t.z > 1.0 || any( lessThan( t.xy, vec2( 0.0 ) ) ) || any( greaterThan( t.xy, vec2( 1.0 ) ) ) )
        return 1.0;
    float bias = 0.0006 + 0.0030 * ( 1.0 - ndl );
    float s = 0.0;
    for ( int y = -1; y <= 1; ++y )
        for ( int x = -1; x <= 1; ++x )
            s += texture( texShadow, vec3( t.xy + vec2( float( x ), float( y ) ) * 1.5 * shadowTexel, t.z - bias ) );
    return s / 9.0;
}
// ---- end of the shadow map ----

// ---- light shafts of the scene's lamp (Tools/scenegen/patch_shaft3d.py) ----
uniform float shaftP; ///< Light shafts in the haze: 0 = none (the old look) .. 1 = strong; acts only with shadowMapP >
                      ///< 0.
const vec3 ShaftCol = vec3( 1.0, 0.9, 0.75 ); ///< Colour of the lamp's light in the haze.

/**  Whether the lamp sees a point in the air: one lookup of the shadow map (the hardware's 2 x 2 comparison filter).
 *
 * @param p  The point (world units). (in)
 *
 * @return
 *   1 lit .. 0 in an object's shadow; 1 outside the map.
 **/
float smLit( vec3 p )
{
    vec3 t = smClip( p ).xyz * 0.5 + 0.5;
    if ( t.z > 1.0 || any( lessThan( t.xy, vec2( 0.0 ) ) ) || any( greaterThan( t.xy, vec2( 1.0 ) ) ) )
        return 1.0;
    return textureLod( texShadow, vec3( t.xy, t.z - 0.0015 ), 0.0 );
}

/**  The lamp's light scattered toward the eye by a thin haze over the floor, added to a pixel: light shafts with the
 * objects' shadows cut into them.
 *
 * @param col  The pixel's colour so far, 0..1. (in)
 * @param p    The surface point the pixel shows (world units, the eye at the origin); of the sky shell only the
 *             direction counts. (in)
 * @param sky  True for the sky shell: the ray ends on the floor (below the horizon) or leaves the haze. (in)
 *
 * @return
 *   The colour with the haze's light added (a screen blend, stays in 0..1).
 *
 * 12 steps through the part of the ray inside a sphere of 1.6 SmBox around SmCentre, the start jittered with a
 * static interleaved-gradient noise; the haze's density falls with the height above the floor and toward the edge of
 * the sphere; a Henyey-Greenstein lobe (g = 0.45) toward the lamp; 0.75 .. 1 with the slow swell.
 **/
vec3 smShafts( vec3 col, vec3 p, bool sky )
{
    const int   Steps = 12;
    const float G = 0.45;
    float       radius = 1.6 * SmBox;
    vec3        dir = normalize( p );
    float       b = dot( dir, SmCentre );
    float       disc = b * b - dot( SmCentre, SmCentre ) + radius * radius;
    if ( disc <= 0.0 )
        return col;
    float root = sqrt( disc );
    float t0 = max( b - root, 0.0 );
    float t1 = b + root;
    if ( !sky )
        t1 = min( t1, length( p ) );
    else if ( dir.y < -0.004 )
        t1 = min( t1, SmCentre.y / dir.y );
    if ( t1 <= t0 )
        return col;
    float ds = ( t1 - t0 ) / float( Steps );
    float jit = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
    float sum = 0.0;
    for ( int i = 0; i < Steps; ++i )
    {
        vec3  q = dir * ( t0 + ( float( i ) + jit ) * ds );
        float fog = exp( -max( q.y - SmCentre.y, 0.0 ) / ( 0.45 * SmBox ) )
                    * ( 1.0 - smoothstep( 0.5 * radius, radius, distance( q, SmCentre ) ) );
        sum += fog * smLit( q );
    }
    float c = dot( dir, normalize( SmLamp ) );
    float phase = ( 1.0 - G * G ) / pow( 1.0 + G * G - 2.0 * G * c, 1.5 );
    float env = 0.75 + 0.25 * clamp( audioSwell, 0.0, 1.0 );
    vec3  s = ShaftCol * ( shaftP * 0.6 * env * phase * sum * ds / SmBox );
    return col + ( 1.0 - col ) * ( 1.0 - exp( -s ) );
}
// ---- end of the light shafts ----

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
/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}
/**  Smooth 2D value noise, 0..1.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 x )
{
    vec2 i = floor( x ), f = fract( x );
    f = f * f * ( 3.0 - 2.0 * f );
    float a = hash21( i ), b = hash21( i + vec2( 1.0, 0.0 ) );
    float c = hash21( i + vec2( 0.0, 1.0 ) ), d = hash21( i + vec2( 1.0, 1.0 ) );
    return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
}
/**  Exposure that brings the material's average brightness to a common level.
 *
 * @param tex  The material texture array (layer 0 is the albedo). (in)
 *
 * @return
 *   The exposure factor, 0.3..2.
 **/
float materialExposure( sampler2DArray tex )
{
    vec3  avg = textureLod( tex, vec3( 0.5, 0.5, 0.0 ), 20.0 ).rgb;
    float l = dot( avg, vec3( 0.299, 0.587, 0.114 ) );
    return clamp( 0.28 / max( l, 0.02 ), 0.60, 1.8 );
}

/**  Weight that closes atan's cut: 0 over most of the circle, 1 at a = pi.
 *
 * @param a  The angle, -pi..pi. (in)
 *
 * @return
 *   The weight, 0..1.
 *
 * A noise of an angle from atan() does not repeat after a turn and tears along the cut; mixed toward the same noise of
 * a - 2*pi near a = pi it meets, at the cut, exactly the value on the other side (17.10.2026).
 **/
float seamW( float a )
{
    return smoothstep( 2.5, 3.14159265, a );
}

/**  The sky colour for a direction.
 *
 * @param dir  The view direction (unit length). (in)
 *
 * @return
 *   The sky colour (RGB).
 **/
vec3 renderSky( vec3 dir )
{
    float swell = clamp( audioSwell, 0.0, 1.0 );
    // The lamp at 0.75 .. 1.25 with the swell (17.10.2026): from 0.45 the object stood dim on a dark floor in quiet
    // music.
    float lamp = 0.75 + 0.5 * swell;
    vec3  col;
    if ( dir.y < -0.004 )
    {
        float t = Ground / dir.y;
        vec3  P = dir * t;
        float haze = exp( -t * 0.010 );
        float grain = 0.7 + 0.4 * valueNoise2( vec2( P.x * 0.4, P.z * 3.0 ) );
        col = vec3( 0.32, 0.24, 0.14 ) * grain * lamp;
        col += vec3( 1.0, 0.85, 0.6 ) * exp( -length( P.xz - vec2( 6.0, 40.0 ) ) * 0.05 ) * 0.3 * lamp;
        if ( shadowMapP > 0.0 )
            col *= 1.0 - 0.65 * shadowMapP * ( 1.0 - smShadow( P, vec3( 0.0, 1.0, 0.0 ) ) ); // patch_shadow3d.py
        col = mix( vec3( 0.02 ), col, haze );
    }
    else
    {
        float h = clamp( dir.y, 0.0, 1.0 );
        float az = atan( dir.x, dir.z );
        col = vec3( 0.18, 0.19, 0.17 )
              * ( 0.6
                  + 0.5
                        * mix( valueNoise2( vec2( az * 6.0, dir.y * 8.0 ) ),
                               valueNoise2( vec2( ( az - 6.2831853 ) * 6.0, dir.y * 8.0 ) ), seamW( az ) ) )
              * exp( -h * 3.0 ) * lamp;
        col += vec3( 1.0, 0.85, 0.6 ) * exp( -distance( dir, normalize( vec3( 0.35, 0.65, 1.0 ) ) ) * 4.0 ) * 0.18
               * lamp;
    }
    return col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( shadowPass > 0.5 )
    {
        fragColor = vec4( 0.0 ); // the depth pass (patch_shadow3d.py): nothing to shade
        return;
    }
    if ( vBg > 0.5 )
    {
        fragColor = vec4( renderSky( normalize( vPos ) ), 1.0 );
        if ( shaftP > 0.0 && shadowMapP > 0.0 )
            fragColor.rgb = smShafts( fragColor.rgb, vPos, true ); // patch_shaft3d.py
        return;
    }

    float hue = ( hueP > 0.01 ? hueP : 0.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float kick = clamp( audioKick, 0.0, 1.0 );
    // The lamp at 0.75 .. 1.25 with the swell (17.10.2026): from 0.45 the object stood dim on a dark floor in quiet
    // music.
    float lamp = 0.75 + 0.5 * swell;
    bool  drum = vDrum > 0.5;

    vec4  base;
    float roughness = 0.5, metallic = 0.3;
    float expose;
    if ( drum )
    {
        base = texture( texMeshMaterial2, vec3( vUV, 0.0 ) );
        if ( texMeshMaterialLayers2 >= 2 )
        {
            vec4 mr = texture( texMeshMaterial2, vec3( vUV, 1.0 ) );
            roughness = mr.g;
            metallic = mr.b;
        }
        expose = materialExposure( texMeshMaterial2 );
    }
    else
    {
        base = texture( texMeshMaterial, vec3( vUV, 0.0 ) );
        if ( texMeshMaterialLayers >= 2 )
        {
            vec4 mr = texture( texMeshMaterial, vec3( vUV, 1.0 ) );
            roughness = mr.g;
            metallic = mr.b;
        }
        expose = materialExposure( texMeshMaterial );
    }
    if ( base.a < 0.1 )
        discard;
    vec3 n = normalize( vNormal );
    vec3 view_dir = normalize( -vPos );
    vec3 alb = base.rgb * expose;

    if ( drum )
    {
        // The paper: the pale unsaturated texels round the cylinder.
        float luma = dot( base.rgb, vec3( 0.299, 0.587, 0.114 ) );
        float mx = max( base.r, max( base.g, base.b ) );
        float mn = min( base.r, min( base.g, base.b ) );
        float paper = smoothstep( 0.30, 0.55, luma )
                      * ( 1.0 - smoothstep( 0.15, 0.35, ( mx - mn ) / max( mx, 1e-3 ) ) );
        // Where on the cylinder: the angle round the axle, and the position along it.
        float phi = atan( vLocal.y, vLocal.z );
        // This point passed under the pen when the drum had turned by (PenAngle - phi).
        float since = mod( vTurn - ( PenAngle - phi ), 6.2831853 ) / Rate; // seconds ago, one revolution at most
        float age01 = clamp( since / 20.0, 0.0, 0.95 );
        float e = texture( texSpectro, vec2( 0.08, fract( spectroHead - age01 ) ) ).r;
        float fine = texture( texSpectro, vec2( 0.45, fract( spectroHead - age01 ) ) ).r;
        e = clamp( e * 1.4, 0.0, 1.0 ) * min( spectroFill * 4.0, 1.0 );
        // The pen creeps along the drum as it turns, so the trace is a helix.
        float slow = fract( ( time - since ) / 140.0 );
        float x_pen = -0.70 + 1.40 * slow;
        float wiggle = ( e - 0.12 ) * 0.35 * sin( since * 9.0 + phi * 3.0 )
                       + ( fine - 0.1 ) * 0.12 * sin( since * 31.0 );
        // The line a little wider (17.10.2026): at 0.010 .. 0.022 of the drum's length it was one pixel at 720p.
        float ink = 1.0 - smoothstep( 0.016, 0.034, abs( vLocal.x - ( x_pen + wiggle ) ) );
        ink *= paper * smoothstep( 0.0, 0.06, age01 );
        // Older revolutions: the faint helix of earlier traces.
        float older = 0.0;
        for ( int k = 1; k < 5; ++k )
        {
            float xk = x_pen - float( k ) * ( 6.2831853 / Rate ) / 140.0 * 1.40;
            float wk = 0.08 * sin( phi * 7.0 + float( k ) * 2.0 )
                       * ( 0.3
                           + 0.7
                                 * mix( valueNoise2( vec2( phi * 3.0, float( k ) ) ),
                                        valueNoise2( vec2( ( phi - 6.2831853 ) * 3.0, float( k ) ) ), seamW( phi ) ) );
            older += ( 1.0 - smoothstep( 0.008, 0.018, abs( vLocal.x - ( xk + wk ) ) ) ) * 0.45;
        }
        older *= paper;
        vec3 col = alb * vec3( 1.0, 0.92, 0.78 )
                   * ( 0.5 + 0.5 * max( dot( n, normalize( vec3( 0.3, 0.7, -0.5 ) ) ), 0.0 ) ) * 1.2 * lamp;
        col += alb * 0.08;
        col = mix( col, vec3( 0.04, 0.04, 0.06 ), clamp( ink + older, 0.0, 1.0 ) );
        // The ink blooms at the pen on the kick.
        float at_pen = 1.0
                       - smoothstep( 0.0, 0.15,
                                     abs( atan( sin( phi - ( PenAngle - mod( vTurn, 6.2831853 ) ) ),
                                                cos( phi - ( PenAngle - mod( vTurn, 6.2831853 ) ) ) ) ) );
        col = mix( col, vec3( 0.05, 0.05, 0.10 ), at_pen * paper * kick * 0.6 );
        if ( hue > 0.001 )
            col = hueRot( col, 0.05 * sin( hue ) );
        vec3 _t = max( col, 0.0 );
        _t /= 1.0 + 0.30 * max( _t.r, max( _t.g, _t.b ) );
        fragColor = vec4( clamp( _t, 0.0, 1.0 ), 1.0 );
        if ( shaftP > 0.0 && shadowMapP > 0.0 )
            fragColor.rgb = smShafts( fragColor.rgb, vPos, false ); // patch_shaft3d.py
        return;
    }

    vec3 lamp_dir = normalize( vec3( 0.3, 0.7, -0.5 ) );
    vec3 col = alb * vec3( 1.0, 0.9, 0.75 ) * max( dot( n, lamp_dir ), 0.0 ) * 1.2 * lamp;
    if ( shadowMapP > 0.0 )
        col *= 1.0 - shadowMapP * ( 1.0 - smShadow( vPos, n ) ); // the lamp's shadow (patch_shadow3d.py)
    col += alb * vec3( 0.18, 0.18, 0.20 ) * ( 0.55 + 0.45 * n.y ) * 0.6;
    col += alb * 0.05;
    vec3  half_v = normalize( lamp_dir + view_dir );
    float spec = pow( max( dot( n, half_v ), 0.0 ), mix( 80.0, 8.0, roughness ) );
    col += mix( vec3( 1.0, 0.95, 0.85 ), base.rgb, metallic ) * spec * ( 0.3 + 0.7 * metallic ) * lamp;
    float fres = pow( 1.0 - max( dot( n, view_dir ), 0.0 ), 4.0 );
    col += vec3( 1.0, 0.85, 0.65 ) * fres * 0.12 * lamp;

    if ( hue > 0.001 )
        col = hueRot( col, 0.06 * sin( hue ) );

    // x1.30 (17.10.2026): the screen showed 0.043 of full brightness on the average, after the auto exposure.
    vec3 cat_tone = max( col * 1.3, 0.0 );
    cat_tone /= 1.0 + 0.30 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
    if ( shaftP > 0.0 && shadowMapP > 0.0 )
        fragColor.rgb = smShafts( fragColor.rgb, vPos, false ); // patch_shaft3d.py
}
