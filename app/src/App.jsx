import { useState, useEffect, useCallback } from "react";
import Landing from "./components/Landing.jsx";
import { Login, Register } from "./components/Auth.jsx";
import ReferrerApp from "./components/dashboards/ReferrerApp.jsx";
import PartnerApp from "./components/dashboards/PartnerApp.jsx";
import AdminApp from "./components/dashboards/AdminApp.jsx";
// import { supabase } from "./utils/supabase.js";

const LOGIN_SESSION_KEY = "ethical-login-session";
const LOGIN_SESSION_TTL = 3 * 24 * 60 * 60 * 1000;

function clearLoginSession() {
  try {
    window.localStorage.removeItem(LOGIN_SESSION_KEY);
  } catch (error) {
    console.error("Unable to clear the saved login session:", error);
  }
}

function readLoginSession() {
  let savedSession;
  try {
    savedSession = window.localStorage.getItem(LOGIN_SESSION_KEY);
  } catch (error) {
    console.error("Unable to read the saved login session:", error);
    return null;
  }
  if (!savedSession) return null;

  try {
    const session = JSON.parse(savedSession);
    if (
      !session?.user?.role ||
      !Number.isFinite(session.expiresAt) ||
      session.expiresAt <= Date.now()
    ) {
      clearLoginSession();
      return null;
    }
    return session;
  } catch (error) {
    console.error("Unable to restore the saved login session:", error);
    clearLoginSession();
    return null;
  }
}

// eslint-disable-next-line no-unused-vars
function DemoNav({ page, setPage }) {
  const items = [
    { id: "landing", label: "Landing" },
    { id: "login", label: "Sign In" },
    { id: "register", label: "Register" },
    { id: "referrer", label: "Referrer" },
    { id: "partner", label: "Partner" },
    { id: "admin", label: "Admin" },
  ];
  return (
    <div className="demo-nav">
      {items.map((it) => (
        <button
          key={it.id}
          className={page === it.id ? "active" : ""}
          onClick={() => setPage(it.id)}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

function Toast({ message }) {
  return (
    <div className={`toast ${message ? "show" : ""}`}>
      <span className="dot" />
      {message}
    </div>
  );
}

export default function App() {
  // const [notes, setNotes] = useState([]);

  // useEffect(() => {
  //   const fetchNotes = async () => {
  //     let { data, error } = await supabase.from("Ethical_user").select("*");

  //     console.log(data);

  //     if (error) {
  //       console.error("Error fetching notes:", error);
  //     } else {
  //       setNotes(data);
  //     }
  //   };

  //   fetchNotes();
  // }, []);

  // console.log(notes); // Log the full names of the notes

  const [session, setSession] = useState(readLoginSession);
  const [page, setPage] = useState(
    () => session?.user?.role || "landing",
  );
  const currentUser = session?.user ?? null;
  const [toast, setToast] = useState(null);
  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2400);
  }, []);

  const handleAuth = useCallback((user) => {
    setSession({
      user,
      expiresAt: Date.now() + LOGIN_SESSION_TTL,
    });
    setPage(user.role || "referrer");
  }, []);

  const handleUserUpdate = useCallback((user) => {
    setSession((currentSession) =>
      currentSession ? { ...currentSession, user } : currentSession,
    );
  }, []);

  const handleSignOut = useCallback(() => {
    clearLoginSession();
    setSession(null);
    setPage("login");
    showToast("Signed out");
  }, [showToast]);

  useEffect(() => {
    if (!session) return;

    try {
      window.localStorage.setItem(
        LOGIN_SESSION_KEY,
        JSON.stringify(session),
      );
    } catch (error) {
      console.error("Unable to save the login session:", error);
      showToast("Unable to remember this session on this device");
    }
  }, [session, showToast]);

  useEffect(() => {
    if (!session) return;

    const expirationTimer = window.setTimeout(() => {
      clearLoginSession();
      setSession(null);
      setPage("login");
      showToast("Your session expired. Please sign in again.");
    }, Math.max(0, session.expiresAt - Date.now()));

    return () => window.clearTimeout(expirationTimer);
  }, [session, showToast]);

  useEffect(() => {
    const onKey = (e) => {
      if (
        e.target &&
        (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")
      )
        return;
      if (e.key === "1") setPage("landing");
      if (e.key === "2") setPage("login");
      if (e.key === "3") setPage("register");
      if (e.key === "4") setPage("referrer");
      if (e.key === "5") setPage("partner");
      if (e.key === "6") setPage("admin");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      {page === "landing" && <Landing setPage={setPage} />}
      {page === "login" && (
        <Login
          setPage={setPage}
          showToast={showToast}
          onAuth={handleAuth}
        />
      )}
      {page === "register" && (
        <Register setPage={setPage} showToast={showToast} />
      )}
      {page === "referrer" && (
        <ReferrerApp
          currentUser={currentUser}
          onSignOut={handleSignOut}
          showToast={showToast}
        />
      )}
      {page === "partner" && (
        <PartnerApp
          currentUser={currentUser}
          onUserUpdate={handleUserUpdate}
          onSignOut={handleSignOut}
          showToast={showToast}
        />
      )}
      {page === "admin" && (
        <AdminApp
          currentUser={currentUser}
          onSignOut={handleSignOut}
          showToast={showToast}
        />
      )}
      {/* <DemoNav page={page} setPage={setPage} /> */}
      <Toast message={toast} />
    </>
  );
}
