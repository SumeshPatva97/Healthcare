# 3D Asset Inventory

## 1. In use

All made for this project from our own code, so there is no licence to track.

| Asset | Where | Made by |
|---|---|---|
| Jar, leaves, capsules, seeds in the homepage scene | `src/three/objects.tsx` | Geometry written in code. Smaller than a model file and sharp at any size |
| Studio light | `src/three/studio.tsx` | Computed in the browser, no picture to load |
| Still pictures of the scenes | `public/images/scenes/*.webp` | Rendered from the same objects on the development page `/design-system/scenes` |
| Pictures of the sample products | `healthcare-api/scripts/sample-pictures/*.webp` | Drawn on the same page. "SAMPLE" is printed on every pack. `npm run db:sample -- --pictures` puts them on sample products that already exist |

## 2. Folders

```text
public/
  models/products/<web address of the product>.glb
  images/scenes/
```

More folders are added when there is a file for them.

## 3. Adding the model of a product

1. Name the file after the web address of the product: `/products/good-whey` needs `good-whey.glb`.
2. Put it in `public/models/products/` and deploy. The product page then offers a 3D view. Nothing else has to change.
3. Without a file, or when it cannot be loaded, the page shows the photos.

| Limit | Value |
|---|---|
| Format | glTF 2.0 binary (`.glb`) with everything inside |
| Size | 2 MB at most, better below 1 MB. A test checks this |
| Triangles | 60,000 at most |
| Textures | WebP or JPEG, 2048 px at most |
| Compression | `KHR_mesh_quantization`. Not Draco, Meshopt or KTX2: their decoders need WebAssembly, which the security policy forbids |
| Position | Standing upright on Y = 0, front of the label towards +Z, real size in metres |

The label on the model must be the current label. When the pack changes, the model changes with it or is removed.

## 4. Models needed, in order

| Priority | Model | Waits for |
|---|---|---|
| 1 | The three best-selling products, one of them for the opening scene | Final list of products and label artwork from the owner |
| 2 | One product for each main category | Same |
| 3 | The other products with a jar, bottle or box | Can share one body with different labels |
| 4 | Pouches and sachets | Hard to model well. Photos are the better choice |

Blender is not installed on this computer, and no model was bought or downloaded.
