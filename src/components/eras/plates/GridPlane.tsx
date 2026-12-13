/**
 * The css tier's floor under Work (spec #28, 6): the Datum grid as a plane in perspective, held on screen while
 * Work is (sticky inside Work's own box). The plan stands on it as each era's plate. CSS only, decorative.
 */
export function GridPlane() {
  return (
    <div className="pk-grid-plane" aria-hidden="true">
      <div className="pk-grid-plane__view">
        <div className="pk-grid-plane__floor" />
      </div>
    </div>
  );
}
