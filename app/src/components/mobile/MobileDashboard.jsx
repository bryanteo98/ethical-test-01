import { useEffect, useState } from "react";
import Asterisk from "../Asterisk.jsx";
import Sidebar from "../Sidebar.jsx";
import { I } from "../Icons.jsx";
import "./mobile.css";

const MOBILE_BREAKPOINT = 767;

function useIsMobileViewport() {
  const [isMobile, setIsMobile] = useState(
    () => window.innerWidth <= MOBILE_BREAKPOINT,
  );

  useEffect(() => {
    const updateViewport = () => {
      setIsMobile(window.innerWidth <= MOBILE_BREAKPOINT);
    };

    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  return isMobile;
}

function MobileHeader({ user, onSignOut }) {
  return (
    <header className="mobile-header">
      <div className="mobile-brand">
        <Asterisk size={16} color="var(--orange)" />
        <span className="logo-word">Ethical</span>
      </div>
      <div className="mobile-account">
        <span className="mobile-avatar">{user.initial}</span>
        <span className="mobile-account-name" title={user.name}>
          {user.name}
        </span>
        <button
          className="mobile-signout"
          type="button"
          onClick={onSignOut}
          aria-label="Sign out"
          title="Sign out"
        >
          <I.out />
        </button>
      </div>
    </header>
  );
}

function MobileNavigation({ nav, active, onNav }) {
  return (
    <nav className="mobile-nav" aria-label="Main navigation">
      {nav.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`mobile-nav-item ${active === item.id ? "active" : ""}`}
          onClick={() => onNav(item.id)}
          aria-current={active === item.id ? "page" : undefined}
        >
          <span className="mobile-nav-icon">{item.icon()}</span>
          <span className="mobile-nav-label">{item.label}</span>
        </button>
      ))}
    </nav>
  );
}

export default function MobileDashboard({
  nav,
  active,
  onNav,
  user,
  onSignOut,
  notification,
  children,
}) {
  const isMobile = useIsMobileViewport();

  return (
    <div className={`app ${isMobile ? "mobile-app" : ""}`}>
      {isMobile ? (
        <MobileHeader user={user} onSignOut={onSignOut} />
      ) : (
        <Sidebar
          nav={nav}
          active={active}
          onNav={onNav}
          user={user}
          onSignOut={onSignOut}
        />
      )}
      <main className="main">
        {notification}
        {children}
      </main>
      {isMobile && (
        <MobileNavigation nav={nav} active={active} onNav={onNav} />
      )}
    </div>
  );
}
