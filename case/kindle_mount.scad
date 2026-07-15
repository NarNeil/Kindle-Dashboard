/*
 * kindle_mount.scad
 * ------------------------------------------------------------------
 * Parametric SLIM wall-mount cradle for a bare Kindle 10th gen (2019),
 * hung on a soft fabric pin board with 4 standard push pins.
 *
 * SLIM DESIGN:
 *   The four keyhole pin pockets are buried INSIDE the two side walls
 *   (widened into vertical "mounting rails" beside the Kindle), NOT
 *   behind it. Beside the Kindle nothing occupies the depth zone, so
 *   the ~14.5 mm pocket depth overlaps the Kindle's depth instead of
 *   stacking on top of it. The back plate directly behind the Kindle
 *   is just plate_t thick, so the whole mount is ~17-18 mm deep.
 *
 * HOW IT MOUNTS (self-jigging keyhole pockets):
 *   Each rail holds two keyhole cavities that open through the flat
 *   back face. Hold the plate on the board, push a pin THROUGH each
 *   round entry hole (the plate is its own drilling jig), then slide
 *   the plate DOWN by `keyhole_travel`. The narrow slots ride the
 *   pins' spool waists and the flanged heads are trapped inside the
 *   rails: the plate sits flush on the board and no pin shows from the
 *   front (a solid rail wall covers each head).
 *
 * HOW THE KINDLE LOADS:
 *   Slide it down from the open top, between the side rails and under
 *   their lips, until it lands on the two bottom corner pads. The wide
 *   central bottom opening leaves the micro-USB port, charge LED and
 *   power button untouched, and lets the cable route straight down.
 *
 * PRINTING:
 *   Print exactly as modelled: flat back face on the bed. All
 *   overhangs are 45-degree chamfers; the only bridges are the small
 *   flat roofs inside the pin pockets (~10 mm) - any FDM printer
 *   bridges that without support. See README.md.
 *
 * F5 = preview, F6 = render, F7/"Export STL" = export.
 * Set show_kindle = true to preview with a ghost Kindle in place.
 * ------------------------------------------------------------------
 */

/* ================= [Device] ================= */
kindle_w = 113;        // Kindle body width  (mm) - nominal, measure yours
kindle_h = 160;        // Kindle body height (mm)
kindle_t = 8.7;        // Kindle body thickness (mm)
clearance = 0.4;       // fit clearance per side (left/right/bottom)
depth_clearance = 0.4; // front-back slop between back plate and lips

/* ================= [Frame] ================= */
plate_t      = 3;      // back plate thickness (2.5 - 3) - all that sits
                       // behind the Kindle, so keep it thin
side_rail_w  = 16;     // width of each side mounting rail (must be wide
                       // enough to bury a pin pocket - see assert below)
wall_t       = 3;      // bottom wall thickness (2.5 - 3)
lip_w        = 4;      // how far the retention lips reach over the bezel
lip_tip_t    = 1.5;    // straight tip above each lip's 45-deg underside
top_margin   = 5;      // plate extends this far above the Kindle's top edge
lip_top_gap  = 20;     // side lips stop this far below the plate top (lead-in)
corner_r     = 5;      // plate corner radius (looks, no function)

/* ================= [Push pins] =================
 * Spool/barrel-type plastic push pins (per your photos).
 * MEASURE YOUR PINS with a ruler/calipers and update these:
 *
 *      board face                        pocket roof
 *          |  inner   waist   outer  |
 *          |  flange ======== flange |
 *          |  [====]          [====] |
 *          z=0     ws        we      z=pin_head_len
 */
pin_head_d      = 8;    // flange (widest) diameter of the head
pin_head_len    = 11;   // head protrusion from board when pin fully seated
pin_waist_d     = 5;    // diameter of the narrow waist between flanges
pin_waist_start = 2.5;  // waist begins here (= inner flange thickness)
pin_waist_end   = 8.5;  // waist ends here (= head_len - outer flange)
head_clear      = 2;    // diametral clearance around the head channel
waist_clear     = 1.5;  // diametral clearance of the slot around the waist
axial_clear     = 1;    // extra pocket depth beyond the head
catch_clear     = 0.5;  // axial play between catch layer and the flanges
keyhole_travel  = 12;   // how far the plate slides down to lock
pocket_roof_t   = 2.5;  // solid roof over each pocket (bridged when printing)
boss_wall       = 3;    // material around each pocket (sets min rail width)
pin_spacing_y   = 120;  // vertical distance between the two pins in a rail
                        // (X spacing is fixed by the rail geometry - see echo)

/* ============ [Bottom & cable] ============ */
bottom_pad_w = 18;     // width of each bottom corner pad the Kindle rests on
                       // (everything between the pads is open: USB + LED +
                       //  power button clearance AND the cable slot)

/* ================= [Preview] ================= */
show_kindle = false;   // ghost Kindle for sanity-checking the fit
part = "all";          // ["all","plate","walls","bottom"]

$fn = 64;
eps = 0.01;

/* ============ derived dimensions ============ */
bay_w     = kindle_w + 2*clearance;          // inner channel width
plate_w   = bay_w + 2*side_rail_w;           // overall width
kindle_y0 = wall_t;                          // y of Kindle's bottom edge
plate_h   = kindle_y0 + kindle_h + clearance + top_margin;  // overall height
head_ch_d = pin_head_d + head_clear;         // head channel diameter
slot_w    = pin_waist_d + waist_clear;       // keyhole slot width
cavity_z  = pin_head_len + axial_clear;      // pocket depth from back face
pocket_top= cavity_z + pocket_roof_t;        // height of a pocket + its roof
rest_z    = plate_t;                         // plane the Kindle back rests on
front_z   = rest_z + kindle_t + depth_clearance; // Kindle front plane (+slop)
wall_top  = front_z + lip_w + lip_tip_t;     // OVERALL DEPTH of the mount
lip_end_y = plate_h - lip_top_gap;           // side lips run from 0 to here
catch_z0  = pin_waist_start + catch_clear;   // catch layer, bottom
catch_z1  = pin_waist_end   - catch_clear;   // catch layer, top
opening_w = bay_w - 2*bottom_pad_w;          // central bottom opening (cable)
rail_cx   = bay_w/2 + side_rail_w/2;         // X centre of each side rail
pin_cy    = kindle_y0 + kindle_h/2;          // pins centred on the Kindle in Y
pocket_w  = head_ch_d + 2*boss_wall;         // min rail width to bury a pocket

/* pin centres in the LOCKED position: 2 in the left rail, 2 in the right */
pin_pos = [ for (sx=[-1,1], sy=[-1,1])
            [sx*rail_cx, pin_cy + sy*pin_spacing_y/2] ];

/* ============ sanity checks ============ */
assert(plate_w <= 200 && plate_h <= 200, "Exceeds 200x200 print bed!");
assert(side_rail_w >= pocket_w, "side_rail_w too narrow to bury a pin pocket - increase it or reduce boss_wall/head_clear.");
assert(wall_top >= pocket_top, "Mount too shallow to contain the pocket+roof - increase lip_w or check pin_head_len.");
assert(slot_w < pin_head_d,  "Slot wider than pin head: no retention. Reduce waist_clear or check pin dims.");
assert(head_ch_d > pin_head_d, "Head channel must be wider than the pin head.");
assert(catch_z1 > catch_z0 + 0.4, "Catch layer too thin: check pin_waist_start/end and catch_clear.");
assert(opening_w > 30, "Bottom opening too narrow for USB plug + power button clearance.");
echo(str(">>> TOTAL FRONT-TO-BACK DEPTH (wall_top) = ", wall_top, " mm"));
echo(str("Overall size WxHxD: ", plate_w, " x ", plate_h, " x ", wall_top, " mm"));
echo(str("Pin spacing X = ", 2*rail_cx, " mm,  Pin spacing Y = ", pin_spacing_y, " mm"));
echo(str("Pin X = +/-", rail_cx, " mm ;  Pin Y = ", pin_cy - pin_spacing_y/2, " and ", pin_cy + pin_spacing_y/2, " mm from plate bottom"));
echo(str("Bottom cable/port opening width: ", opening_w, " mm"));

/* ================================================================
 * HELPERS
 * ================================================================ */

/* rounded-rectangle prism of the full plate outline, height h */
module outer_rr(h)
    linear_extrude(h)
        translate([0, plate_h/2])
            offset(r=corner_r)
                square([plate_w - 2*corner_r, plate_h - 2*corner_r], center=true);

/* children + their mirror image across the YZ plane (left/right copies) */
module mirror_x() {
    children();
    mirror([1, 0, 0]) children();
}

/* prism with cross-section `pts` in the Y-Z plane, length L along X, centred */
module yz_prism(pts, L)
    translate([-L/2, 0, 0])
        rotate([90, 0, 90])
            linear_extrude(L)
                polygon(pts);

/* 2D stadium: swept path of a circle from locked pos (origin) down to entry */
module keyhole_path_2d(d)
    hull() {
        circle(d=d);
        translate([0, -keyhole_travel]) circle(d=d);
    }

/* ================================================================
 * PART MODULES
 * ================================================================ */

/* --- 1. back plate: flat rounded rectangle, prints face-down --- */
module back_plate()
    outer_rr(plate_t);

/* --- 2. keyhole cavity, subtracted at each pin position (inside a rail).
 * Local origin = LOCKED pin position. Three stacked channels:
 *   z 0..catch_z0        wide (head channel) - inner flange travels here
 *   z catch_z0..catch_z1 narrow slot          - rides the spool waist;
 *                        this layer is what traps the outer flange
 *   z catch_z1..cavity_z wide (head channel) - outer flange travels here
 * plus a full-diameter entry bore at the entry position.
 * The ~1.75 mm internal steps are tiny bridges - print fine.      --- */
module keyhole_cut() {
    translate([0, 0, -eps])
        linear_extrude(catch_z0 + eps)  keyhole_path_2d(head_ch_d);
    translate([0, 0, catch_z0])
        linear_extrude(catch_z1 - catch_z0) keyhole_path_2d(slot_w);
    translate([0, 0, catch_z1])
        linear_extrude(cavity_z - catch_z1) keyhole_path_2d(head_ch_d);
    // round entry hole (the big end of the keyhole), below the locked pos
    translate([0, -keyhole_travel, -eps])
        cylinder(d=head_ch_d, h=cavity_z + eps);
}

module keyhole_cuts()
    for (p = pin_pos) translate([p[0], p[1], 0]) keyhole_cut();

/* --- 3. side mounting rails + retention lips ---
 * Each side wall is a solid vertical rail, side_rail_w wide and running
 * the full height up to wall_top. The four keyhole pockets are cut into
 * these rails (see keyhole_cuts). The inner edge carries a retention lip
 * that overhangs the bezel by lip_w with a 45-degree printable underside;
 * the lip stops lip_top_gap short of the top and ends in a 45-degree
 * lead-in ramp, so the Kindle slides in from the open top.        --- */
module side_walls() {
    // solid rails, from the back plate top up to wall_top, clipped to outline
    mirror_x()
        intersection() {
            outer_rr(wall_top);
            translate([bay_w/2, -1, plate_t - eps])
                cube([side_rail_w + corner_r, plate_h + 2,
                      wall_top - plate_t + 2*eps]);
        }
    side_lips();
}

module side_lips() {
    // lip cross-section in X-Z, anchored on the bay face, 45-deg underside
    lip_pts = [ [0,      front_z],
                [-lip_w, front_z + lip_w],
                [-lip_w, front_z + lip_w + lip_tip_t],
                [0,      front_z + lip_w + lip_tip_t] ];
    // ramp cut: shaves each lip's top end down at 45 deg (insertion lead-in)
    ramp_pts = [ [lip_end_y - (wall_top + 2 - front_z), wall_top + 2],
                 [lip_end_y,   front_z],
                 [plate_h + 5, front_z],
                 [plate_h + 5, wall_top + 2] ];
    difference() {
        mirror_x()
            translate([bay_w/2, lip_end_y, 0])
                rotate([90, 0, 0])
                    linear_extrude(lip_end_y)
                        polygon(lip_pts);
        yz_prism(ramp_pts, plate_w + 10);
    }
}

/* --- 4. bottom corner pads + corner grips ---
 * Two pads the Kindle stands on. Between them: the big opening for
 * micro-USB, charge LED, power button and the charging cable.
 * Each pad carries a corner-grip lip over the Kindle's front face. --- */
module bottom_pads() {
    grip_pts = [ [kindle_y0,         front_z],
                 [kindle_y0 + lip_w, front_z + lip_w],
                 [kindle_y0 + lip_w, front_z + lip_w + lip_tip_t],
                 [kindle_y0,         front_z + lip_w + lip_tip_t] ];
    mirror_x() {
        // pad / bottom wall segment (clipped to the rounded outline)
        intersection() {
            outer_rr(wall_top);
            translate([bay_w/2 - bottom_pad_w, -1, plate_t - eps])
                cube([bottom_pad_w + side_rail_w + corner_r,
                      kindle_y0 + 1, wall_top - plate_t + 2*eps]);
        }
        // corner grip over the front bezel
        translate([bay_w/2 - bottom_pad_w/2, 0, 0])
            yz_prism(grip_pts, bottom_pad_w);
    }
}

/* --- ghost Kindle for preview --- */
module kindle_ghost() {
    %translate([-kindle_w/2, kindle_y0, rest_z]) {
        cube([kindle_w, kindle_h, kindle_t]);                    // body
        translate([(kindle_w - 90)/2, 24, kindle_t - eps])
            cube([90, 122, 0.2]);                                // screen
    }
}

/* ================================================================
 * ASSEMBLY
 * ================================================================ */
module kindle_mount() {
    difference() {
        union() {
            if (part == "all" || part == "plate")  back_plate();
            if (part == "all" || part == "walls")  side_walls();
            if (part == "all" || part == "bottom") bottom_pads();
        }
        keyhole_cuts();   // pockets pierce the back plate + rails together
    }
}

kindle_mount();
if (show_kindle) kindle_ghost();
