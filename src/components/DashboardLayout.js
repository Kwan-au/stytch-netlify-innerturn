import Link from "next/link";
import { useRouter } from "next/router";
import { useStytch } from "@stytch/nextjs";

const NAV = [
  { href: "/dashboard", label: "Desk", roles: ["admin", "manager", "contractor"] },
  { href: "/dashboard/leads", label: "Leads", roles: ["admin", "manager"] },
  { href: "/dashboard/jobs", label: "Turns", roles: ["admin", "manager", "contractor"] },
  { href: "/dashboard/quote", label: "Quote", roles: ["admin", "manager"] },
  { href: "/dashboard/contractors", label: "FILE", roles: ["admin", "manager"] },
  { href: "/dashboard/activity", label: "Activity", roles: ["admin", "manager", "contractor"] },
];

function active(pathname, href) {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function DashboardLayout({ user, title, lede, children }) {
  const router = useRouter();
  const stytch = useStytch();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    try {
      await stytch.session.revoke();
    } catch {
      // Server logout already revoked the session and cleared the cookies.
    }
    router.push("/");
  }

  return (
    <div className="shell">
      <aside className="side">
        <Link href="/dashboard" className="brand">
          <span className="brand-mark">Inner Turn</span>
          <span className="brand-sub">Changeover desk</span>
        </Link>
        <nav>
          {NAV.filter((item) => item.roles.includes(user.role)).map((item) => (
            <Link key={item.href} href={item.href} className={active(router.pathname, item.href) ? "nav-on" : ""}>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="who">
          <strong>{user.name || user.email}</strong>
          <span>{user.email}</span>
          <span>{user.role}</span>
          <button type="button" onClick={logout}>Log out</button>
        </div>
      </aside>
      <section className="work">
        <header className="work-head">
          <p className="eyebrow">Inner Turn · Melbourne</p>
          <h1>{title}</h1>
          {lede ? <p className="lede">{lede}</p> : null}
        </header>
        {router.query.error === "forbidden" && <p className="banner">That area is outside your role.</p>}
        {children}
      </section>
    </div>
  );
}
