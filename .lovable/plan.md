
The user wants the 8-pointed star to fill the tile exactly like the diamond does — bounding box = tile size, edges flush. SVG with `preserveAspectRatio="none"` works geometrically but distorts the star (squashes it) on non-square tiles, and even on square tiles the perceived "size" of a star with concave points always looks smaller than a solid diamond because the star's mass is concentrated near center.

Let me check the current star implementation to confirm.
