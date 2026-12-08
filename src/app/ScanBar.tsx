/**
 * The scan bar: offers to read the words in a scanned PDF when it opens, and
 * shows how far reading has got, with Stop.
 */
import { scanOfferText } from "../model/ocr";
import { useStore } from "../model/store";
import { Icons } from "./icons";
import { stopReadingWords } from "./ocrActions";
import { declineScanOffer, readScannedPages, useScan } from "./scanActions";

export function ScanBar() {
  const reading = useStore((s) => s.reading);
  const total = useStore((s) => s.pdf?.sizes.length ?? 0);
  const openId = useStore((s) => s.pdf?.openId);
  const offer = useScan((s) => (s.openId === openId ? s.offer : null));

  if (reading !== null)
    return (
      <div className="redact-bar scan-bar" role="toolbar" aria-label="Reading words">
        <Icons.ReadWords size={16} />
        <span className="redact-count" role="status">
          Reading the words in the pictures… {Math.round(reading * 100)}%
        </span>
        <span className="scan-progress" aria-hidden="true">
          <span style={{ width: `${Math.round(reading * 100)}%` }} />
        </span>
        <button type="button" className="text-button" onClick={stopReadingWords} title="Stop after this page: the words found so far are kept">
          Stop
        </button>
      </div>
    );
  if (!offer?.length) return null;
  return (
    <div className="redact-bar scan-bar" role="toolbar" aria-label="Scanned PDF">
      <Icons.ReadWords size={16} />
      <span className="redact-count">{scanOfferText(offer.length, total)}: its words can't be found, picked or copied yet.</span>
      <button type="button" className="text-button" onClick={declineScanOffer}>
        Not now
      </button>
      <button type="button" className="primary-button" onClick={() => void readScannedPages()} title="Read the words in the pictures on these pages, so they can be found with Ctrl+F, picked and copied (they stay invisible: the pages look the same)">
        Read the words
      </button>
    </div>
  );
}
