import { useEffect, useState } from "react";
import Field from "./Field.jsx";
import { getAllEthicalPartners } from "./api/getData.js";

export default function AddLeadModal({ onClose, onSave, isSaving }) {
  const [client, setClient] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [contactNo, setContactNo] = useState("");
  const [svc, setSvc] = useState("");
  const [industries, setIndustries] = useState([]);
  const [isLoadingIndustries, setIsLoadingIndustries] = useState(true);

  useEffect(() => {
    let isCurrent = true;

    getAllEthicalPartners()
      .then((partners) => {
        const availableIndustries = [
          ...new Set(
            (partners ?? [])
              .map((partner) => partner.industry?.trim())
              .filter(Boolean),
          ),
        ].sort((first, second) => first.localeCompare(second));
        if (isCurrent) setIndustries(availableIndustries);
      })
      .catch((error) => {
        console.error("Failed to load partner industries:", error);
        if (isCurrent) setIndustries([]);
      })
      .finally(() => {
        if (isCurrent) setIsLoadingIndustries(false);
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h3>Add New Lead</h3>
        <p
          style={{
            marginTop: 6,
            color: "var(--muted)",
            font: "400 13px/1.4 Manrope, sans-serif",
          }}
        >
          Submit a new referral for verification.
        </p>
        <div style={{ marginTop: 18 }}>
          <Field
            label="Client Name"
            value={client}
            onChange={setClient}
            placeholder="Razif Hakim"
            required
          />
          <Field
            label="Company"
            value={company}
            onChange={setCompany}
            placeholder="BizTech Solutions"
            required
          />
          <Field
            label="Email"
            type="email"
            value={email}
            onChange={setEmail}
            placeholder="client@example.com"
            required
          />
          <Field
            label="Contact Number"
            type="tel"
            value={contactNo}
            onChange={setContactNo}
            placeholder="0123456789"
            required
          />
          <div className="field-group">
            <div className="field-label">
              <span>
                Service Needed<span className="req"> *</span>
              </span>
            </div>
            <div className="field">
              <select
                value={svc}
                onChange={(event) => setSvc(event.target.value)}
                required
                aria-label="Service Needed"
              >
                <option value="" disabled>
                  {isLoadingIndustries
                    ? "Loading industries..."
                    : industries.length
                      ? "Select an industry"
                      : "No partner industries available"}
                </option>
                {industries.map((industry) => (
                  <option key={industry} value={industry}>
                    {industry}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 12, marginTop: 24 }}>
          <button
            className="action"
            style={{
              flex: 1,
              background: "transparent",
              border: "1px solid var(--dark)",
            }}
            onClick={onClose}
            disabled={isSaving}
          >
            Cancel
          </button>
          <button
            className="action primary"
            style={{ flex: 1 }}
            onClick={() => {
              if (
                client.trim() &&
                company.trim() &&
                email.trim() &&
                contactNo.trim() &&
                svc.trim()
              ) {
                onSave({ client, company, email, contactNo, svc });
              }
            }}
            disabled={isSaving}
          >
            {isSaving ? "Submitting..." : "Submit"}
          </button>
        </div>
      </div>
    </div>
  );
}