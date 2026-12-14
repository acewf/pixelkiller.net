/**
 * The css tier's floor under Work (spec #28, 6): the Datum grid as a plane in perspective, held on screen while
 * Work is (sticky inside Work's own box). The plan stands on it as each era's plate. CSS only, decorative.
 */
export function GridPlane() {
  return (
    <div className="pk-grid-plane pointer-events-none absolute inset-0 -z-1" aria-hidden="true">
      <div className="pk-grid-plane__view sticky top-0 h-svh overflow-hidden perspective-[900px] perspective-origin-[70%_30%]">
        <div className="pk-grid-plane__floor absolute top-[46%] left-1/2 mt-[-900px] ml-[-900px] h-[1800px] w-[1800px] max-wide:top-[24%]" />
      </div>
    </div>
  );
}
