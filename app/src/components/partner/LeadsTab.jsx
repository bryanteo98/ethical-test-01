import { useState } from "react";
import { PageHead } from "../Sidebar.jsx";
import StatusPill from "../StatusPill.jsx";
import { I } from "../Icons.jsx";
import UploadPaymentModal from "./UploadPaymentModal.jsx";
import PaymentProofModal from "./PaymentProofModal.jsx";

export default function LeadsTab({
  leads,
  onAddLead,
  onUpdateStatus,
  updatingLeadId,
  partnerName,
  partnerEmail,
  onUploadPayment,
  uploadingLeadId,
  onPreviewPayment,
}) {
  const [selected, setSelected] = useState(0);
  const [filter, setFilter] = useState("All");
  const [confirmation, setConfirmation] = useState(null);
  const [paymentLead, setPaymentLead] = useState(null);
  const [proofLead, setProofLead] = useState(null);
  const visible = leads.filter(
    (lead) =>
      filter === "All" ||
      String(lead.status || "pending").trim().toLowerCase() ===
        filter.trim().toLowerCase(),
  );
  const selectedLead = leads[selected] ?? leads[0];
  return (
    <>
      <PageHead
        title="Assigned Leads"
        sub="Review and manage leads assigned to your organisation."
        right={
          <button
            className="action primary"
            style={{ padding: "8px 16px" }}
            onClick={onAddLead}
          >
            <I.plus /> Add New Lead
          </button>
        }
      />
      <div className="ftabs">
        {["All", "Pending", "Ongoing", "Completed", "Declined"].map((tab) => (
          <button
            key={tab}
            className={`ftab ${filter === tab ? "active" : ""}`}
            onClick={() => setFilter(tab)}
          >
            {tab}
          </button>
        ))}
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>Client &amp; Company</th>
            <th>Service</th>
            <th>Referrer</th>
            <th>Status</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((lead) => {
            const index = leads.indexOf(lead);
            const status = String(lead.status || "pending")
              .trim()
              .toLowerCase();
            const paymentStatus = String(lead.paymentStatus || "pending")
              .trim()
              .toLowerCase();
            return (
              <tr
                key={index}
                onClick={() => setSelected(index)}
                style={{
                  cursor: "pointer",
                  background:
                    selected === index ? "rgba(255,85,0,0.06)" : undefined,
                }}
              >
                <td>
                  <div className="strong">{lead.client}</div>
                  <div className="muted" style={{ marginTop: 4, fontSize: 11 }}>
                    {lead.company}
                  </div>
                </td>
                <td>{lead.svc}</td>
                <td>{lead.referrer}</td>
                <td>
                  <StatusPill status={lead.status} />
                </td>
                <td>
                  {status === "pending" ? (
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        className="action"
                        disabled={updatingLeadId != null}
                        onClick={(event) => {
                          event.stopPropagation();
                          setConfirmation({ lead, status: "ongoing" });
                        }}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        className="action"
                        disabled={updatingLeadId != null}
                        onClick={(event) => {
                          event.stopPropagation();
                          setConfirmation({ lead, status: "declined" });
                        }}
                      >
                        Decline
                      </button>
                    </div>
                  ) : paymentStatus === "uploaded" ||
                    paymentStatus === "accepted" ? (
                    <button
                      type="button"
                      className="action"
                      aria-label="View uploaded payment proof"
                      onClick={(event) => {
                        event.stopPropagation();
                        setProofLead(lead);
                      }}
                    >
                      <I.eye />
                      {paymentStatus === "uploaded"
                        ? "Payment uploaded · under review"
                        : "View payment proof"}
                    </button>
                  ) : status === "ongoing" ? (
                    <button
                      type="button"
                      className="action primary"
                      onClick={(event) => {
                        event.stopPropagation();
                        setPaymentLead(lead);
                      }}
                    >
                      Upload Payment
                    </button>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {confirmation && (
        <div
          className="modal-overlay"
          onClick={() => setConfirmation(null)}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="lead-status-confirmation-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="lead-status-confirmation-title">
              Confirm{" "}
              {confirmation.status === "ongoing" ? "Accept" : "Decline"}
            </h3>
            <p
              style={{
                marginTop: 8,
                color: "var(--muted)",
                font: "400 13px/1.5 Manrope, sans-serif",
              }}
            >
              Are you sure you want to{" "}
              {confirmation.status === "ongoing" ? "accept" : "decline"}{" "}
              {confirmation.lead.client}&apos;s lead?
            </p>
            <div style={{ display: "flex", gap: 12, marginTop: 24 }}>
              <button
                type="button"
                className="action"
                style={{
                  flex: 1,
                  background: "transparent",
                  border: "1px solid var(--dark)",
                }}
                onClick={() => setConfirmation(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="action primary"
                style={{ flex: 1 }}
                disabled={updatingLeadId != null}
                onClick={() => {
                  onUpdateStatus(confirmation.lead, confirmation.status);
                  setConfirmation(null);
                }}
              >
                Confirm{" "}
                {confirmation.status === "ongoing" ? "Accept" : "Decline"}
              </button>
            </div>
          </div>
        </div>
      )}
      {paymentLead && (
        <UploadPaymentModal
          lead={paymentLead}
          partnerEmail={partnerEmail}
          partnerName={partnerName}
          isUploading={uploadingLeadId === paymentLead.id}
          onClose={() => setPaymentLead(null)}
          onUpload={onUploadPayment}
        />
      )}
      {proofLead && (
        <PaymentProofModal
          lead={proofLead}
          onPreview={onPreviewPayment}
          onClose={() => setProofLead(null)}
        />
      )}
      {selectedLead && (
        <div className="detail-card">
          <div className="detail-card-head">
            Lead Detail — {selectedLead.client}
          </div>
          <div className="detail-card-body">
            <div className="detail-row">
              <div className="k">Client</div>
              <div className="v">{selectedLead.client}</div>
            </div>
            <div className="detail-row">
              <div className="k">Company</div>
              <div className="v">{selectedLead.company}</div>
            </div>
            <div className="detail-row">
              <div className="k">Email</div>
              <div className="v">{selectedLead.email}</div>
            </div>
            <div className="detail-row">
              <div className="k">Contact Number</div>
              <div className="v">{selectedLead.contactNo || "—"}</div>
            </div>
            <div className="detail-row">
              <div className="k">Service</div>
              <div className="v">{selectedLead.svc}</div>
            </div>
            <div className="detail-row">
              <div className="k">Status</div>
              <div className="v">
                <StatusPill status={selectedLead.status} />
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

