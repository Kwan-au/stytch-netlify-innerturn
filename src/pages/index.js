import { useState } from "react";
import { useRouter } from "next/router";
import { useStytch } from "@stytch/nextjs";
import { mutate } from "src/lib/mutate";

const ERRORS = {
  invite_only: "That email is not on the desk. Admins and managers need an invite. Contractors can sign in only while they are on FILE.",
  session: "That session has ended. Request a new link.",
};

export default function LoginPage() {
  const router = useRouter();
  const stytch = useStytch();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const queryError = ERRORS[router.query.error] || "";

  async function sendLink(event) {
    event.preventDefault();
    setPending(true);
    setError("");
    setMessage("");
    try {
      await mutate("/api/auth/magic-link", { email });
      setMessage("Check that inbox for the sign-in link.");
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  }

  function google() {
    const origin = window.location.origin;
    stytch.oauth.google.start({
      login_redirect_url: `${origin}/authenticate`,
      signup_redirect_url: `${origin}/authenticate`,
    });
  }

  return (
    <main className="login">
      <section className="login-story">
        <div>
          <p className="eyebrow">Melbourne short-stay</p>
          <h1>Inner Turn</h1>
        </div>
        <p>The changeover desk. Invite only. The operator does not clean or hold keys. Only FILE contractors are dispatched.</p>
      </section>
      <section className="login-panel">
        <form className="login-card" onSubmit={sendLink}>
          <h2>Sign in</h2>
          <p className="fine">Use the email Kwan invited. A contractor can sign in only after ABN, current insurance, agreement, locked rates, and bank details are all on FILE.</p>
          {(error || queryError) && <p className="banner">{error || queryError}</p>}
          {message && <p className="ok-note">{message}</p>}
          <label>
            Email
            <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </label>
          <button className="primary" type="submit" disabled={pending}>{pending ? "Sending" : "Email me a link"}</button>
          <button className="ghost" type="button" onClick={google}>Continue with Google</button>
          <p className="fine">Google is optional. An unknown Google account is signed straight back out.</p>
        </form>
      </section>
    </main>
  );
}
