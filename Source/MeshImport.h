//---------------------------------------------------------------------------
//                              MeshImport
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Loads a static 3D model (.glb/.gltf via cgltf, .obj via tinyobjloader) into the vertex/material layout
 *  Scene3DShader's geom="mesh" kind expects.
 *
 *  @author René Weller
 */

#pragma once
// Source/MeshImport.h
// ---------------------------------------------------------------------------
// Distinct from Source/mesh.h's Mesh class (a legacy immediate-mode .obj
// loader used elsewhere in the app) -- this module targets the SAME 8-float
// interleaved attrA/attrB vertex layout every other Scene3DShader geom kind
// uses (see Scene3DShader.h), so a real mesh slots into the existing
// VAO/shader contract without a parallel rendering path:
//   attrA.xyz = object-space position, attrA.w = U
//   attrB.xyz = object-space normal,   attrB.w = V
//               (its length is 1, or the vertex's shade 0.02..1 if a .glb has COLOR_0)
// Non-indexed GL_TRIANGLES, matching every existing geom kind (no EBO exists
// anywhere in Scene3DShader) -- any indexed source mesh is expanded to a flat
// triangle list on load.
//
// One material set per object (MVP scope; no per-submesh materials): the
// first primitive/shape with a material wins. Its textures are packed into
// up to 2 RGBA8 layers of one GL_TEXTURE_2D_ARRAY --
//   layer 0 = base color (RGB) + opacity (A)
//   layer 1 = metallic-roughness, glTF channel convention (G =
//             roughness, B = metallic); R = the texel's own light, from the
//             emissive map, A = 0 if there is one, 1 if not -- present only
//             if the source had a metallic-roughness or emissive (glTF) or
//             separate roughness/metallic (OBJ) map.
// -- one texture unit per mesh scene instead of one per map, which is what
// makes this affordable on hardware with only the GL-spec-minimum 16 texture
// image units.
// ---------------------------------------------------------------------------
#include <string>
#include <vector>

/** Host-side result of loading a mesh file: flattened geometry plus (optionally) its packed material texture layers,
 * ready for Scene3DShader::buildGeometry() to upload.
 **/
struct MeshAsset
{
    std::vector<float> vertices;              ///< 8 floats/vertex (attrA.xyzw, attrB.xyzw), GL_TRIANGLES, non-indexed.
    int materialLayers = 0; ///< 0 = none, 1 = base color, 2 = + metallic-roughness, 3 = + tangent-space normal (layer
                            ///< index is fixed, so a shader tests the count).
    int                        materialW = 0; ///< Width, in texels, shared by every material layer.
    int                        materialH = 0; ///< Height, in texels, shared by every material layer.
    std::vector<unsigned char> materialRGBA;  ///< materialLayers * materialW * materialH * 4 bytes, layer 0 first.
};

/**  Loads a mesh file into host memory.
 *
 * @param pathIn  Filesystem path to a .glb/.gltf or .obj file, resolved exactly like every other asset path this
 *                codebase already opens directly (no extra base-directory logic). (in)
 * @param out     Filled with flattened vertex data and, if the source had one, a packed material texture. Left
 *                empty on failure. (out)
 *
 * @return
 *   true if at least one triangle was loaded; false leaves `out` empty so the caller can fail soft (an empty-VBO
 *   scene simply draws nothing, matching every other geom kind's convention).
 **/
bool loadMeshAsset( const std::string &pathIn, MeshAsset &out );

/**  Cuts the large triangles of a mesh until it has about so many, of about the same size.
 *
 * @param vertices  The triangles, 8 floats a vertex as in MeshAsset::vertices. (in,out)
 * @param target    How many triangles a mesh of one size all over would have. (in)
 *
 * @return
 *   How many triangles there are now.
 *
 * For the scenes that move a model triangle by triangle -- into puffs, grains, shards -- or bend it.  A model of the
 * workshop or the shipyard has a plank or a plate in two triangles: as a cloud that is two puffs, as a shard a long
 * splinter, and bent it stays flat while the finer parts on it move away (24.12.2026).  A triangle finer than asked
 * for stays as it is.  Every edge is judged and cut by its two ends alone, so neighbours agree and no crack opens.
 **/
size_t evenOutTriangles( std::vector<float> &vertices, size_t target );
