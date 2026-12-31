On 1dd3cf7 the whole smoke saw the page say "Cannot read properties of null
(reading 'focus')" four times, from `OriginSheet.bringToFront`, once an origin's
sheet had been detached into a browser window. The sheet seems to stay behind,
without its window, when that window closes on unsaved changes. #200 changes just
that and came after this build; nobody has pressed it since. Mended once the
smoke's `origin, as the GM` passes on main.
