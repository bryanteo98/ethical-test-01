import { useState } from "react";
import { PageHead } from "../Sidebar.jsx";
import StatusPill from "../StatusPill.jsx";
import PaymentReviewModal from "./PaymentReviewModal.jsx";

function findById(records, id) {
  if (id == null || id === "") return null;
  return records.find((record) => String(record.id) === String(id));
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("en-GB");
}

export default function LeadsTab({
  ethicalLeads,
  ethicalUsers,
  ethicalPartners,
  adminEmail,
  onReviewPayment,
}) {
  const [paymentLead, setPaymentLead] = useState(null);
  return (
    <>
      <PageHead title="Leads" sub="All leads across the platform." />
      <table className="tbl">
        <thead>
          <tr>
            <th>Client</th>
            <th>Referrer</th>
            <th>Partner</th>
            <th>Status</th>
            <th>Payment</th>
            <th>Action</th>
            <th>Date</th>
          </tr>
        </thead>
        <tbody>
          {ethicalLeads.map((lead) => {
            const referrer =
              lead.referrer_id != null && lead.referrer_id !== ""
                ? findById(ethicalUsers, lead.referrer_id)?.full_name
                : findById(ethicalPartners, lead.partner_id)?.owner_name;
            const assignedPartner =
              lead.assigned_company == null || lead.assigned_company === ""
                ? null
                : ethicalPartners.find(
                    (partner) =>
                      String(partner.id) === String(lead.assigned_company) ||
                      partner.company_name === lead.assigned_company,
                  );
            const paymentStatus = String(lead.payment_status || "pending")
              .trim()
              .toLowerCase();

            return (
              <tr key={lead.id ?? `${lead.full_name}-${lead.joined_at}`}>
                <td className="strong">{lead.full_name || "—"}</td>
                <td>{referrer || "—"}</td>
                <td>
                  {assignedPartner?.company_name ||
                    lead.assigned_company ||
                    "—"}
                </td>
                <td>
                  <StatusPill
                    status={String(lead.status || "pending").toLowerCase()}
                  />
                </td>
                <td>
                  {paymentStatus === "uploaded"
                    ? "Uploaded"
                    : paymentStatus === "accepted"
                      ? "Accepted"
                      : "Pending"}
                </td>
                <td>
                  {paymentStatus === "uploaded" ? (
                    <button
                      type="button"
                      className="action"
                      onClick={() => setPaymentLead(lead)}
                    >
                      Preview
                    </button>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="muted">{formatDate(lead.joined_at)}</td>
              </tr>
            );
          })}
          {ethicalLeads.length === 0 && (
            <tr>
              <td
                colSpan="7"
                className="muted"
                style={{ textAlign: "center", padding: 32 }}
              >
                No leads found.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {paymentLead && (
        <PaymentReviewModal
          lead={paymentLead}
          adminEmail={adminEmail}
          onReviewPayment={onReviewPayment}
          onClose={() => setPaymentLead(null)}
        />
      )}
    </>
  );
}
