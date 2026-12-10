# Revamp assets

## P3 ground materials

All six sets are 1024 × 1024 with 11 mip levels. Paths in the table are relative to `public/assets/textures/`. The hosted game loads them relative to the page. The asset-free HTML uses the procedural ground shaders.

| Source | Author | Licence | Files | Tile width | Use | Transfer |
| --- | --- | --- | --- | ---: | --- | ---: |
| [Asphalt 033](https://ambientcg.com/view?id=Asphalt033) | ambientCG (Lennart Demes) | CC0 | `asphalt/albedo.ktx2`, `asphalt/surface.ktx2` | 3.5 m | City, waterfront and Lagoa asphalt, including the red cycle lanes | 1.53 MB |
| [Asphalt 02](https://polyhaven.com/a/asphalt_02) | Rob Tuytel | CC0 | `asphalt_patch/albedo.ktx2`, `asphalt_patch/surface.ktx2` | 3.8 m | Repairs and worn patches in the city and on the waterfront | 1.59 MB |
| [Paving Stones 070](https://ambientcg.com/view?id=PavingStones070) | ambientCG (Lennart Demes) | CC0 | `pavers/albedo.ktx2`, `pavers/surface.ktx2` | 0.9 m | Small square setts in the calçadão, promenade, city sidewalks and plaza paths. Procedural masks supply the black, white and rust colors. | 1.62 MB |
| [Granite 002 A](https://ambientcg.com/view?id=Granite002A) | ambientCG (Lennart Demes) | CC0 | `granite/albedo.ktx2`, `granite/surface.ktx2` | 0.9 m | Kerbs, waterfront stair treads and risers, and stone edges around paths and water | 1.16 MB |
| [Sand 03](https://polyhaven.com/a/sand_03) | Charlotte Baglioni | CC0 | `sand/albedo.ktx2`, `sand/surface.ktx2` | 2 m | Beaches including Arpoador, playground sand pits and the Jockey Club sand course | 1.46 MB |
| [Concrete 031](https://ambientcg.com/view?id=Concrete031) | ambientCG (Lennart Demes) | CC0 | `concrete/albedo.ktx2`, `concrete/surface.ktx2` | 2.1 m | Slab sidewalks, paved forecourts and waterfront retaining faces | 1.51 MB |

The textures total 8.86 MB. The Basis transcoder adds 0.58 MB. With mips, the sets occupy about 12.6 MB of GPU storage with BC1 color and BC7 surface maps, 16.8 MB with BC7 for both, or 67.1 MB with RGBA8 fallback.

`albedo.ktx2` is sRGB ETC1S. `surface.ktx2` is linear UASTC with Zstandard compression. Its red and green channels carry the OpenGL normal's X and Y components, blue carries roughness, and alpha carries ambient occlusion. The granite source has no AO map and uses white in alpha. The input uses ambientCG's 1K PNG maps and Poly Haven's 1K JPG maps. The mip chains were generated with `toktx` 4.4.2 using a lower-left image origin.

The Basis Universal JavaScript and WebAssembly transcoder in `public/assets/basis/` comes from the installed three.js r169 distribution. It is authored by Binomial LLC and licensed under [Apache 2.0](https://github.com/BinomialLLC/basis_universal/blob/master/LICENSE). [ambientCG licence](https://docs.ambientcg.com/license/) · [Poly Haven licence](https://polyhaven.com/license/)

## P3 hills

The hills reuse the CC0 Granite 002 A color and surface maps above. The shader projects them along three world axes at 9 m per tile and fades the mineral detail as it becomes subpixel. Rock weathering, lichen and the forest canopy are generated at runtime. The same procedural shading supplies the rock color and relief while the maps load or when they are unavailable. Incremental asset transfer and texture storage are both 0 MB.
