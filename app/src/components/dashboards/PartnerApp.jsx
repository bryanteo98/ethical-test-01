import { useCallback, useEffect, useState } from "react";
import { Bell } from "../Sidebar.jsx";
import Field from "../Field.jsx";
import { I } from "../Icons.jsx";
import AddLeadModal from "../AddLeadModal.jsx";
import MobileDashboard from "../mobile/MobileDashboard.jsx";
import { getEthicalLeadsByPartner } from "../api/getData.js";
import { supabase } from "../../utils/supabase.js";
import {
  createEthicalLead,
  getPartnerPaymentProof,
  updateEthicalLeadStatus,
  updatePartnerFirstLoginProfile,
  uploadPartnerPaymentImage,
} from "../api/setData.js";
import DashboardTab from "../partner/DashboardTab.jsx";
import LeadsTab from "../partner/LeadsTab.jsx";
import InvoicesTab from "../partner/InvoicesTab.jsx";
import SettingsTab from "../partner/SettingsTab.jsx";

function mapPartnerLead(lead) {
  const date = new Date(lead.joined_at || lead.created_at || lead.submitted_at);
  return {
    id: lead.id,
    client: lead.full_name,
    company: lead.company,
    email: lead.email || "—",
    contactNo: lead.contact_no || "—",
    svc: lead.service_category,
    referrer: lead.referrer_name || "—",
    status: String(lead.status || "pending").trim().toLowerCase(),
    paymentStatus: String(lead.payment_status || "pending")
      .trim()
      .toLowerCase(),
    date: Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("en-GB"),
    detail: lead.detail || lead.description || "",
  };
}

export default function PartnerApp({
  currentUser,
  onUserUpdate,
  onSignOut,
  showToast,
}) {
  const [active, setActive] = useState("dashboard");
  const [showAdd, setShowAdd] = useState(false);
  const [isSavingLead, setIsSavingLead] = useState(false);
  const [updatingLeadId, setUpdatingLeadId] = useState(null);
  const [uploadingLeadId, setUploadingLeadId] = useState(null);
  const [leads, setLeads] = useState([]);
  const [loadedPartnerId, setLoadedPartnerId] = useState(null);
  const [profile, setProfile] = useState({
    ssm_no: currentUser?.ssm_no || "",
    industry: currentUser?.industry || "",
    website: currentUser?.website || "",
    contact_no: currentUser?.contact_no || "",
  });
  const [errors, setErrors] = useState({});
  const [savingProfile, setSavingProfile] = useState(false);
  const nav = [
    { id: "dashboard", label: "Dashboard", icon: I.grid },
    { id: "leads", label: "Assigned Leads", icon: I.swap },
    { id: "invoices", label: "Invoices", icon: I.cash },
    { id: "settings", label: "Settings", icon: I.cog },
  ];
  const companyName = currentUser?.company_name || "Partner";
  const paymentSessionToken = currentUser?.paymentSessionToken;
  const paymentSessionError = currentUser?.paymentSessionError;
  const isLoadingLeads =
    currentUser?.id != null && loadedPartnerId !== currentUser.id;
  const user = {
    name: companyName,
    role: "Partner",
    initial: companyName.charAt(0).toUpperCase(),
  };

  useEffect(() => {
    let isCurrent = true;
    let requestId = 0;
    let hasLoadedLeads = false;

    if (currentUser?.id == null) {
      setLeads([]);
      return () => {
        isCurrent = false;
      };
    }

    const fetchLeads = async () => {
      const currentRequestId = ++requestId;

      try {
        const records = await getEthicalLeadsByPartner(currentUser.id);
        if (isCurrent && currentRequestId === requestId) {
          hasLoadedLeads = true;
          setLeads((records ?? []).map(mapPartnerLead));
          setLoadedPartnerId(currentUser.id);
        }
      } catch (error) {
        console.error("Failed to fetch partner leads:", error);
        if (isCurrent && currentRequestId === requestId) {
          if (!hasLoadedLeads) {
            setLeads([]);
            setLoadedPartnerId(currentUser.id);
          }
          showToast(error.message || "Unable to load your leads");
        }
      }
    };

    fetchLeads();
    const channel = supabase
      .channel(`partner-leads-${currentUser.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "Ethical_lead",
          filter: `partner_id=eq.${currentUser.id}`,
        },
        fetchLeads,
      )
      .subscribe((status, error) => {
        if (isCurrent && status === "SUBSCRIBED") {
          fetchLeads();
          return;
        }
        if (
          isCurrent &&
          (status === "CHANNEL_ERROR" || status === "TIMED_OUT")
        ) {
          console.error("Partner lead realtime subscription failed:", error);
          showToast("Live lead updates are unavailable");
        }
      });

    return () => {
      isCurrent = false;
      supabase.removeChannel(channel);
    };
  }, [currentUser?.id, showToast]);

  const saveLead = async ({ client, company, email, contactNo, svc }) => {
    setIsSavingLead(true);
    try {
      const savedLead = await createEthicalLead({
        partnerId: currentUser?.id,
        fullName: client,
        company,
        email,
        contactNo,
        serviceCategory: svc,
      });
      setLeads((currentLeads) => [
        mapPartnerLead(savedLead),
        ...currentLeads,
      ]);
      setShowAdd(false);
      showToast("Lead submitted");
    } catch (error) {
      console.error("Failed to submit partner lead:", error);
      showToast(error.message || "Unable to submit lead");
    } finally {
      setIsSavingLead(false);
    }
  };

  const changeLeadStatus = async (lead, status) => {
    setUpdatingLeadId(lead.id);
    try {
      const updatedLead = await updateEthicalLeadStatus(
        lead.id,
        currentUser?.id,
        status,
      );
      setLeads((currentLeads) =>
        currentLeads.map((currentLead) =>
          currentLead.id === lead.id
            ? {
                ...currentLead,
                status: String(updatedLead.status || status)
                  .trim()
                  .toLowerCase(),
              }
            : currentLead,
        ),
      );
      showToast(status === "ongoing" ? "Lead accepted" : "Lead declined");
    } catch (error) {
      console.error("Failed to update partner lead status:", error);
      showToast(error.message || "Unable to update lead status");
    } finally {
      setUpdatingLeadId(null);
    }
  };

  const previewPaymentProof = useCallback(
    async (lead) => {
      if (!paymentSessionToken) {
        throw new Error(
          paymentSessionError ||
            "The payment-review function did not issue a partner session token. Check its deployment and function logs.",
        );
      }
      return getPartnerPaymentProof({
        leadId: lead.id,
        sessionToken: paymentSessionToken,
      });
    },
    [paymentSessionError, paymentSessionToken],
  );

  const uploadPaymentProof = async (lead, file, password) => {
    setUploadingLeadId(lead.id);
    try {
      const updatedLead = await uploadPartnerPaymentImage({
        email: currentUser?.email,
        password,
        leadId: lead.id,
        file,
      });
      setLeads((currentLeads) =>
        currentLeads.map((currentLead) =>
          currentLead.id === lead.id
            ? {
                ...currentLead,
                paymentStatus: updatedLead.payment_status,
              }
            : currentLead,
        ),
      );
      showToast("Payment image uploaded");
    } catch (error) {
      console.error("Failed to upload partner payment image:", error);
      showToast(error?.message || "Unable to upload payment image");
      throw error;
    } finally {
      setUploadingLeadId(null);
    }
  };

  const requiresProfileSetup =
    currentUser?.first_login === true ||
    String(currentUser?.first_login).toLowerCase() === "true";

  const updateProfileField = (field) => (value) => {
    setProfile((currentProfile) => ({ ...currentProfile, [field]: value }));
  };

  const onProfileSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    Object.entries(profile).forEach(([field, value]) => {
      if (!value.trim()) nextErrors[field] = "Required";
    });
    if (profile.website.trim()) {
      try {
        new URL(profile.website.trim());
      } catch {
        nextErrors.website = "Enter a valid website URL";
      }
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSavingProfile(true);
    try {
      const updatedProfile = await updatePartnerFirstLoginProfile(
        currentUser,
        profile,
      );
      onUserUpdate({ ...currentUser, ...updatedProfile, first_login: false });
      showToast("Partner profile updated");
    } catch (error) {
      setErrors({ form: error.message || "Unable to update your profile" });
    } finally {
      setSavingProfile(false);
    }
  };

  if (requiresProfileSetup) {
    return (
      <div className="page active">
        <div className="auth">
          <div className="auth-left">
            <div className="logo-row">
              <span className="logo-word">Ethical</span>
            </div>
            <div className="heading-block">
              <h1>
                Complete your <span className="it">profile.</span>
              </h1>
              <p className="lede">
                Add your organisation details to continue to your partner
                dashboard.
              </p>
            </div>
          </div>
          <div className="auth-right">
            <form className="auth-form wide" onSubmit={onProfileSubmit} noValidate>
              <div className="form-eyebrow">
                <span className="dot" />
                Partner profile setup
              </div>
              <h2>Organisation Details</h2>
              <p className="sub">
                All fields are required. You only need to complete this once.
              </p>
              <Field
                label="SSM No"
                name="ssm_no"
                value={profile.ssm_no}
                onChange={updateProfileField("ssm_no")}
                placeholder="Company registration number"
                error={errors.ssm_no}
                required
              />
              <Field
                label="Industry"
                name="industry"
                value={profile.industry}
                onChange={updateProfileField("industry")}
                placeholder="e.g. Consulting"
                error={errors.industry}
                required
              />
              <Field
                label="Website URL"
                name="website"
                type="url"
                value={profile.website}
                onChange={updateProfileField("website")}
                placeholder="https://example.com"
                error={errors.website}
              />
              <Field
                label="Contact No"
                name="contact_no"
                type="tel"
                value={profile.contact_no}
                onChange={updateProfileField("contact_no")}
                placeholder="0123456789"
                error={errors.contact_no}
                required
              />
              {errors.form && <div className="field-error">{errors.form}</div>}
              <button
                className={`submit ${savingProfile ? "loading" : ""}`}
                type="submit"
                disabled={savingProfile}
              >
                {savingProfile ? "Updating…" : <>Update <span className="arrow">→</span></>}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <MobileDashboard
      nav={nav}
      active={active}
      onNav={setActive}
      user={user}
      onSignOut={onSignOut}
      notification={<Bell count={1} />}
    >
      <>
        {isLoadingLeads ? (
          <div
            className="partner-data-loading"
            role="status"
            aria-live="polite"
            aria-busy="true"
          >
            <span className="partner-data-loading-spinner" aria-hidden="true" />
            <span>Loading your dashboard...</span>
          </div>
        ) : (
          <>
            {active === "dashboard" && (
              <DashboardTab
                leads={leads}
                companyName={companyName}
                onAddLead={() => setShowAdd(true)}
                onViewLeads={() => setActive("leads")}
                onViewInvoices={() => setActive("invoices")}
                showToast={showToast}
              />
            )}
            {active === "leads" && (
              <LeadsTab
                leads={leads}
                onAddLead={() => setShowAdd(true)}
                onUpdateStatus={changeLeadStatus}
                updatingLeadId={updatingLeadId}
                partnerName={companyName}
                partnerEmail={currentUser?.email}
                onUploadPayment={uploadPaymentProof}
                uploadingLeadId={uploadingLeadId}
                onPreviewPayment={previewPaymentProof}
              />
            )}
            {active === "invoices" && <InvoicesTab />}
            {active === "settings" && <SettingsTab user={currentUser} />}
            {showAdd && (
              <AddLeadModal
                onClose={() => setShowAdd(false)}
                onSave={saveLead}
                isSaving={isSavingLead}
              />
            )}
          </>
        )}
      </>
    </MobileDashboard>
  );
}
