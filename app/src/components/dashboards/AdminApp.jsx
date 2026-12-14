import { useCallback, useEffect, useState } from "react";
import { Bell } from "../Sidebar.jsx";
import { I } from "../Icons.jsx";
import MobileDashboard from "../mobile/MobileDashboard.jsx";
import {
  getAllEthicalLeads,
  getAllEthicalPartners,
  getAllEthicalUsers,
} from "../api/getData.js";
import { supabase } from "../../utils/supabase.js";
import {
  reviewPartnerPayment,
  updateEthicalPartnerStatus,
} from "../api/setData.js";
import OverviewTab from "../admin/OverviewTab.jsx";
import UsersTab from "../admin/UsersTab.jsx";
import LeadsTab from "../admin/LeadsTab.jsx";
import InvoicesTab from "../admin/InvoicesTab.jsx";
import VouchersTab from "../admin/VouchersTab.jsx";
import WithdrawalsTab from "../admin/WithdrawalsTab.jsx";
import SettingsTab from "../admin/SettingsTab.jsx";

export default function AdminApp({ currentUser, onSignOut, showToast }) {
  const [active, setActive] = useState("overview");
  const [ethicalUsers, setEthicalUsers] = useState([]);
  const [ethicalPartners, setEthicalPartners] = useState([]);
  const [ethicalLeads, setEthicalLeads] = useState([]);
  const unapprovedPartners = ethicalPartners.filter(
    (partner) => String(partner.status ?? "pending").trim().toLowerCase() !== "approved",
  );

  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const users = await getAllEthicalUsers();
        setEthicalUsers(users ?? []);
      } catch (error) {
        console.error("Failed to fetch ethical users:", error);
        setEthicalUsers([]);
      }
    };

    fetchUsers();
  }, []);

  const approvePartner = async (partner) => {
    try {
      await updateEthicalPartnerStatus(partner, "approved");
      setEthicalPartners((currentPartners) =>
        currentPartners.map((currentPartner) => {
          const isMatch =
            partner.id != null
              ? currentPartner.id === partner.id
              : currentPartner.company_name === partner.company_name;
          return isMatch
            ? { ...currentPartner, status: "approved" }
            : currentPartner;
        }),
      );
      showToast(`${partner.company_name ?? "Partner"} approved`);
    } catch (error) {
      console.error("Failed to approve partner:", error);
      showToast(error.message || "Unable to approve partner");
    }
  };

  const reviewLeadPayment = useCallback(async (lead, action, password) => {
    if (action === "preview" && !currentUser?.paymentSessionToken) {
      throw new Error(
        currentUser?.paymentSessionError ||
          "The payment-review function did not issue an admin session token. Check its deployment and function logs.",
      );
    }

    const result = await reviewPartnerPayment({
      action,
      email: currentUser?.email,
      password,
      leadId: lead.id,
      sessionToken: currentUser?.paymentSessionToken,
    });

    if (result.lead) {
      setEthicalLeads((currentLeads) =>
        currentLeads.map((currentLead) =>
          currentLead.id === result.lead.id
            ? { ...currentLead, ...result.lead }
            : currentLead,
        ),
      );
    }

    if (result.warning) {
      showToast(result.warning);
    } else if (action === "accept") {
      showToast("Payment accepted; lead completed");
    } else if (action === "decline") {
      showToast("Payment declined; partner can upload again");
    }

    return result;
  }, [
    currentUser?.email,
    currentUser?.paymentSessionError,
    currentUser?.paymentSessionToken,
    showToast,
  ]);

  useEffect(() => {
    const fetchPartners = async () => {
      try {
        const partners = await getAllEthicalPartners();
        setEthicalPartners(partners ?? []);
      } catch (error) {
        console.error("Failed to fetch ethical partners:", error);
        setEthicalPartners([]);
      }
    };

    fetchPartners();
  }, []);

  useEffect(() => {
    if (active !== "leads") return undefined;

    let isCurrent = true;
    let requestId = 0;

    const fetchLeads = async () => {
      const currentRequestId = ++requestId;
      try {
        const leads = await getAllEthicalLeads();
        if (isCurrent && currentRequestId === requestId) {
          setEthicalLeads(leads ?? []);
        }
      } catch (error) {
        console.error("Failed to fetch ethical leads:", error);
        if (isCurrent && currentRequestId === requestId) {
          showToast(error.message || "Unable to load leads");
        }
      }
    };

    fetchLeads();
    const channel = supabase
      .channel("admin-leads")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "Ethical_lead",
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
          console.error("Admin lead realtime subscription failed:", error);
          showToast("Live lead updates are unavailable");
        }
      });

    return () => {
      isCurrent = false;
      supabase.removeChannel(channel);
    };
  }, [active, showToast]);

  const nav = [
    { id: "overview", label: "Overview", icon: I.grid },
    { id: "users", label: "Users", icon: I.user },
    { id: "leads", label: "Leads", icon: I.swap },
    { id: "invoices", label: "Invoices", icon: I.doc },
    { id: "vouchers", label: "Vouchers", icon: I.tag },
    { id: "withdrawals", label: "Withdrawals", icon: I.cash },
    { id: "settings", label: "Settings", icon: I.cog },
  ];
  const user = { name: "Admin", role: "Administrator", initial: "A" };

  return (
    <MobileDashboard
      nav={nav}
      active={active}
      onNav={setActive}
      user={user}
      onSignOut={onSignOut}
      notification={
        <Bell
          count={unapprovedPartners.length > 0 ? 1 : 0}
          showZero
          interactive
          notifications={unapprovedPartners}
          onNotificationClick={() => {
            setActive("users");
          }}
        />
      }
    >
      <>
        {active === "overview" && (
          <OverviewTab onNavigate={setActive} showToast={showToast} />
        )}
        {active === "users" && (
          <UsersTab
            ethicalUsers={ethicalUsers}
            ethicalPartners={ethicalPartners}
            initialTab="Partners"
            showToast={showToast}
            onApprovePartner={approvePartner}
          />
        )}
        {active === "leads" && (
          <LeadsTab
            ethicalLeads={ethicalLeads}
            ethicalUsers={ethicalUsers}
            ethicalPartners={ethicalPartners}
            adminEmail={currentUser?.email || ""}
            onReviewPayment={reviewLeadPayment}
          />
        )}
        {active === "invoices" && <InvoicesTab />}
        {active === "vouchers" && <VouchersTab />}
        {active === "withdrawals" && <WithdrawalsTab showToast={showToast} />}
        {active === "settings" && <SettingsTab />}
      </>
    </MobileDashboard>
  );
}
