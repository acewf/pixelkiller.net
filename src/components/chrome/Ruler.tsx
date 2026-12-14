/**
 * Left-edge ruler: a minor tick every 12 px and a major one every 60 px. The
 * accent tick is the scroll progress, driven by a scroll timeline in CSS, so it
 * costs no JavaScript and rests at the top where timelines are unsupported.
 */
export function Ruler() {
  return (
    <div aria-hidden="true" className="pk-chrome pk-ruler">
      <span className="pk-ruler__tick" />
    </div>
  );
}
