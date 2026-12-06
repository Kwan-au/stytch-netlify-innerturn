import { formatAud } from "../../lib/money.js";

export default function QuoteSheet({ quote }) {
  if (!quote || quote.beds == null) return null;
  return (
    <div className={quote.ok ? "sheet" : "sheet sheet-bad"}>
      <div className="sheet-row"><span>Card</span><strong>{formatAud(quote.cardCents)}</strong></div>
      <div className="sheet-row"><span>Event week +25%</span><strong>{formatAud(quote.eventUpliftCents)}</strong></div>
      <div className="sheet-row"><span>Same-day extra</span><strong>{formatAud(quote.sameDayExtraCents)}</strong></div>
      <div className="sheet-row"><span>Trial</span><strong>{quote.trialDiscountCents ? `−${formatAud(quote.trialDiscountCents)}` : formatAud(0)}</strong></div>
      <div className="sheet-row total"><span>Client total</span><strong>{formatAud(quote.clientTotalCents)}</strong></div>
      <p className="gst">{quote.gst?.label}</p>
      {quote.deskKeepCents != null && (
        <div className="sheet-row"><span>Desk keep</span><strong>{formatAud(quote.deskKeepCents)}</strong></div>
      )}
      {quote.contractorPayCents != null && (
        <div className="sheet-row"><span>Contractor pay{quote.provisional ? " (cap check)" : ""}</span><strong>{formatAud(quote.contractorPayCents)}</strong></div>
      )}
      {quote.reasons?.map((reason) => <p className="banner" key={reason.code}>{reason.message}</p>)}
      {quote.warnings?.map((warning) => <p className="warn" key={warning.code}>{warning.message}</p>)}
      {quote.floor?.note && <p className="fine">{quote.floor.note}</p>}
    </div>
  );
}
