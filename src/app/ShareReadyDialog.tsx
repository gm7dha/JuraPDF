/** On an iPad: a file that took a while to make is ready, and needs one more tap before the iPad shows where it can go. */
import { Modal } from "./Modal";
import { shareWaiting, useShareReady } from "./shareOut";

export function ShareReadyDialog() {
  const waiting = useShareReady((s) => s.waiting);
  if (!waiting) return null;
  return (
    <Modal
      title="Ready to save"
      onClose={() => waiting.done("cancelled")}
      width={420}
      footer={
        <div className="modal-actions">
          <button type="button" className="text-button" onClick={() => waiting.done("unavailable")}>
            Download it instead
          </button>
          <span className="spacer" />
          <button type="button" className="primary-button" onClick={() => void shareWaiting()}>
            Choose where to save
          </button>
        </div>
      }
    >
      <p>
        <strong>{waiting.file.name}</strong> is ready. Choose OneDrive, Save to Files or another app to put it in.
      </p>
    </Modal>
  );
}
