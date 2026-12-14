import { useEffect, useState } from "react";

export default function PaymentProofModal({ lead, onPreview, onClose }) {
  const [signedUrl, setSignedUrl] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let isCurrent = true;
    onPreview(lead)
      .then((result) => {
        if (!result?.signedUrl) {
          throw new Error("Payment preview URL was not returned");
        }
        if (isCurrent) setSignedUrl(result.signedUrl);
      })
      .catch((previewError) => {
        if (isCurrent) {
          setError(previewError.message || "Unable to preview payment proof");
          setIsLoading(false);
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [lead, onPreview]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="partner-payment-proof-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id="partner-payment-proof-title">Uploaded Payment Proof</h3>
        <p className="muted" style={{ margin: "8px 0 16px" }}>
          {lead.client} · {lead.company}
        </p>
        {/* <p className="muted" style={{ margin: "0 0 16px" }}>
          {lead.paymentStatus === "accepted"
            ? "Payment accepted"
            : "Payment uploaded · under review"}
        </p> */}
        {isLoading && (
          <div
            className="payment-proof-loading"
            role="status"
            aria-live="polite"
            aria-busy="true"
          >
            <span className="partner-data-loading-spinner" aria-hidden="true" />
            <span>Loading payment proof...</span>
          </div>
        )}
        {signedUrl && (
          <img
            src={signedUrl}
            alt={`Payment proof for ${lead.client}`}
            onLoad={() => setIsLoading(false)}
            onError={() => {
              setIsLoading(false);
              setError("Unable to load the payment proof image.");
            }}
            style={{
              display: "block",
              visibility: isLoading ? "hidden" : "visible",
              maxWidth: "100%",
              maxHeight: "60vh",
              margin: "0 auto",
              objectFit: "contain",
            }}
          />
        )}
        {error && (
          <p role="alert" style={{ color: "var(--orange-deep)", marginTop: 12 }}>
            {error}
          </p>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20 }}>
          <button type="button" className="action" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
