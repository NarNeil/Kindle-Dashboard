# Kindle Wall-Mount Cradle — Print & Install Guide

A parametric OpenSCAD wall-mount for a bare Kindle 10th gen (2019), hung on a
soft fabric pin board with **4 standard push pins**, fully hidden behind the
plate. Source: `kindle_mount.scad`.

Slim design: the pin pockets live **inside the two side rails** (beside the
Kindle), not behind it, so the mount is only **≈ 17.6 mm deep** front-to-back
instead of ~31 mm. Footprint ≈ **146 × 168 mm**.

## Before you print — measure two things

1. **Your push pins** (mine were estimated from a photo — yours may differ):
   - head (flange) diameter → `pin_head_d` (default 8)
   - head length = how far it sticks out of the board when fully pushed in → `pin_head_len` (default 11)
   - waist diameter (the narrow middle of the spool) → `pin_waist_d` (default 5)
   - flange thicknesses → `pin_waist_start` (inner, default 2.5) and
     `pin_waist_end` (= head length − outer flange, default 8.5)
2. **Your Kindle** width/height/thickness if you want a snug fit
   (`kindle_w/h/t`, defaults 113 × 160 × 8.7). If the fit prints too tight or
   too loose, change `clearance` (default 0.4 mm per side) and reprint.

Open the file in OpenSCAD, press **F5** to preview (set `show_kindle = true`
to see a ghost Kindle in place), **F6** to render, then export the STL.

## Print settings

| Setting | Value |
|---|---|
| Material | **PETG preferred** (tougher lips, heat-safe near windows); PLA is fine too |
| Orientation | **Exactly as modelled — flat back face on the bed.** Do not rotate |
| Layer height | 0.2 mm |
| Perimeters / walls | 3 (≥ 1.2 mm) |
| Top/bottom layers | 4 |
| Infill | 25–30 % gyroid or grid |
| Supports | **None.** All overhangs are 45° chamfers; the only bridges are the small flat roofs inside the four pin pockets (~10 mm) — any printer bridges that |
| Brim | Optional; the part is 146 × 168 mm flat, adhesion is rarely a problem |
| Bed | Fits within 200 × 200 mm (footprint ≈ 146 × 168 mm, depth ≈ 17.6 mm) |

Rough estimate: ~100–130 g of filament, 4–6 h.

## Install on the pin board (4 push pins, no measuring)

1. Hold the printed plate against the board where you want it, **then push a
   pin through each of the four round holes** in the back plate (two in each
   side rail) — the plate is its own drilling jig, so the spacing is
   automatically perfect. Push each pin in all the way.
2. Lift the plate slightly off the pins, re-seat it so every pin head passes
   into its round entry hole, then **slide the whole plate DOWN ~12 mm**. The
   narrow slots ride the pins' waists and the heads lock inside the pockets.
3. Tug it: it should feel solid. The plate sits flush on the fabric and no
   pin is visible. To remove: slide the plate UP 12 mm and lift off.

## Load the Kindle

- Slide it **down from the open top**, screen out, between the side rails,
  until it lands on the two bottom corner pads. The lips' 45° ramps guide it in.
- Plug the micro-USB cable in through the big bottom opening — the cable
  hangs straight down to the desk. The power button and charge LED sit in
  the same opening: nothing touches them.
- To remove the Kindle: slide it up and out.

## Tuning cheat-sheet

| Symptom | Change |
|---|---|
| Kindle too tight / rattles | `clearance` up / down by 0.2 |
| Plate wobbles on pins front-to-back | reduce `catch_clear` (min ~0.3) |
| Pins hard to slide into lock | increase `waist_clear` / `head_clear` |
| Heads not fully swallowed (plate not flush) | increase `pin_head_len` to match your pins |
| Want more/less lip over the bezel | `lip_w` (default 4; keep ≤ 8 so the screen stays clear) |
| Make it even slimmer | lower `lip_w`, or `axial_clear`/`pocket_roof_t` (depth = `plate_t` + `kindle_t` + 0.4 + `lip_w` + 1.5) |
| Pins higher/lower apart | `pin_spacing_y` (X spacing is set by rail width) |
| Narrower/wider side rails | `side_rail_w` (default 16; min = pocket width ≈ `pin_head_d` + `head_clear` + 2×`boss_wall`) |
| Wider/narrower bottom opening | `bottom_pad_w` (opening ≈ 113.8 − 2 × pad) |
