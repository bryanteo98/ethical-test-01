import { useEffect, useState } from "react";
import Field from "../Field.jsx";

export default function PaymentReviewModal({
  lead,
  adminEmail,
  onReviewPayment,
  onClose,
}) {
  const [password, setPassword] = useState("");
  const [signedUrl, setSignedUrl] = useState("");
  const [isBusy, setIsBusy] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let isCurrent = true;
    onReviewPayment(lead, "preview")
      .then((result) => {
        if (!result?.signedUrl) {
          throw new Error("Payment preview URL was not returned");
        }
        if (isCurrent) setSignedUrl(result.signedUrl);
      })
      .catch((previewError) => {
        if (isCurrent) {
          setError(previewError.message || "Unable to preview payment proof");
        }
      })
      .finally(() => {
        if (isCurrent) setIsBusy(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [lead, onReviewPayment]);

  const reviewPayment = async (action) => {
    setError("");
    setIsBusy(true);
    try {
      await onReviewPayment(lead, action, password);
      onClose();
    } catch (reviewError) {
      setError(reviewError.message || "Unable to review payment proof");
    } finally {
      setIsBusy(false);
    }
  };

  const closeIfIdle = () => {
    if (!isBusy) onClose();
  };

  return (
    <div className="modal-overlay" onClick={closeIfIdle}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-review-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id="payment-review-title">Review Payment Proof</h3>
        <p className="muted" style={{ margin: "8px 0 16px" }}>
          {lead.full_name || "Lead"} · {lead.company || "—"}
        </p>


        {isBusy && !signedUrl && <p className="muted">Loading payment proof...</p>}
        {signedUrl && (
          <div style={{ marginTop: 20 }}>
            <img
              src={signedUrl}
              alt={`Payment proof for ${lead.full_name || "lead"}`}
              style={{
                display: "block",
                maxWidth: "100%",
                maxHeight: "55vh",
                margin: "0 auto",
                objectFit: "contain",
              }}
            />
            <Field
              label="Confirm password to accept or decline"
              name="payment-review-password"
              type="password"
              value={password}
              onChange={setPassword}
              placeholder="Password"
              required
            />
            <div style={{ display: "flex", gap: 12, marginTop: 20 }}>
              <button
                type="button"
                className="action"
                disabled={isBusy || !password}
                onClick={() => reviewPayment("decline")}
                style={{ flex: 1 }}
              >
                {isBusy ? "Saving..." : "Decline"}
              </button>
              <button
                type="button"
                className="action primary"
                disabled={isBusy || !password}
                onClick={() => reviewPayment("accept")}
                style={{ flex: 1 }}
              >
                {isBusy ? "Saving..." : "Accept"}
              </button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" style={{ color: "var(--orange-deep)", marginTop: 12 }}>
            {error}
          </p>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20 }}>
          <button type="button" className="action" onClick={closeIfIdle} disabled={isBusy}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
