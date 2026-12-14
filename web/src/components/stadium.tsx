/* The ground behind every page, seen from the stands: rendered in Blender
   (art/scenes.py), a day match in the light theme and a floodlit night in the dark
   one. The images and the scroll drift are set in globals.css. */
export function StadiumBackdrop() {
  return (
    <div className="stadium" aria-hidden>
      <div className="stadium-art" />
      <div className="stadium-veil" />
    </div>
  );
}
