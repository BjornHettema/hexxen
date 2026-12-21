# Custom Coaster & Tabletop Decal Templates

Use these editable templates to design custom artwork for Hexxen's 3D tavern table and coasters. Each template is provided as both a layered `.svg` (for Illustrator, Inkscape, Figma, or Affinity) and a matching `.png` raster reference (for Photoshop, Procreate, or GIMP).

## Template Overview

| Template | Dimensions | Guide Circles | Target File in `apps/web/public/art/` |
| --- | --- | --- | --- |
| `coaster-template.svg` / `.png` | `512 x 512` px | Bleed `r=248` (`496 px`), Cut `r=232` (`464 px`), Safe `r=200` (`400 px`) | `plaque-01-witch.webp` .. `plaque-07-twentyone.webp` (or custom coaster texture) |
| `table-beermat-template.svg` / `.png` | `1024 x 1024` px | Feather `r=464` (`928 px`), Outer ring `r=440` (`880 px`), Safe rolling zone `r=348` (`696 px`) | `table-center-inlay.webp` |
| `table-round-decal-template.svg` / `.png` | `1024 x 1024` px | Bleed `r=496` (`992 px`), Rim `r=476` (`952 px`), Glass ring `r=420` (`840 px`), Safe center `r=320` (`640 px`) | `table-center-inlay.webp` (full-table circular decal replacement) |

## How to Export & Replace Art

1. Open the `.svg` (or `.png`) template in your editor.
2. Place your artwork inside the `artwork` layer, keeping critical text and logos inside the dashed amber **Safe Zone** circle.
3. Hide or delete both the `guides` and `background` layers so the area outside the circular cut/ring edge is **transparent**.
4. Apply a slight `2–4 px` feathered circular alpha edge at the outer trim line so the decal composites cleanly onto the carved oak tabletop with zero square seams.
5. Export as **RGBA WebP** (target `<= 90 KB` for `512 x 512` plaques/coasters, `<= 180 KB` for `1024 x 1024` table decals) and overwrite the target file under `apps/web/public/art/`:
   - `apps/web/public/art/table-center-inlay.webp` — center beer-mat or circular tabletop decal (rendered uniformly scaled so it never stretches on rectangular tables).
   - `apps/web/public/art/table-oak-albedo.webp` — `1024 x 1024` seamless oak tabletop texture (`<= 150 KB`, opaque RGB WebP).
   - `apps/web/public/art/home-backdrop.webp` — `720 x 1280` 9:16 portrait home screen backdrop (`<= 160 KB`, opaque RGB WebP).
   - `apps/web/public/art/plaque-01-witch.webp` .. `plaque-07-twentyone.webp` — `512 x 512` circular event plaques (`<= 90 KB` each, RGBA WebP).
6. Run `npm run build` so the PWA Workbox precache picks up the updated `.webp` assets automatically.

## Drop-In Coaster & Round-Table Decal Libraries

1. Export a circular RGBA `.webp` using `coaster-template.svg` (`512 x 512`, `<= 60 KB`) into `apps/web/public/art/coasters/<id>.webp`, or using `table-round-decal-template.svg` (`1024 x 1024`, `<= 140 KB`) into `apps/web/public/art/table-decals/<id>.webp`.
2. Add an entry (`id`, `url`, `labelKey`) to `COASTER_CATALOG` or `ROUND_DECAL_CATALOG` in `apps/web/src/lib/artCatalog.ts` and matching `nl`/`en` labels in `apps/web/src/i18n/index.ts`.
3. Rebuild (`npm run build`) — the new artwork appears automatically in the profile Coaster picker and round-table Decal picker, and players can also upload a live photo of their real-life coaster directly inside the app (`Circle` or `Rounded square` crop, `256 x 256` WebP `<= 28 KB`).
