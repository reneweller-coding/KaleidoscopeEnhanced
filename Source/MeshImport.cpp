/*****************************************************************************\
 *                              MeshImport
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of loadMeshAsset() -- see MeshImport.h.
 *
 *  @author René Weller
 */

#define CGLTF_IMPLEMENTATION
#include "../ThirdParty/cgltf/cgltf.h"
#define TINYOBJLOADER_IMPLEMENTATION
#ifdef _MSC_VER
#pragma warning( push, 0 ) // third-party code: its warnings are not ours to fix
#endif
#include "../ThirdParty/tinyobjloader/tiny_obj_loader.h"
#ifdef _MSC_VER
#pragma warning( pop )
#endif

#include "MeshImport.h"

#include <QtGui/QImage>
#include <QtCore/QFileInfo>
#include "Platform.h"
#include <QtCore/QDir>
#include <QtCore/QByteArray>

#include <cmath>
#include <cstdint>
#include <cstring>
#include <cctype>
#include <cstdio>
#include <algorithm>
#include <map>
#include <utility>

namespace
{

/**  Whether a string ends with a suffix, ignoring case.
 *
 * @param s       The string. (in)
 * @param suffix  The suffix, e.g. ".glb". (in)
 *
 * @return
 *   True if s ends with suffix.
 **/
bool endsWithNoCase( const std::string &s, const char *suffix )
{
    size_t n = strlen( suffix );
    if ( s.size() < n )
        return false;
    for ( size_t i = 0; i < n; ++i )
        if ( tolower( static_cast<unsigned char>( s[s.size() - n + i] ) )
             != tolower( static_cast<unsigned char>( suffix[i] ) ) )
            return false;
    return true;
}

/**  Decodes a cgltf image, whether it is embedded in the .glb's binary chunk or referenced by a loose file / base64
 * data URI.
 *
 * @param img       The image; null gives a null QImage. (in)
 * @param gltfPath  Path of the .glb/.gltf, against which a loose file's URI is resolved. (in)
 *
 * @return
 *   The decoded image, or a null QImage.
 *
 * Embedded is the common case -- TRELLIS-style exporters embed WebP there, which QImage::fromData() sniffs and
 * decodes on its own; no format hint needed.  A loose file or a base64 data URI is rarer, but valid glTF.
 **/
QImage decodeGltfImage( const cgltf_image *img, const std::string &gltfPath )
{
    if ( !img )
        return QImage();
    if ( img->buffer_view )
    {
        const uint8_t *data = cgltf_buffer_view_data( img->buffer_view );
        if ( !data )
            return QImage();
        return QImage::fromData( data, static_cast<int>( img->buffer_view->size ) );
    }
    if ( img->uri )
    {
        const std::string uri = img->uri;
        if ( uri.rfind( "data:", 0 ) == 0 )
        {
            const size_t comma = uri.find( ',' );
            if ( comma == std::string::npos )
                return QImage();
            const QByteArray b64 = QByteArray::fromStdString( uri.substr( comma + 1 ) );
            return QImage::fromData( QByteArray::fromBase64( b64 ) );
        }
        const QFileInfo base( QString::fromStdString( gltfPath ) );
        return QImage( base.absoluteDir().filePath( QString::fromStdString( uri ) ) );
    }
    return QImage();
}

/**  Packs base-color(+opacity), optional metallic-roughness and optional tangent-space normal into MeshAsset's
 * layered RGBA8 buffer.
 *
 * @param base  Base colour with opacity; may be null. (in)
 * @param mr    Metallic-roughness map; may be null. (in)
 * @param nrm   Tangent-space normal map; may be null. (in)
 * @param glow  Emissive map; may be null. (in)
 * @param out   The mesh asset; receives the layered RGBA8 buffer and its size. (out)
 *
 * Both layers are flipped vertically before packing -- the same convention
 * Utils.cpp::prepareImage() uses for every other texture this app uploads
 * (QImage row 0 is the image TOP, but GL samples (s,t)=(0,0) at the
 * BOTTOM-left texel). Callers must flip their V texture coordinate to match
 * (`1 - v`) UNLESS their source format's V already runs bottom-up the way
 * OBJ's does -- see loadGlb()/loadObj()'s differing V handling for why.
 **/
void packMaterialLayers( const QImage &base, const QImage &mr, const QImage &nrm, const QImage &glow, MeshAsset &out )
{
    int w = 0, h = 0;
    if ( !base.isNull() )
    {
        w = std::max( w, base.width() );
        h = std::max( h, base.height() );
    }
    if ( !mr.isNull() )
    {
        w = std::max( w, mr.width() );
        h = std::max( h, mr.height() );
    }
    if ( !nrm.isNull() )
    {
        w = std::max( w, nrm.width() );
        h = std::max( h, nrm.height() );
    }
    if ( w == 0 || h == 0 )
        return;
    // The generator now writes 4096 maps and some assets carry a real normal
    // map, which is exactly the layer that suffers most from being shrunk --
    // a halved normal map loses the fine relief it exists to carry. Still
    // capped, because three layers at 4096 would be 200 MB of texture per
    // scene, but capped higher than before.
    const int max_size = ( nrm.isNull() ? 2048 : 3072 );
    w = std::min( w, max_size );
    h = std::min( h, max_size );

    auto prep = [&]( const QImage &img, QColor fallback ) -> QImage
    {
        if ( img.isNull() )
        {
            QImage flat( w, h, QImage::Format_RGBA8888 );
            flat.fill( fallback );
            return flat;
        }
        return img.convertToFormat( QImage::Format_RGBA8888 ).mirrored( false, true ).scaled( w, h );
    };

    const QImage base_img = prep( base, QColor( 255, 255, 255, 255 ) );
    out.materialW = w;
    out.materialH = h;
    // Layer 0 base color, 1 metallic-roughness, 2 tangent-space normal. A
    // normal map without a metallic-roughness map still occupies layer 2, so
    // the layer INDEX is fixed and a shader can test the count instead of
    // hunting for what is present.
    out.materialLayers = nrm.isNull() ? ( mr.isNull() && glow.isNull() ? 1 : 2 ) : 3;
    out.materialRGBA.resize( static_cast<size_t>( out.materialLayers ) * static_cast<size_t>( w )
                             * static_cast<size_t>( h ) * 4 );
    memcpy( out.materialRGBA.data(), base_img.constBits(), static_cast<size_t>( w ) * static_cast<size_t>( h ) * 4 );
    if ( out.materialLayers >= 2 )
    {
        // G = roughness, B = metallic -- the same channel order glTF's own
        // metallicRoughnessTexture uses, so one shader convention covers both
        // loaders' output.  The two channels glTF leaves free carry the
        // model's own lights: R = how brightly a texel shines by itself (the
        // emissive map's brightest channel; the colour is the base colour's),
        // A = 0 where the model has such a map, 1 where it has none.  A
        // shader that fakes windows out of bright paint scales the fake by A.
        const QImage   mr_img = prep( mr, QColor( 255, 255, 0, 255 ) );
        const size_t   plane = static_cast<size_t>( w ) * static_cast<size_t>( h ) * 4;
        unsigned char *dst = out.materialRGBA.data() + plane;
        memcpy( dst, mr_img.constBits(), plane );
        const QImage         glow_img = glow.isNull() ? QImage() : prep( glow, QColor( 0, 0, 0, 255 ) );
        const unsigned char *g = glow_img.isNull() ? nullptr : glow_img.constBits();
        for ( size_t i = 0; i < plane; i += 4 )
        {
            dst[i] = g ? std::max( g[i], std::max( g[i + 1], g[i + 2] ) ) : static_cast<unsigned char>( 0 );
            dst[i + 3] = g ? 0 : 255;
        }
    }
    if ( out.materialLayers == 3 )
    {
        // Tangent-space normal, the usual RGB = XYZ mapped into 0..1. The
        // FLIP matters: mirroring the image vertically also mirrors the
        // direction its green channel encodes, so G has to be inverted to
        // keep the map pointing the way it did before the flip. Getting this
        // wrong lights every dent as a bump.
        QImage         n_img = prep( nrm, QColor( 128, 128, 255, 255 ) );
        const size_t   plane = static_cast<size_t>( w ) * static_cast<size_t>( h ) * 4;
        unsigned char *dst = out.materialRGBA.data() + 2 * plane;
        memcpy( dst, n_img.constBits(), plane );
        for ( size_t i = 1; i < plane; i += 4 )
            dst[i] = static_cast<unsigned char>( 255 - dst[i] );
    }
}

/**  Combines separate OBJ roughness/metallic greyscale maps into one glTF-style packed image (G = roughness, B =
 * metallic) so packMaterialLayers() only ever has to deal with one metallic-roughness convention.
 *
 * @param roughness  Roughness map; may be null (then fully rough). (in)
 * @param metallic   Metallic map; may be null (then non-metal). (in)
 *
 * @return
 *   The packed RGBA image at the larger of the two sizes, or a null QImage if both maps are null.
 **/
QImage packObjRoughnessMetallic( const QImage &roughness, const QImage &metallic )
{
    if ( roughness.isNull() && metallic.isNull() )
        return QImage();
    int w = std::max( roughness.width(), metallic.width() );
    int h = std::max( roughness.height(), metallic.height() );
    if ( w <= 0 || h <= 0 )
        return QImage();
    const QImage r = roughness.isNull() ? QImage()
                                        : roughness.convertToFormat( QImage::Format_Grayscale8 ).scaled( w, h );
    const QImage m = metallic.isNull() ? QImage()
                                       : metallic.convertToFormat( QImage::Format_Grayscale8 ).scaled( w, h );
    QImage       out( w, h, QImage::Format_RGBA8888 );
    for ( int y = 0; y < h; ++y )
    {
        uchar       *row = out.scanLine( y );
        const uchar *r_row = r.isNull() ? nullptr : r.constScanLine( y );
        const uchar *m_row = m.isNull() ? nullptr : m.constScanLine( y );
        for ( int x = 0; x < w; ++x )
        {
            row[x * 4 + 0] = 255;
            row[x * 4 + 1] = r_row ? r_row[x] : 255; // default: fully rough
            row[x * 4 + 2] = m_row ? m_row[x] : 0;   // default: non-metal
            row[x * 4 + 3] = 255;
        }
    }
    return out;
}

/**  Loads a .glb/.gltf file: its triangles and, from the first material that has them, its base colour,
 * metallic-roughness, normal and emissive textures.
 *
 * A COLOR_0 attribute is read as shade -- how much of the sky a vertex sees, in its red channel -- and carried as the
 * LENGTH of the normal, which otherwise is 1: the vertex layout has no room for another value, and a stage that
 * normalises the normal is none the wiser (Tools/shipyard writes it).
 *
 * @param path  The file. (in)
 * @param out   Receives the mesh (see loadMeshAsset()). (out)
 *
 * @return
 *   True if the file parsed, its buffers loaded and it held at least one triangle.
 **/
bool loadGlb( const std::string &path, MeshAsset &out )
{
    cgltf_options options;
    memset( &options, 0, sizeof( options ) );
    cgltf_data *data = nullptr;
    if ( cgltf_parse_file( &options, path.c_str(), &data ) != cgltf_result_success )
        return false;
    if ( cgltf_load_buffers( &options, data, path.c_str() ) != cgltf_result_success )
    {
        cgltf_free( data );
        return false;
    }

    QImage base_color_img, metal_rough_img, normal_img, emissive_img;
    bool   have_material = false;

    for ( cgltf_size mi = 0; mi < data->meshes_count; ++mi )
    {
        const cgltf_mesh &mesh = data->meshes[mi];
        for ( cgltf_size pi = 0; pi < mesh.primitives_count; ++pi )
        {
            const cgltf_primitive &prim = mesh.primitives[pi];
            if ( prim.type != cgltf_primitive_type_triangles )
                continue;

            const cgltf_accessor *pos_acc = nullptr, *norm_acc = nullptr, *uv_acc = nullptr, *shade_acc = nullptr;
            for ( cgltf_size ai = 0; ai < prim.attributes_count; ++ai )
            {
                const cgltf_attribute &a = prim.attributes[ai];
                if ( a.type == cgltf_attribute_type_position && !pos_acc )
                    pos_acc = a.data;
                else if ( a.type == cgltf_attribute_type_normal && !norm_acc )
                    norm_acc = a.data;
                else if ( a.type == cgltf_attribute_type_texcoord && !uv_acc )
                    uv_acc = a.data;
                else if ( a.type == cgltf_attribute_type_color && !shade_acc )
                    shade_acc = a.data;
            }
            if ( !pos_acc )
                continue;

            // glTF's V runs top-down (v=0 at the image top); packMaterialLayers()
            // flips every texture vertically to match this app's bottom-up GL
            // upload convention, so V must flip too, or the two flips would
            // cancel out and the texture would land mirrored on the mesh.
            auto push_vertex = [&]( cgltf_size vi )
            {
                float p[3] = { 0, 0, 0 }, n[3] = { 0, 0, 1 }, uv[2] = { 0, 0 };
                if ( pos_acc && vi < pos_acc->count )
                    cgltf_accessor_read_float( pos_acc, vi, p, 3 );
                if ( norm_acc && vi < norm_acc->count )
                    cgltf_accessor_read_float( norm_acc, vi, n, 3 );
                if ( uv_acc && vi < uv_acc->count )
                    cgltf_accessor_read_float( uv_acc, vi, uv, 2 );
                float shade = 1.f, len = std::sqrt( n[0] * n[0] + n[1] * n[1] + n[2] * n[2] );
                if ( shade_acc && vi < shade_acc->count )
                {
                    float c[4] = { 1, 1, 1, 1 };
                    cgltf_accessor_read_float( shade_acc, vi, c, 4 );
                    shade = std::min( std::max( c[0], 0.02f ), 1.f ); // never 0: the direction has to survive
                }
                if ( len > 1e-6f )
                    for ( float &x : n )
                        x *= shade / len;
                out.vertices.push_back( p[0] );
                out.vertices.push_back( p[1] );
                out.vertices.push_back( p[2] );
                out.vertices.push_back( uv[0] );
                out.vertices.push_back( n[0] );
                out.vertices.push_back( n[1] );
                out.vertices.push_back( n[2] );
                out.vertices.push_back( 1.f - uv[1] );
            };

            if ( prim.indices )
            {
                const cgltf_size tri_count = prim.indices->count / 3;
                for ( cgltf_size t = 0; t < tri_count; ++t )
                    for ( int k = 0; k < 3; ++k )
                    {
                        float idxf = 0.f;
                        cgltf_accessor_read_float( prim.indices, t * 3 + k, &idxf, 1 );
                        push_vertex( static_cast<cgltf_size>( idxf + 0.5f ) );
                    }
            }
            else
            {
                const cgltf_size tri_count = pos_acc->count / 3;
                for ( cgltf_size t = 0; t < tri_count; ++t )
                    for ( int k = 0; k < 3; ++k )
                        push_vertex( t * 3 + k );
            }

            // One material set per object (MVP scope, see MeshImport.h): the
            // first primitive that has one wins.
            if ( !have_material && prim.material && prim.material->has_pbr_metallic_roughness )
            {
                const cgltf_pbr_metallic_roughness &pbr = prim.material->pbr_metallic_roughness;
                if ( pbr.base_color_texture.texture )
                {
                    const cgltf_texture *t = pbr.base_color_texture.texture;
                    base_color_img = decodeGltfImage( t->has_webp ? t->webp_image : t->image, path );
                }
                // Only some assets ship one: the generator discards a normal map
                // it judges unusable, and then the glb simply has no
                // normalTexture. Absent is normal, not an error.
                if ( prim.material->normal_texture.texture )
                {
                    const cgltf_texture *nt = prim.material->normal_texture.texture;
                    normal_img = decodeGltfImage( nt->has_webp ? nt->webp_image : nt->image, path );
                }
                if ( pbr.metallic_roughness_texture.texture )
                {
                    const cgltf_texture *t = pbr.metallic_roughness_texture.texture;
                    metal_rough_img = decodeGltfImage( t->has_webp ? t->webp_image : t->image, path );
                }
                if ( prim.material->emissive_texture.texture )
                {
                    const cgltf_texture *et = prim.material->emissive_texture.texture;
                    emissive_img = decodeGltfImage( et->has_webp ? et->webp_image : et->image, path );
                }
                have_material = true;
            }
        }
    }

    cgltf_free( data );
    if ( out.vertices.empty() )
        return false;
    if ( !base_color_img.isNull() || !metal_rough_img.isNull() || !normal_img.isNull() )
        packMaterialLayers( base_color_img, metal_rough_img, normal_img, emissive_img, out );

    // KALEIDO_MESH_DUMP=1: dump the packed material layers to PNGs next to
    // the exe, so a wrong-looking mesh material can be diagnosed by eye
    // without a GL debugger attached.
    if ( getenv( "KALEIDO_MESH_DUMP" ) && out.materialLayers > 0 )
    {
        QImage layer0( out.materialRGBA.data(), out.materialW, out.materialH, QImage::Format_RGBA8888 );
        layer0.save( "mesh_dump_layer0.png" );
        if ( out.materialLayers >= 2 )
        {
            QImage layer1( out.materialRGBA.data()
                               + static_cast<size_t>( out.materialW ) * static_cast<size_t>( out.materialH ) * 4,
                           out.materialW, out.materialH, QImage::Format_RGBA8888 );
            layer1.save( "mesh_dump_layer1.png" );
        }
        fprintf( stderr, "KALEIDO_MESH_DUMP: %dx%d, %d layer(s), baseColorImg.isNull=%d metalRoughImg.isNull=%d\n",
                 out.materialW, out.materialH, out.materialLayers,
                 static_cast<int>( base_color_img.isNull() ), static_cast<int>( metal_rough_img.isNull() ) );
    }
    return true;
}

/**  Loads a Wavefront .obj file (triangulated) with its .mtl textures.
 *
 * @param path  The file. (in)
 * @param out   Receives the mesh (see loadMeshAsset()). (out)
 *
 * @return
 *   True if the file parsed and held at least one triangle.
 **/
bool loadObj( const std::string &path, MeshAsset &out )
{
    tinyobj::ObjReaderConfig config;
    config.triangulate = true;
    tinyobj::ObjReader reader;
    if ( !reader.ParseFromFile( path, config ) )
        return false;

    const tinyobj::attrib_t                &attrib = reader.GetAttrib();
    const std::vector<tinyobj::shape_t>    &shapes = reader.GetShapes();
    const std::vector<tinyobj::material_t> &materials = reader.GetMaterials();

    // OBJ's V already runs bottom-up (v=0 at the image bottom) -- the SAME
    // direction packMaterialLayers()'s vertical flip produces, so unlike
    // glTF's loader above, this one does NOT flip V.
    auto push_vertex = [&]( const tinyobj::index_t &idx )
    {
        float px = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 1, u = 0, v = 0;
        if ( idx.vertex_index >= 0 )
        {
            px = attrib.vertices[3 * idx.vertex_index + 0];
            py = attrib.vertices[3 * idx.vertex_index + 1];
            pz = attrib.vertices[3 * idx.vertex_index + 2];
        }
        if ( idx.normal_index >= 0 )
        {
            nx = attrib.normals[3 * idx.normal_index + 0];
            ny = attrib.normals[3 * idx.normal_index + 1];
            nz = attrib.normals[3 * idx.normal_index + 2];
        }
        if ( idx.texcoord_index >= 0 )
        {
            u = attrib.texcoords[2 * idx.texcoord_index + 0];
            v = attrib.texcoords[2 * idx.texcoord_index + 1];
        }
        out.vertices.push_back( px );
        out.vertices.push_back( py );
        out.vertices.push_back( pz );
        out.vertices.push_back( u );
        out.vertices.push_back( nx );
        out.vertices.push_back( ny );
        out.vertices.push_back( nz );
        out.vertices.push_back( v );
    };

    for ( const tinyobj::shape_t &shape : shapes )
        for ( const tinyobj::index_t &idx : shape.mesh.indices )
            push_vertex( idx );

    if ( out.vertices.empty() )
        return false;

    if ( !materials.empty() )
    {
        const QFileInfo obj_info( QString::fromStdString( path ) );
        const QDir      dir = obj_info.absoluteDir();
        auto            load_tex = [&]( const std::string &name ) -> QImage
        {
            if ( name.empty() )
                return QImage();
            return QImage( dir.filePath( QString::fromStdString( name ) ) );
        };
        // Same "first material with anything usable wins" MVP rule as loadGlb().
        for ( const tinyobj::material_t &mat : materials )
        {
            QImage base = load_tex( mat.diffuse_texname );
            QImage rough = load_tex( mat.roughness_texname );
            QImage metal = load_tex( mat.metallic_texname );
            if ( base.isNull() && rough.isNull() && metal.isNull() )
                continue;
            // OBJ has no normal-map convention this loader commits to, so the
            // third layer stays empty for that format.
            packMaterialLayers( base, packObjRoughnessMetallic( rough, metal ), QImage(), QImage(), out );
            break;
        }
    }
    return true;
}

} // namespace

bool loadMeshAsset( const std::string &pathIn, MeshAsset &out )
{
    // The catalogue writes model="..\\Models\\x.glb" -- a Windows path. It is shared
    // between platforms, so the separators are normalised here rather than in
    // 238 XML entries. On Windows this is the identity.
    const std::string path = Platform::assetPath( pathIn );
    out = MeshAsset();
    if ( endsWithNoCase( path, ".glb" ) || endsWithNoCase( path, ".gltf" ) )
        return loadGlb( path, out );
    if ( endsWithNoCase( path, ".obj" ) )
        return loadObj( path, out );
    fprintf( stderr, "loadMeshAsset: unrecognised extension for '%s' (expected .glb/.gltf/.obj)\n", path.c_str() );
    return false;
}

size_t evenOutTriangles( std::vector<float> &vertices, size_t target )
{
    constexpr size_t FloatsPerVertex = 8;
    constexpr size_t FloatsPerTriangle = 3 * FloatsPerVertex;
    constexpr int    MaxPasses = 12;    // an edge is cut at most so often: a 4096th of it is finer than any target
    constexpr size_t MaxGrowth = 3;     // times the target: slivers can take more than their area says
    constexpr double AreaOfEdge = 0.24; // mean area of the pieces, over the square of the longest edge they may have

    auto edge2 = []( const float *a, const float *b )
    {
        const float x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2];
        return x * x + y * y + z * z;
    };

    size_t count = vertices.size() / FloatsPerTriangle;
    if ( count == 0 || target == 0 )
        return count;
    double area = 0.0;
    for ( size_t t = 0; t < count; ++t )
    {
        const float *a = &vertices[t * FloatsPerTriangle], *b = a + FloatsPerVertex, *c = b + FloatsPerVertex;
        const double ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const double vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        area += 0.5 * std::hypot( uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx );
    }
    const float longest2 = static_cast<float>( area / ( AreaOfEdge * static_cast<double>( target ) ) );

    // About the middle of an edge, a little off by a hash of its place: halved exactly, a flat wall became a lattice,
    // and its puffs stood in rank and file.  From whichever side one comes, the same point: the hash is one of the sum
    // of the ends, and the ends are taken in one order.  The normal stays as long as its ends' are there (its length is
    // the shade, see MeshImport.h).
    auto middle = []( const float *a, const float *b, float *m )
    {
        if ( std::lexicographical_compare( b, b + 3, a, a + 3 ) )
            std::swap( a, b );
        uint32_t h = 2166136261u;
        for ( int i = 0; i < 3; ++i )
        {
            const float sum = a[i] + b[i];
            uint32_t    bits = 0;
            if ( sum != 0.f ) // -0 is 0
                std::memcpy( &bits, &sum, sizeof( bits ) );
            h = ( h ^ bits ) * 16777619u;
            h ^= h >> 15;
        }
        const float w = 0.38f + 0.24f * static_cast<float>( h & 0xffffu ) / 65535.f;
        for ( size_t i = 0; i < FloatsPerVertex; ++i )
            m[i] = a[i] + w * ( b[i] - a[i] );
        const float len = std::hypot( m[4], m[5], m[6] );
        if ( len > 1e-6f )
        {
            const float la = std::hypot( a[4], a[5], a[6] );
            const float want = la + w * ( std::hypot( b[4], b[5], b[6] ) - la );
            for ( size_t i = 4; i < 7; ++i )
                m[i] *= want / len;
        }
    };

    std::vector<float> next;
    for ( int pass = 0; pass < MaxPasses && count < MaxGrowth * target; ++pass )
    {
        next.clear();
        next.reserve( vertices.size() * 2 );
        auto put = [&next]( const float *a, const float *b, const float *c )
        {
            next.insert( next.end(), a, a + FloatsPerVertex );
            next.insert( next.end(), b, b + FloatsPerVertex );
            next.insert( next.end(), c, c + FloatsPerVertex );
        };
        for ( size_t t = 0; t < count; ++t )
        {
            const float *v[3] = { &vertices[t * FloatsPerTriangle], &vertices[t * FloatsPerTriangle + FloatsPerVertex],
                                  &vertices[t * FloatsPerTriangle + 2 * FloatsPerVertex] };
            bool         cut[3]; // the edge from corner i to the next one
            int          cuts = 0;
            for ( int i = 0; i < 3; ++i )
            {
                cut[i] = edge2( v[i], v[( i + 1 ) % 3] ) > longest2;
                cuts += cut[i] ? 1 : 0;
            }
            if ( cuts == 0 )
            {
                put( v[0], v[1], v[2] );
                continue;
            }
            float m[3][FloatsPerVertex];
            for ( int i = 0; i < 3; ++i )
                if ( cut[i] )
                    middle( v[i], v[( i + 1 ) % 3], m[i] );
            if ( cuts == 3 )
            {
                put( v[0], m[0], m[2] );
                put( m[0], v[1], m[1] );
                put( m[2], m[1], v[2] );
                put( m[0], m[1], m[2] );
                continue;
            }
            // One or two edges: turned so that the first one is cut, and with two of them the second one as well.
            int s = 0;
            while ( !( cut[s] && ( cuts == 1 || cut[( s + 1 ) % 3] ) ) )
                ++s;
            const float *a = v[s], *b = v[( s + 1 ) % 3], *c = v[( s + 2 ) % 3], *ab = m[s], *bc = m[( s + 1 ) % 3];
            if ( cuts == 1 )
            {
                put( a, ab, c );
                put( ab, b, c );
                continue;
            }
            put( ab, b, bc );
            if ( edge2( ab, c ) < edge2( a, bc ) ) // the four corners left over: across the shorter way
            {
                put( a, ab, c );
                put( ab, bc, c );
            }
            else
            {
                put( a, ab, bc );
                put( a, bc, c );
            }
        }
        const size_t before = count;
        vertices.swap( next );
        count = vertices.size() / FloatsPerTriangle;
        if ( count == before )
            break;
    }
    return count;
}
